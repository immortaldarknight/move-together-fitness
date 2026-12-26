# Move Together fitness app plan

## Product goal

Help someone who keeps putting off exercise choose one small activity, finish it and see how it changes their week. **Stat Points** give that effort a visible result. The next milestone is to let two friends compare the same seven-day measure without sharing their GPS routes or body measurements.

[Setup and demo](README.md) · [Scoring implementation](mobile/src/statPoints.ts) · [Database setup](supabase/schema.sql)

## Stat Points

The gauge shows **0 to 1,000 points**. The balance includes today and the previous six local dates. At local midnight the award from seven dates ago expires in full. A rest day adds nothing. There is no extra decay, streak penalty or Monday reset.

### Inputs

| Input | Share | Reference amount | Current source |
| --- | ---: | ---: | --- |
| Steps | 40% | 10,000 steps | Apple Health daily step count |
| Active calories | 35% | 600 kcal | Active energy above resting expenditure |
| Distance | 15% | 8 km | Walking and running distance |
| Weight trend | 10% reserved | −100 to +100 effort units | Zero until a user opts into a future goal feature |

These reference amounts are scoring constants. Height, absolute body weight, sleep and heart rate do not earn or subtract points. The weight adjustment would act on effort before the earning curve. It would not add 100 points directly to the displayed balance.

### Calculation

1. Sum the six awards before today to get the opening balance `B`. Do not include the award that just expired.
2. Divide each cumulative metric by its reference amount and clamp each ratio to the interval 0–1.2. Extra movement in one category can help, but the activity base cannot exceed 900.
3. Apply the weight adjustment, then calculate today's award with diminishing returns. Round once and cap the result at the space left below 1,000.
4. Replace today's entry each time new totals arrive. Sum the seven entries for the gauge. The calendar's net change is today's award minus the expired award.

```text
stepsRatio    = clamp(steps / 10000, 0, 1.2)
calorieRatio  = clamp(activeKcal / 600, 0, 1.2)
distanceRatio = clamp(distanceKm / 8, 0, 1.2)

base   = min(900, 1000 × (0.40 × stepsRatio + 0.35 × calorieRatio + 0.15 × distanceRatio))
effort = clamp(base + clamp(weightModifier, -100, 100), 0, 1000)
earned = min(1000 - B, round((2000 - B) × (1 - exp(-effort / 8000))))
balance = B + earned
```

**Example.** A user starts Monday at zero. Holding other inputs at zero, 1,000 steps give an effort of 40 and an award of 10. A second sync with the same totals still shows 10. If Monday ends at 2,000 steps, the entry becomes 20. The next Monday all 20 expire. If that day earns 12, the calendar shows a net change of −8.

With an opening balance of 500, the same 40 effort earns 7 points. At 800 it earns 6. The rate falls as the balance grows, but previously earned awards keep their original value until expiration.

### Full score and workout subtotal

- **Full score.** [HealthKit](mobile/src/healthKit.ts) requests movement totals from seven days before the first of the current month through today. That lookback makes the first day's expiration available. All three activity metrics must be present for a full daily award. A sync can revise the last recorded date and add later dates while leaving older awards intact.
- **Workout subtotal.** Without a full ledger, the app groups recorded workout steps and distance by local start date. It sets active calories to zero for this estimate. A session with neither steps nor distance can count toward the calendar and streak without creating a score. Raw pedometer totals alone populate the step chart.
- **No double counting.** The full ledger takes precedence over the subtotal. The app never adds a saved walk to Apple's daily totals. Only the full balance can update the cloud profile or accompany an opt-in coach request.
- **Dates and missing data.** The app maps local year, month and day to an integer so daylight saving changes do not stretch a day. Before any usable history exists, the gauge waits for data. After known awards have all expired, the balance can be zero.

## Current iPhone experience

### Account and profile

[AccountGate](mobile/src/AccountGate.tsx) restores the saved Supabase session before mounting fitness screens. The welcome page offers email registration, password login and Google. New email accounts require a password of at least eight characters and an email confirmation. If confirmation succeeds in the browser but the app cannot exchange the code, the user can log in with the confirmed email and password.

[ProfileGate](mobile/src/ProfileScreen.tsx) loads or creates the user's profile and generated `MT-` code. A blank saved name opens setup, including after an interrupted first launch. A suggested Google name can be edited. The photo is optional. Saving the name unlocks Home. A completed profile skips setup on later logins.

Profile contains the gauge, code, picture, bio, interests, Instagram and X links, customization, settings and sign-out. Signing out clears the session on this device, unmounts the private screens and returns to the welcome screen. A separate account starts with its own cache.

### Home and calendar

Home shows the balance, today's earnings, today's expirations and tomorrow's scheduled expiration. Selecting steps, active calories, distance or sleep opens a seven-day chart with available minimum, maximum, mean, change and a comparison with the week's average. Today's totals are still in progress.

The [monthly calendar](mobile/src/MonthActivityCalendar.tsx) supports four views. Select a date to see its sessions, use the arrows to move between days, or jump between personal records.

