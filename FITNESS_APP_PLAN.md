# Fitness App Build Notes

## Goal

Build a mobile fitness app with four main tabs: **Home**, **Friends**, **Activity**, and **Profile**. The app collects health and workout data with the user's permission, shows progress, and compares Stat Points with friends. Sarvam features should add useful capabilities without making routine tracking calls to an AI model.

## Current implementation status

- iPhone is the first target; Expo/React Native is the planned cross-platform framework.
- The first Home screen and Stat Points calculation are in `mobile/`.
- iPhone step counts use Expo Pedometer, which is available in Expo Go on iOS; permission is requested in-app.
- Tapping the Steps card expands a rolling seven-day bar chart with max, min, mean, and percentage change from the first day to today; today is labeled as in progress.
- The Steps card opens a dedicated full-screen detail view with a Home back button and the rolling seven-day chart and summary stats.
- A HealthKit adapter and iOS config plugin are in `mobile/` for steps, active calories, walking distance, sleep, weight, and height.
- Expo Go cannot load the HealthKit native module. The user does not currently have an Apple Developer Program membership, so the native HealthKit build cannot yet be installed on their iPhone through Expo cloud builds.
- Tapping active calories, distance, or sleep opens the same kind of weekly detail view as Steps, with max, min, mean, change, and a comparison mood when HealthKit history is available.
- The Activity tab now has a monthly completion count, activity picker, foreground session timer with pause/stop, animated walking/movement and meditation breathing views, persistent local history, and a month calendar that marks each logged activity with its icon.
- Walking, jogging, and running track steps; location is requested only for outdoor distance/speed. Routes are not saved. Cycling uses location distance/speed.
- Expo dependencies are installed, and the app has been launched in Expo Go on the user's iPhone. Expo Go supports the current sensor-based steps preview, but not the native HealthKit module; HealthKit testing needs an iOS development build.
- The Stat Points calculation helper exists. The current Home flow supplies a zero weight modifier and no previous score, so the weight-trend calculation and smoothed multi-day score history are not wired into the app yet.
- The Friends comparison experience, friend accounts, and cloud-synced score history are planned but not implemented. Activity history currently stays on the device.
- The Home screen now opens a Sarvam-105B fitness coach for Stat Points guidance and general gym schedules. Sending today's Stat Points, steps, active calories, and distance is optional and controlled in the chat screen; weight, sleep, and heart rate are excluded.
- Profile is now a working Supabase integration in code: email code or magic-link sign-in plus Google OAuth, persisted login session, editable name/bio/interests/social links, profile photo upload, and a generated unique public code. The user has created the Supabase project, run `supabase/schema.sql`, and added the mobile publishable key and URL to the local `mobile/.env`; Google provider setup is required before Google sign-in. Email return links use the app callback and exchange the PKCE code for a session.
- The semicircle Stat Points gauge is shared between Home and Profile. Its overlay now uses the exact arc length and the score sits below the arc. The chat screen hides the bottom tab bar. Dark appearance is saved locally and applied across Home, Activity, Profile, detail screens, and chat; users can switch it off from Profile settings.

## Design system and responsive layout

Use these rules for every screen while keeping the current fitness features and data flow:

### Visual tokens

- **Typography:** use the platform system font so iOS renders San Francisco (SF Pro) and other platforms use their native equivalent. Follow semantic roles and Dynamic Type: large title 34 pt, screen title 28–30 pt, section title 18–20 pt, body 16–17 pt, secondary 13–14 pt, compact labels 11–12 pt. Use regular for reading, semibold for labels, and bold for key values; avoid custom font downloads.
- **Slate and garden surfaces:** app canvas `#F2F5F2`; raised card `#FFFFFF`; primary text `#1D2D28`; secondary text `#68766F`; forest hero `#193C35`; sage highlight `#E8F0E9`; action green `#315D46`. Reserve green for progress and primary actions.
- **Shape and spacing:** 16 pt is the standard card, sheet, and control radius. Use 8 pt for small tags and 22 pt for circular avatars. Use an 8 pt spacing rhythm and comfortable 20–24 pt screen gutters.
- **Glass/material:** reserve a translucent light slate surface (about 70% opacity), a fine white border, and a restrained blur for floating navigation or a future side panel. Keep content cards opaque. Ensure labels stay high contrast; use a solid surface when blur is unavailable or the user enables increased contrast/reduced transparency.
- **Touch:** make iPhone/iPad controls at least 44 × 44 pt, with larger primary activity controls. On Mac desktop, target at least 28 × 28 pt. Do not shrink text or targets to fit; let content scroll and reflow.
- **Motion:** use immediate press feedback and interruptible, near-critically-damped springs for touch controls. Keep the pressed scale small and centered so tabs never move between slots. Honor Reduce Motion by removing scale and breathing/walking movement while preserving clear state changes.

### Component hierarchy and responsive behavior

