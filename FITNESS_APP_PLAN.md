# Move Together fitness app plan

## Product goal

Move Together takes on the **Hit the Gym** challenge by turning regular workouts into friendly competition. The seven-day **Stat Points** window gives friends a fresh chance to catch up each week. Friends can compare their last synced seven-day scores without sharing their GPS routes or body measurements.

[Judge QR codes and demo](README.md#try-move-together-as-a-judge) · [Scoring implementation](mobile/src/statPoints.ts) · [Database setup](supabase/schema.sql)

## Judge builds · 1.0.5

| Platform | What to test | What was verified |
| --- | --- | --- |
| [Android APK](README.md#android) | Connect Health Connect, inspect the weekly score and compare it with a friend’s. | An Android 15 emulator loaded synthetic records. Home and the Supabase profile both showed 213 points. A cold restart preserved the score. |
| [iPhone preview](README.md#iphone) | Open the hosted SDK 58 preview in Expo Go. Try motion history, a timed workout, the coach and a friend request. | The developer tested version 1.0.3 on a physical iPhone. The hosted 1.0.5 bundle and 19 assets passed download checks. All features available in the Expo Go preview worked. HealthKit features were unavailable. |

Both builds connect to the hosted backend. The Android APK download expires January 12, 2027. Before that date, replace the Android download link and regenerate both the Android QR and the [combined sheet](docs/judges/Move-Together-Judges.png) if the judging window extends beyond it.

### iPhone test results and distribution limits

**Physical iPhone testing is complete for the 1.0.3 Expo Go preview.** Motion access displayed step history, and saved workouts contributed to a private subtotal. **Full Stat Points on iPhone require HealthKit** to read daily steps, active calories and walking or running distance from Apple Health. The preview cannot publish that score to Friends or import sleep and body measurements. Judges can test the full score on [Android with Health Connect](README.md#android).

As a student, I couldn’t afford the [Apple Developer Program membership](https://developer.apple.com/programs/enroll/) required to distribute a native build to judges through [TestFlight](https://developer.apple.com/programs/). Apple lists membership at US$99 per year, with regional pricing. The cost is for distribution. HealthKit itself is free. The [HealthKit integration](mobile/src/healthKit.ts) still needs testing in a [native iOS build](https://docs.expo.dev/develop/development-builds/introduction/).

### Demo profiles

Choose **View demo profiles** from the welcome screen or Friends. The [sample data](mobile/src/sampleActivity.ts) contains seven synthetic days for each profile. Production scoring starts each sample at zero. A earns 969 points, B 799, C 723, D 584 and E 304. Switching profiles updates the gauge, today's metrics and the daily chart. These read-only examples have no sign-in credentials, cloud profiles, ranking entries or pending requests.

## Stat Points

The gauge shows **0 to 1,000 points**. The balance includes today and the previous six local dates. At local midnight the award from seven dates ago expires in full. A rest day adds nothing. There is no extra decay, streak penalty or Monday reset.

### Inputs

| Input | Share | Reference amount | Current source |
| --- | ---: | ---: | --- |
| Steps | 40% | 10,000 steps | Daily step count from Apple Health or Health Connect |
| Active calories | 35% | 600 kcal | Active energy above resting expenditure |
| Distance | 15% | 8 km | Walking and running distance on iOS, reported distance on Android |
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

### Reproduce the Android score check

Start with an empty six-day balance. In a test Health Connect store, record 10,000 steps, 8 km and 600 active kcal on one local date. Connect the app and tap **Sync now**. Each input reaches its reference amount. The base is 900 and the award is `round(2000 × (1 − exp(−900 / 8000))) = 213`. Confirm 213 on Home and the public profile. Sync again without adding records. The score should stay at 213.

Run `node tests/healthConnect.cjs` from `mobile` after installing dependencies to check unit conversion, repeated and late syncs, limited permissions, sleep-only records and expiration with synthetic data.

### Full score and workout subtotal

- **Android full score.** [Health Connect](mobile/src/healthConnect.ts) reads local calendar-day totals over 14 days. The first week supplies the starting balance for the rolling seven-day window. Syncing recalculates the open week so late uploads update the balance. Missing activity components contribute zero. Sleep and body measurements do not earn points. The app requests read access only and never adds saved workout steps on top of synced steps.
- **iOS full score.** [HealthKit](mobile/src/healthKit.ts) requests movement totals from seven days before the first of the current month through today. That lookback makes the first day's expiration available. All three activity metrics must be present for a full daily award. A sync can revise the last recorded date and add later dates while leaving older awards intact.
- **Workout subtotal.** Without a full ledger, the app groups recorded workout steps and distance by local start date. It sets active calories to zero for this estimate. A session with neither steps nor distance can count toward the calendar and streak without creating a score. Raw pedometer totals alone populate the step chart.
- **No double counting.** The full ledger takes precedence over the subtotal. The app never adds saved walks to Health Connect or Apple Health totals. Only the full balance can update the cloud profile or accompany an opt-in coach request.
- **Dates and missing data.** The app maps local year, month and day to an integer so daylight saving changes do not stretch a day. Before any usable history exists, the gauge waits for data. After known awards have all expired, the balance can be zero.

## Current mobile experience

### Android sync and privacy

[Android sync](mobile/src/useAndroidHealth.ts) remembers the connection by account. After permission is granted, the app reads on launch, return to the foreground, return to Home and every two minutes while active. **Sync now** triggers a manual refresh. A compatible phone or watch app must supply records while Move Together is closed. Missing a permission or a source can leave a metric blank.

Home publishes the latest full balance to the signed-in user's profile. A failed update retries with increasing delays. Changing the account or balance cancels the previous retry. Friends see the last synced balance. Android displays the recorded GPS path without street tiles and friend requests appear in the app.

### Account and profile

New users enter weight in kg and height in cm at setup. Existing users can add or edit either value in **Profile → Settings → Save measurements**. Both fields accept up to two decimal places. [Owner-only storage](supabase/measurements.sql) separates these values from public profiles. Manual values take priority on Home. Tracker readings remain a fallback for users without saved measurements. The app excludes both fields from score calculations and coach personalization.

The [language picker](mobile/src/Language.tsx) offers English, Hindi and Telugu at welcome, setup and in Settings. Supabase Auth stores the private preference as `app_language`. Pending changes retry on the next launch. [Mayura](scripts/translate.mjs) generates the static translations, with contextual edits for fitness terms, short controls and messages with numbers. Dates and chart labels use the selected locale. The coach receives a language code, and each workout summary is cached by account, workout and language.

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

### Friends

[Friends](mobile/src/FriendsScreen.tsx) shows an empty state, a shareable code, incoming requests, accepted friends ranked by last synced Stat Points, and pending invitations. Search uses the existing display name or unique code. Anyone signed in can open the public profile. Acceptance adds both people to the list. An Expo Go workout subtotal stays private, so a profile without a full sync may still show zero.

[Request rules](supabase/friends.sql) enforce one row per pair, prevent self-requests and restrict acceptance and decline to the recipient of a pending request. Decline removes that pending row. Realtime and foreground refresh update the badge. A newly observed request opens an in-app alert. [Background push](supabase/push.sql) uses private device registrations and a generic notification. A failed push leaves the request available.

### Sarvam coach

Home opens a dedicated chat with [Sarvam-105B via the hosted coach](supabase/functions/coach/index.ts). The coach can explain expiration, suggest a manageable next activity or draft a gym schedule. The model does not calculate awards or write workouts. Scoring and tracking work without a Sarvam request.

The app sends up to ten recent chat messages. Personalization starts off. When enabled, it attaches available steps, active calories, distance and full Stat Points. It excludes routes, weight, height, sleep and the partial score. The Supabase Edge Function uses HTTPS, checks for an active account session and applies [database quotas](supabase/coach.sql) before calling Sarvam. Each route allows five attempts per minute and 30 per rolling day per user. The local Node server is optional for development.

[Session recaps](mobile/src/WorkoutRecap.tsx) are opt-in. Completion, History and Calendar use the same summary. The server selects type, duration, steps, distance and speed and keeps that context for follow-up questions. Successful recaps are saved per account and workout on the phone. Chat messages last for the current chat.

[Dictation](mobile/src/useDictation.ts) records on demand in both chats. At 27 seconds or on Stop the app submits audio through the server to Dictate with automatic language detection. The user reviews the draft before sending. Cancel or leaving the app during recording discards the clip. The app removes its temporary audio file after use.

In either chat, [Bulbul playback](mobile/src/useReplyAudio.ts) reads the selected reply in English, Hindi or Telugu. Speech is generated on demand. Starting dictation, leaving the chat or backgrounding the app stops playback. Check that switching replies never plays two clips at once and replaying a cached clip makes no new request.

## Data boundaries

| Record | Persistence and access |
| --- | --- |
| Identity | Supabase Auth manages email, password and Google identity. Credentials stay out of the public profile. |
| Profile | Signed-in users can read profiles. Database ownership policies restrict inserts and edits to the account holder. Photos use a public bucket with owner-specific upload paths. |
| Workout and route | [Activity history](mobile/src/activityHistory.ts) saves locally first. Private Supabase rows use the account ID and workout ID together. Owner-only read and insert policies protect these records. Duplicate uploads are ignored. |
| Pending sync | Foregrounding the app or signing in merges local history and cloud workouts, then retries missing uploads. Unassigned legacy history stays separate. |
| Health and preferences | Daily full awards and dark appearance are stored locally by account. Phone permissions and the underlying health store belong to the device. Signing out does not revoke device permissions. |

## Interface guidelines

- Use the system font and a clear reading order. Place the balance above daily metrics, and keep the monthly activity count above the picker.
- Keep the four icon positions stable, allow for safe areas and use at least 44 pt touch targets. The coach and sign-in flow hide the tab bar.
- Use forest green, slate neutrals and a light or dark canvas. Keep text legible over translucent cards, use restrained shadows for separation and prefer 16 pt corners for controls.
- Give immediate press feedback with interruptible springs. Respect Reduce Motion and preserve the text and controls needed to finish an activity without animation.
- Allow scrolling and reflow at large type sizes. Use a wider metric grid where space allows. Test on a small iPhone before widening the layout to tablets.

## Next milestones

1. **Friend trends.** Add opt-in history for daily, weekly and monthly comparisons. Distinguish missing scores from zero and allow users to revoke sharing.
2. **Trustworthy score history.** Store dated full awards with explicit time zones and validate scores before ranking users. Today the phone calculates and supplies the profile balance. A profile value alone cannot reproduce a graph or establish a fair leaderboard.
3. **Health and platform support.** Validate native HealthKit permissions on a physical device. Add optional weekly weight reminders and goal-based smoothing only after defining a neutral no-goal path. Test the Android 11 Health Connect setup with a physical phone and paired watch. Check source priority when both report the same walk.
4. **Additional Sarvam products.** Test spoken interval cues with Bulbul, translated friend challenges with Sarvam Translate and importing printed routines with Sarvam Vision. Track how often a suggestion leads to starting a workout.

## Release checks

| Test | Expected result |
| --- | --- |
| Fresh email sign-up, first login, restart | Confirmation leads to setup. A saved profile returns to Home. |
| Sign out, switch accounts, sign back in | No fitness tabs while signed out. Workouts and preferences follow the selected account. |
| Save offline, reconnect and reopen | The workout appears once locally and once in the owner's cloud history. |
| Stop at 59 seconds, then continue to 60 | The warning preserves the session. After 60 active seconds it can be saved. |
| Record a walk, pause, resume and reopen History | The route omits the paused interval. Denying location still permits a timed workout. |
| Repeated sync, month boundary and seven-day expiry | No duplicate award. Exactly the original award expires, including across months. |
| iPhone Expo Go preview | Version 1.0.3 passed on a physical iPhone. Step history and the private workout subtotal are available. |
| Native iOS build | Still to test with HealthKit permissions, Apple Health totals, full score publishing and Google sign-in. |
| Coach with personalization off and on | Verify the allowed fields and confirm that the Sarvam key stays on the server. |
| Friend requests across accounts | Search by code and name. Verify badge, popup, rejection, re-request, acceptance, profile visibility and duplicate protection. |
| Signed device with push permission | Background the app, request from a second account and check delivery. Sign out and confirm the device registration is removed. |
| Recap and follow-up | Check one generation per saved session per device. Reopen from the calendar, continue the chat and confirm the route is absent. |
| Dictation in both chats | Test denied microphone access, cancellation, timeout, review, editing and explicit Send. |