| View | What to look for |
| --- | --- |
| Rings | Colored activity segments and time relative to the longest day this month |
| Streaks | Consecutive dates with a saved session, including streaks crossing a month boundary |
| Heat | More intense color for more workout minutes |
| Points | Seven-day balance or subtotal, with earnings, expirations and net change |

### Activity and history

[Activity](mobile/src/ActivityScreen.tsx) offers walking, jogging, running, cycling, yoga, strength training and meditation. Selecting a workout asks for confirmation. Starting and finishing provide haptic feedback where available. The timer excludes pauses. Meditation uses an inhale and exhale cue.

Stopping before 60 active seconds offers a choice to continue, stay paused or discard. A saved session opens a summary. Tap the monthly count to open History and select a workout to revisit its summary.

Walking, jogging and running can record steps. These activities and cycling can use foreground GPS for distance, speed and a route. Keep the app open. Pauses, gaps over 30 seconds and jumps of at least 200 metres start a new segment. [Route maps](mobile/src/RouteMap.tsx) appear after a workout and in History when enough valid points exist. Older sessions cannot reconstruct an unrecorded route.

### Sarvam coach

Home opens a dedicated chat with [Sarvam-105B via the Node server](server.mjs). The coach can explain expiration, suggest a manageable next activity or draft a gym schedule. The model does not calculate awards or write workouts. Scoring and tracking work without a Sarvam request.

The app sends up to ten recent chat messages. Personalization starts off. When enabled, it attaches available steps, active calories, walking/running distance and full Stat Points. It excludes routes, weight, height, sleep and the partial score. The local HTTP server is a development tool. Add HTTPS, authentication and per-account rate limits before hosting it for public access.

## Data boundaries

| Record | Persistence and access |
| --- | --- |
| Identity | Supabase Auth manages email, password and Google identity. Credentials stay out of the public profile. |
| Profile | Signed-in users can read profiles. Database ownership policies restrict inserts and edits to the account holder. Photos use a public bucket with owner-specific upload paths. |
| Workout and route | [Activity history](mobile/src/activityHistory.ts) saves locally first. Private Supabase rows use the account ID and workout ID together. Owner-only read and insert policies protect these records. Duplicate uploads are ignored. |
| Pending sync | Foregrounding the app or signing in merges local history and cloud workouts, then retries missing uploads. Unassigned legacy history stays separate. |
| Health and preferences | Daily full awards and dark appearance are stored locally by account. Phone permissions and the underlying Apple Health store belong to the device. Signing out does not revoke iOS permissions. |

## Interface guidelines

- Use the system font and a clear reading order. Place the balance above daily metrics, and keep the monthly activity count above the picker.
- Keep the four icon positions stable, allow for safe areas and use at least 44 pt touch targets. The Friends slot is reserved. The coach and sign-in flow hide the tab bar.
- Use forest green, slate neutrals and a light or dark canvas. Keep text legible over translucent cards, use restrained shadows for separation and prefer 16 pt corners for controls.
- Give immediate press feedback with interruptible springs. Respect Reduce Motion and preserve the text and controls needed to finish an activity without animation.
- Allow scrolling and reflow at large type sizes. Use a wider metric grid where space allows. Test on a small iPhone before widening the layout to tablets.

## Next milestones

1. **Friends and competition.** Search by unique code, send an invitation and require acceptance. Let users opt into additional shared metrics and revoke sharing. Compare the two rolling balances and changes over a day, week or month. Show missing data distinctly from zero. Keep workout coordinates and body measurements private.
2. **Trustworthy score history.** Store dated full awards with explicit time zones and validate scores before ranking users. Today the phone calculates and supplies the profile balance. A profile value alone cannot reproduce a graph or establish a fair leaderboard.
3. **Health and platform support.** Validate native HealthKit permissions on a physical device. Add optional weekly weight reminders and goal-based smoothing only after defining a neutral no-goal path. Evaluate Android Health Connect and watch data via the phone's health store.
4. **More useful Sarvam workflows.** Explore speech recognition for workout goals, spoken coaching and translation for Indian languages. Measure completion rates and API cost before adding each feature. Chat is the current integration.

## Release checks

| Test | Expected result |
| --- | --- |
| Fresh email sign-up, first login, restart | Confirmation leads to setup. A saved profile returns to Home. |
| Sign out, switch accounts, sign back in | No fitness tabs while signed out. Workouts and preferences follow the selected account. |
| Save offline, reconnect and reopen | The workout appears once locally and once in the owner's cloud history. |
| Stop at 59 seconds, then continue to 60 | The warning preserves the session. After 60 active seconds it can be saved. |
| Record a walk, pause, resume and reopen History | The route omits the paused interval. Denying location still permits a timed workout. |
| Repeated sync, month boundary and seven-day expiry | No duplicate award. Exactly the original award expires, including across months. |
| Expo Go and native iOS build | Expo Go labels the subtotal. Verify full scores, permission handling and Google return on a development build. |
| Coach with personalization off and on | Verify the allowed fields and confirm that the Sarvam key stays on the server. |