1. **Navigation:** a clear page title and optional avatar/action at the top; four primary destinations remain Home, Friends, Activity, and Profile. On iPhone use a bottom tab bar with 44 pt hit areas. On tablet/desktop use a persistent leading navigation rail/sidebar.
2. **Primary content canvas:** a vertically scrolling, single-column reading order on phone: page heading → most important score/current state → supporting metrics → trend/history/calendar → secondary explanation. On wider screens, keep the score prominent and arrange related metric cards in a responsive grid without changing their meaning.
3. **Contextual side drawer:** put secondary controls and filters in a side drawer on wide layouts; on phone present the same content as a sheet or pushed settings/detail screen. Keep account, device, permissions, and app settings under Profile.
4. **Floating actions:** show a floating action only when it is the main next step for that screen (for example, start an activity). Keep it clear of the bottom tabs and scroll content; use a labeled 44 pt or larger control. Avoid stacking multiple floating actions.

Glass styling is decorative and must not obscure the screen’s reading order or accessible contrast. Apple recommends using Liquid Glass primarily for functional navigation/control layers and using materials sparingly; its appearance can adapt to accessibility settings. The 44 pt mobile and 28 pt Mac target sizes follow Apple platform guidance.

## Product structure

- **Home:** today's health metrics, current Stat Points, recent trend, and an activity calendar. Put an icon on each day for each completed activity type.
- **Friends:** friend list, side-by-side Stat Points, history graph, and selectable daily, weekly, or monthly comparisons. Users can opt in to share selected metrics with friends.
- **Activity:** start and stop a named activity, show an elapsed timer, and save the activity with its date, duration, and available metrics.
- **Profile:** profile photo, height, weight, goal, account and device connections, permissions, and general settings. Keep settings inside Profile so the app still has the four requested main tabs.

## Build plan

### 1. Choose mobile approach and define the first release

Confirm supported platforms (iOS, Android, or both) and choose a mobile framework that can read Apple's HealthKit and Android Health Connect. Keep device health access behind a small platform-specific data layer. Do not assume every watch exposes every metric; use data the phone's health platform makes available and show the source and last sync time.

**Deliverable:** a small screen map and a list of the metrics supported on each platform.

### 2. Set up accounts, consent, and profile data

Create the user profile and permission flow. Ask only for needed health categories. Request height and weight from the user or a permitted health source; do not assume the phone can provide them. Let the user edit both. Store canonical units: `height_cm`, `weight_kg`, `distance_km`, and `active_calories`.

Suggest a weekly weight update, but make it optional and non-judgmental. Keep weight history private by default and never expose it to friends. Put Gmail/Google account connection, profile photo, connected health sources/devices, and app settings under Profile. Ask for only the Google permissions actually needed; Gmail access is not required for fitness tracking unless a later feature needs it.

**Deliverable:** onboarding, profile, permission status, and a way to disconnect data sources.

### 3. Connect health data and avoid double counting

Read steps, distance, active calories, workouts, heart rate, and sleep only when the platform provides them and the user grants access. Use HealthKit on iOS and Health Connect on Android as the primary aggregators for phone and watch data. Bluetooth pairing alone does not provide a universal way to read every watch metric; support varies by watch and its health-platform integration.

Deduplicate overlapping records from phone, watch, and health aggregator by source and time window before daily totals are calculated. Show unavailable metrics as unavailable instead of treating missing data as zero. Cache recent data and sync incrementally.

**Deliverable:** a normalized daily health record with source metadata, sync time, and deduplication.

### 4. Implement Activity sessions

Let a user select an activity, start a timer, pause/resume if supported, and finish it. Save the activity type, start/end time, duration, date, and health data associated with that period. Avoid counting the same workout both as a manual session and as a synced workout. GPS route capture can be a later opt-in feature because it adds location permissions and battery use.

**Deliverable:** reliable activity logging and activity icons for the calendar.

### 5. Implement and validate Stat Points

Stat Points are the product's main progress measure and the basis for the planned friendly competition between friends. A daily score ranges from 0 to 1,000. The activity portion rewards consistent movement across three inputs, while a bounded weight-trend modifier can reflect a user's own goal without treating body size as a penalty.

Normalize each available daily activity metric against its target, allowing up to 120% credit:

- `s_steps = min(1.2, steps / 10000)`
- `s_cal = min(1.2, active_kcal / 600)`
- `s_dist = min(1.2, distance_km / 8.0)`

Use the component table weights: Steps 40%, Active Calories 35%, and Distance 15%. The activity base is capped at 900 points, leaving room for a separate weight-trend modifier of up to ±100 points:

`Base = clamp(1000 * (0.40*s_steps + 0.35*s_cal + 0.15*s_dist), 0, 900)`

Then apply the bounded weight trend modifier from -100 to +100:

