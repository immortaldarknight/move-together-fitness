# Move Together

**Can you catch a friend before your oldest points expire?** Move Together turns the **Stop Procrastinating** challenge into a friendly competition. Your Stat Points count only the last seven days, up to 1,000. Earn 10 points on Monday and they drop out the following Monday. Home shows what expires tomorrow so you can plan your next walk.

## Try Move Together as a judge

**Try the five demo profiles without an account.** Scan a code below, open **View demo profiles** on the welcome screen and tap **A, B, C, D or E**. Compare seven days of simulated activity, daily points and the weekly score. Signed-in users can open the same demo in **Friends**.

Choose Android to test full Stat Points from your own tracker. Sign in for live tracking, friend requests and the Sarvam coach. Both builds use the hosted backend.

| Android · APK 1.0.5 | iPhone · Expo Go preview 1.0.5 |
| :---: | :---: |
| <img src="docs/judges/Move-Together-Android-QR.png" alt="Scan to download the Move Together Android APK" width="230"> | <img src="docs/judges/Move-Together-iPhone-QR.png" alt="Install Expo Go, then scan to open Move Together on iPhone" width="230"> |
| [Download the APK](https://expo.dev/artifacts/eas/RLdLXfhA5qk00qaNxUH2TH482RQPl54-4VOnt2gbeuM.apk) · [Enlarge QR](docs/judges/Move-Together-Android-QR.png) | [Install Expo Go](https://apps.apple.com/app/expo-go/id982107779) · [Enlarge QR](docs/judges/Move-Together-iPhone-QR.png) |

[Open both codes on one sheet](docs/judges/Move-Together-Judges.png) · [See the scoring formula](FITNESS_APP_PLAN.md#stat-points)

### Android

1. Scan the Android code or tap **Download the APK** on your phone. Open the download and tap **Install**. If prompted, allow this browser to install the app and turn that permission off afterward. The Expo download expires **January 12, 2027**.
2. Open Move Together and sign in. Choose **Continue with Google** or use email and password.
3. For full Stat Points, go to **Home → Connect Health Connect**. Android 14 and later include Health Connect in Settings. On Android 9–13, install [Health Connect](https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata) first.
4. Enable sharing from your phone or watch fitness app to Health Connect. Allow Move Together to read steps, distance and active calories. Sleep, weight and height are optional. Once your tracker has synced, tap **Home → Sync now**.

If the gauge says **Waiting for data**, check that Health Connect contains recent activity. Your tracker collects movement while Move Together is closed. Move Together checks for updates when you reopen it, return to Home or keep it active for two minutes. Only the full seven-day score syncs to your public profile.

### iPhone

**Tested on a physical iPhone.** I tested the 1.0.3 Expo Go preview and all features available in it worked, including step history, timed workouts, Friends and the Sarvam coach.

> **Full Stat Points on iPhone require Apple HealthKit.** Expo Go can show your phone’s step history and a private **Workout subtotal** from saved workouts. It cannot read the daily Apple Health totals for steps, active calories and distance that Move Together uses to calculate and publish your full score. To test that score and compare it with friends, use the [Android APK with Health Connect](#android).
>
> **Why I used Expo Go.** As a student, I couldn’t afford the [Apple Developer Program’s annual membership](https://developer.apple.com/programs/enroll/) (US$99, with regional pricing) to distribute a native iPhone build through [TestFlight](https://developer.apple.com/programs/). That fee covers developer membership. HealthKit itself is free.

1. Install **Expo Go** from the App Store. Display the iPhone code on a second screen, scan it with the iPhone Camera and tap **Open in Expo Go**. This hosted preview targets Expo SDK 58.
2. Use **Log in** with email and password. If you are new, choose **Sign up with email**.
3. Allow motion access, then tap **Steps** on Home to see your seven-day history.

**First visit on either phone.** For email registration, choose a password of at least eight characters. Open the newest confirmation email on the same phone. If the browser confirms your email but leaves you there, return to Move Together and log in with your password. Enter your display name, weight in kilograms and height in centimetres. A photo is optional. To edit measurements later, open **Profile → Settings**, change the values and tap **Save measurements**. Only you can read these values. They do not change Stat Points.

### A short demo

1. **Record a walk.** Open **Activity**, select walking and confirm **Start**. Allow motion and foreground location for steps and a route. Keep the app open for at least 60 active seconds, then stop. Paused time does not count.
2. **Review the workout.** Tap **Summarize with AI** on the summary and **Continue chat** to ask a follow-up. Tap the monthly count to revisit the session in History. Open the same date in the Home calendar and select **Points**. A short walk can round to zero.
3. **Try the multilingual coach.** Choose English, Hindi or Telugu in **Profile → Settings → App language**. Open **Your fitness coach**, tap **Dictate** and ask “What could I do in ten minutes to earn more Stat Points?” Tap **Stop & transcribe**, review the draft, send it and tap **Listen** on the reply.
4. **Compare with a friend.** With two accounts, open **Friends → Add friend**, search by name or unique `MT-` code and send a request. Accept on the second phone. Compare the last synced scores and tap a name to see the public profile.

## How Stat Points work

The app weights steps at **40%**, active calories at **35%** and distance at **15%**. A **10% weight-trend adjustment** is reserved for a future opt-in feature and currently contributes zero. Sleep does not affect the score.

| Same effort, different starting balance | Points earned | New balance |
| --- | ---: | ---: |
| 1,000 steps starting at 0 | 10 | 10 |
| 1,000 steps starting at 500 | 7 | 507 |
| 1,000 steps starting at 800 | 6 | 806 |

These examples hold calories and distance at zero. The same activity earns fewer points as the balance rises. A new sync updates today's award without counting the same steps twice. See the [formula and worked examples](FITNESS_APP_PLAN.md#stat-points) or [scoring code](mobile/src/statPoints.ts).

**Available now** — Home and Profile show a score gauge. The calendar shows points earned and expired, streaks, activity rings and personal records. Every profile has a unique code.

**Friends** lets you search by display name or unique `MT-` code. Open a public profile to see its last synced Stat Points, then send a request. Accepting it adds each person to the other's list, ordered by points. The Friends badge counts unanswered requests. Historical comparisons are planned.

## Language

Choose English (default), हिन्दी or తెలుగు on the welcome screen, during profile setup or from **Profile → Settings → App language**. The app saves your choice on the device and syncs it to your Supabase account. New coach answers and session recaps use the selected language. Each language has its own recap cache.

[Sarvam Mayura](https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura) translates static interface text during development. Reviewed translations ship with the app, so switching languages works offline without an API call. Names, bios, messages and health records are excluded from translation. Developers adding new text can add the English key to [translations.json](mobile/src/translations.json) and run `node scripts/translate.mjs` from the root with the server key configured. Review the output and translate strings containing placeholders manually.

## Run your own copy

Use Node.js 22.13+ on the 22.x line, 24.3+ on the 24.x line, or Node 26, plus npm, a Supabase project and a phone. Use Expo Go with SDK 58 for the iPhone preview or a native Android build for Health Connect. Keep the phone and computer on the same trusted Wi-Fi network for local testing.

**Developers only.** To rebuild the Android APK, use your own Expo project and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in its **preview** environment. Use the Supabase publishable key. Keep the Sarvam key in the hosted function. From `mobile`, run `npx eas-cli build --platform android --profile judges` after configuring Supabase.

### 1. Configure Supabase

1. Create a [Supabase project](https://supabase.com/dashboard). Run [supabase/schema.sql](supabase/schema.sql) in its SQL Editor. This sets up profiles, unique codes, profile photos, private workouts and access rules. Run [measurements.sql](supabase/measurements.sql) for private height and weight storage. Then run [friends.sql](supabase/friends.sql) once to enable requests and Realtime. For background push, run [push.sql](supabase/push.sql) once after Friends. Run each migration once. Skip any already applied to your project.
2. In **Authentication**, enable Email and **Confirm email**. The [default mail service](https://supabase.com/docs/guides/auth/auth-smtp) limits delivery to project team addresses. Configure custom SMTP before inviting outside testers.
3. For Google login, enable Google in Supabase, set its provider credentials there and register the Supabase provider callback in Google Cloud. Keep Google secrets outside the app.
4. From the repository root, run the following in PowerShell. The copy step preserves an existing configuration.

```powershell
cd mobile
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

In `mobile/.env`, fill in `EXPO_PUBLIC_SUPABASE_URL` with the project URL and `EXPO_PUBLIC_SUPABASE_ANON_KEY` with its publishable or legacy anon key. Only public client configuration belongs here. Never use a service-role key.

### 2. Start Expo and set the return address

Run this from `mobile`.

```powershell
npx expo start --lan --clear
```

In **Authentication → URL Configuration**, add the exact Expo address printed by Metro with `/--/auth/callback` appended. For example, `exp://192.168.1.10:8081` becomes `exp://192.168.1.10:8081/--/auth/callback`. Set the latter as the development Site URL and add it to Redirect URLs. Update both when the computer's address or port changes. Add `movetogether://auth/callback` for installed builds. Replace the development fallback and remove LAN entries before release.

Scan the QR code on your iPhone. If the email opens but the app does not return, go back to **Log in** and enter the confirmed email and password. Each confirmation link works once. Restart Expo after editing environment values.

### Friend notifications

Expo Go supports the in-app popup and tab badge. Requests refresh on open and resume, through Supabase Realtime, and every minute while active. Background push requires a [configured Expo build](https://docs.expo.dev/push-notifications/push-notifications-setup/) with an EAS project ID, platform credentials and permission. Use **Enable request alerts** in Friends on that build. For iPhone, configure Apple push credentials. The database queues a generic message for the recipient's registered devices through Expo. The app does not include names, workout data or scores in the push.

## Run the Sarvam coach

**Testing a configured build** — Sign in and open the coach. The app calls the Supabase Edge Function over HTTPS using your existing session. Chat, workout recaps, Dictate and Bulbul work without a local coach server or a tester-supplied API key. Expo Go still needs access to Metro to load the development app.

**Hosting your own copy** — The [coach function](supabase/functions/coach/index.ts) uses the project already configured in `mobile/.env`. Run [coach.sql](supabase/coach.sql) in that project's SQL Editor. In the Supabase dashboard, add `SARVAM_API_KEY` under Edge Function secrets. Keep this value out of the mobile configuration and Git. With your own project reference, deploy from the repository root.

```powershell
npx.cmd --yes supabase@3.8.0 login
npx.cmd --yes supabase@3.8.0 functions deploy coach --use-api --remote=YOUR_PROJECT_REF
```

Each account gets up to 5 attempts per minute and 30 per rolling 24 hours on each route. Chat and workout summaries share the chat route. Bulbul and Dictate have separate limits. The quota table stores request timestamps, account IDs and route names. Chat replies use `sarvam-105b-conversations` with a 320-token limit. Sarvam API usage counts against the project owner's credits.

For optional local development only, set `EXPO_PUBLIC_COACH_URL=http://YOUR_LAN_IP:8787` in `mobile/.env` and run `node server.mjs` with the key in the root `.env`. Keep this unauthenticated server on trusted Wi-Fi. Remove the override and restart Expo to switch back to the cloud.

The coach receives up to ten recent messages. **Personalize with today’s activity** also sends available steps, active calories, distance and the full seven-day score for that request. The app excludes GPS routes, sleep, height, weight and the workout subtotal from the metrics it sends. Avoid including private details in chat.

**Session recaps** send only activity type, active duration and available steps, distance and average speed. Follow-ups include the same stats. Successful recaps are cached on the device by account and workout. **Dictate** sends a microphone clip of up to 27 seconds to [Sarvam Dictate](https://docs.sarvam.ai/api/api-guides-tutorials/dictate/overview) through the same server. Cancel to discard a recording. A transcript stays editable until you send it. No second API key is needed.

[chat.py](chat.py) is an independent SDK example. It uses the `sarvamai` Python package and reads `SARVAM_API_KEY` from the process environment. Running it makes a separate API call and is optional.

**Listen** under a coach reply or workout chat recap sends just that reply and the selected language to [Sarvam Bulbul](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/overview) through the coach server. Tap again to cancel or stop. The phone keeps up to five recent clips for replay and clears them when the chat closes.

## Where data lives

| Data | Storage and visibility |
| --- | --- |
| Login and session | Supabase Auth manages identity. The phone restores the session until sign-out or expiry. |
| Profile | Signed-in users can read profile fields including the unique code and synced score. The photo bucket is public. Only the owner can edit their profile. |
| Friend requests | Only the two participants can read a request. Each account can read only its own registered device tokens. |
| Workouts and GPS routes | Cached per account on the device and synced to owner-only Supabase rows. Pending uploads retry when the app returns to the foreground or the account signs in again. |
| Health and appearance | The full daily points history and dark-mode preference stay on the device under the account ID. Older workouts without an account ID remain separate. |

See the [fitness app plan](FITNESS_APP_PLAN.md) for implementation details, tests and the Friends roadmap.