- Smooth weigh-ins with `EMA_t = 0.2*weight_t + 0.8*EMA_(t-1)`.
- Maintain/general fitness: small reward near the recent baseline, mild adjustment for sharp changes.
- Lose/gain goal: reward progress toward the target; cap the modifier at ±100.
- No goal: modifier is 0.
- Height and weight calibrate calorie/distance expectations; they must not impose a raw penalty for body size.

Compute `RawDayScore = clamp(Base + modifier, 0, 1000)`. Smooth the displayed score using the provided formula:

`StatPoints_t = clamp(round(0.7*StatPoints_(t-1) + 0.3*RawDayScore_t), 0, 1000)`

For example, 8,000 steps, 300 active calories, and 4 km normalize to 0.8, 0.5, and 0.5. With no weight modifier, the base/raw score is `1000 * (0.40*0.8 + 0.35*0.5 + 0.15*0.5) = 570`. If the previous displayed score was 500, the smoothed score is `round(0.70*500 + 0.30*570) = 521`.

For a zero-activity day, the source material offers either a previous-score decay of 0.75 or a gentler 0.9. This policy remains undecided and should be validated with users before implementation. Treat a missing/inaccessible data day differently from a confirmed zero-activity day; do not penalize data the app could not read.

**Formula source mismatch:** the screenshot's component table says Steps 40%, Active Calories 35%, and Distance 15%, with a separate weight trend modifier of ±10% (±100 points). The later Step B equation instead says 45%, 35%, and 20%, and then also applies the ±100 modifier. This plan and the current code follow the table interpretation: 40/35/15 activity points plus the bounded weight modifier. Keep that formula consistent in UI/help text.

**Current implementation gap:** `calculateStatPoints` applies the activity weights, caps, supplied modifier, and optional previous-score smoothing. The Home integration currently supplies modifier `0` and `previous = null`; it therefore does not yet calculate the weight trend or preserve/smooth score history. Friend comparisons and consent-based sharing are planned for the Friends stage and are not implemented.

**Deliverable:** a deterministic scoring function with examples, caps, missing-data handling, and tests against hand-calculated cases; then connect persisted daily scores and opt-in friend comparisons.

### 6. Build Home and progress views

Show steps, distance, active calories, available sleep/heart-rate summaries, daily Stat Points, and data freshness. Render the activity calendar from saved/synced activity records. Explain which inputs contributed to today's score and let users inspect daily history. Keep health insights informational rather than diagnostic.

**Deliverable:** Home dashboard and calendar backed by real daily records.

### 7. Build Friends and comparison history

Add friend discovery/invites and privacy controls. Let users choose which metrics to share, with Stat Points as the default shared measure and other metrics hidden unless enabled. Provide controls to change or revoke sharing. Graph current totals and historical daily scores, with day/week/month ranges and clear date boundaries. Decide how to handle users in different time zones and friends who have not shared data.

**Deliverable:** friend list, consent-based score sharing, comparison graph, and range selector.

### 8. Add Sarvam features where they fit

Use the existing Sarvam API key only on the server; never ship it in the mobile app. Keep scoring and health aggregation as ordinary app logic. Possible useful product integrations:

- **Chat completion:** turn a user's goal into a short, realistic workout or first-step suggestion.
- **Speech to text:** let a user log a workout or goal by voice.
- **Text to speech:** read a short plan or encouragement aloud.
- **Translation:** offer prompts and app-generated coaching in selected Indian languages.

Call AI only when the user asks for coaching, voice input, or translation. Do not send raw health history unless the feature needs it and the user has agreed. Store the minimum needed and label generated advice as general guidance.

**Deliverable:** one user-facing flow that combines relevant Sarvam products, with API usage and errors handled in the backend.

### 9. Secure, test, and prepare a demo

Use authentication and server-side access control for friend data. Encrypt traffic, protect stored health data, provide delete/disconnect controls, and avoid logging secrets or sensitive health payloads. Test permission denial, revoked permissions, offline use, duplicate sources, missing metrics, time-zone boundaries, score caps, and device differences. Prepare demo accounts/data so the hackathon demo does not depend on a particular watch being connected.

**Deliverable:** a tested mobile demo with clear permission prompts and a fallback when health data is unavailable.

### 10. Share the project through GitHub

Create or use a GitHub repository for the competition submission. Commit the app source and setup instructions, but keep `.env` and local installed packages out of Git. `.env` is already listed in `.gitignore`; verify it remains ignored before the first push. Document how judges can create their own local `.env` and run the project without exposing the developer's API key. Add a short demo guide and screenshots/video if the competition asks for them.

**Deliverable:** a GitHub repository that can be cloned and run with a separately supplied API key.

## Decisions still needed

1. iOS, Android, or both for the hackathon demo?
2. Which app framework or starter project will we use?
3. Which activity types should launch in the first version?
4. Should the source's zero-activity decay be 0.75 or the gentler 0.9?
5. Which health metrics should users be able to share with friends, and should any require extra confirmation?
6. Which languages should the first Sarvam-powered flow support?

