# Move Together

**Stat Points give you a reason to move today.** Your score counts the last seven days of activity, up to 1,000 points. Earn 10 points on Monday and those 10 drop out the following Monday. You can see what expires tomorrow, start a walk and check how much of the gap you closed.

Move Together is an iPhone-first fitness app for the **Stop Procrastinating** hackathon category. The aim is friendly competition without an unbeatable lifetime lead. A friend who starts this week can catch someone who started months ago.

## How Stat Points work

The app weights steps at **40%**, active calories at **35%** and walking or running distance at **15%**. A **10% weight-trend adjustment** is reserved for a future opt-in feature and currently contributes zero. Sleep does not affect the score.

| Same effort, different starting balance | Points earned | New balance |
| --- | ---: | ---: |
| 1,000 steps starting at 0 | 10 | 10 |
| 1,000 steps starting at 500 | 7 | 507 |
| 1,000 steps starting at 800 | 6 | 806 |

These examples hold calories and distance at zero. The same activity earns fewer points as the balance rises. A new sync updates today's award without counting the same steps twice. See the [formula and worked examples](FITNESS_APP_PLAN.md#stat-points) or [scoring code](mobile/src/statPoints.ts).

**Available now** — Home and Profile show a score gauge. The calendar shows points earned and expired, streaks, activity rings and personal records. Every profile has a unique code.

**Planned for Friends** — Find someone by code, agree to share scores and compare seven-day balances on a history graph. The Friends icon is a placeholder in this build. There is no live leaderboard yet.

## A short demo

1. **Create an account.** Choose **Sign up with email**, set a password of at least eight characters, and confirm the newest email on the same phone. Pick a display name and optionally a photo. Returning users can log in with a password or continue with Google.
2. **Record a walk.** Open **Activity**, select walking and confirm **Start**. Allow motion and foreground location for steps and a route. Keep the app open and walk for at least 60 active seconds. Pause time does not count.
3. **Check the result.** Stop to see the summary. Tap the monthly count in Activity to reopen the workout and its map. On Home, select the date and switch the calendar to **Points**. A short walk can round to zero.
4. **Ask the coach.** With the [local coach server](#run-the-sarvam-coach) running, open **Your fitness coach** and ask “What could I do in ten minutes to earn more Stat Points?” The app calculates the score locally. Sarvam explains it.
5. **Test persistence.** Sign out from **Profile**. The welcome screen replaces the fitness tabs. Log back in to check your saved profile and workout.

### What works on iPhone

| Expo Go preview | iOS build with HealthKit |
| --- | --- |
| Motion permission enables the phone's step history. Saved workout steps and distance produce a private **Workout subtotal**. | With permission, Apple Health supplies daily steps, active calories and walking/running distance for full Stat Points. Sleep appears separately. |
| Test email and password sign-up here. A Google browser handoff may fail in Expo Go. | Use an [iOS development build](https://docs.expo.dev/guides/authentication/) to test the installed app's Google callback. |

The phone's step chart and the workout subtotal use different data. Granting step access alone does not turn all daily steps into full Stat Points. A subtotal is never added to Apple Health or published as a full score.

## Run your own copy

Use Node.js 22.13+ on the 22.x line, 24.3+ on the 24.x line, or Node 26, plus npm, a Supabase project and an iPhone with a compatible Expo Go version. Keep the phone and computer on the same trusted Wi-Fi network for local testing.

### 1. Configure Supabase

1. Create a [Supabase project](https://supabase.com/dashboard). Run [supabase/schema.sql](supabase/schema.sql) in its SQL Editor. This sets up profiles, unique codes, profile photos, private workouts and access rules.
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

## Run the Sarvam coach

The optional Node server calls **Sarvam-105B** using `sarvam-105b-conversations`. Set `SARVAM_API_KEY` in a private `.env` file at the **repository root**, separate from `mobile/.env`. Open a second PowerShell window at the root and run the server.

```powershell
node server.mjs
```

The app uses the Expo computer's address on port 8787. Check [local server status](http://localhost:8787/health) on that computer. This development server uses HTTP and has no user authentication. Keep it on a trusted network. It limits each source IP to five requests per minute and 30 per rolling day, with a 320-token reply limit.

The coach receives up to ten recent messages. **Personalize with today’s activity** also sends available steps, active calories, distance and the full seven-day score for that request. The app excludes GPS routes, sleep, height, weight and the workout subtotal from the metrics it sends. Avoid including private details in chat.

[chat.py](chat.py) is an independent SDK example. It uses the `sarvamai` Python package and reads `SARVAM_API_KEY` from the process environment. Running it makes a separate API call and is optional.

## Where data lives

| Data | Storage and visibility |
| --- | --- |
| Login and session | Supabase Auth manages identity. The phone restores the session until sign-out or expiry. |
| Profile | Signed-in users can read profile fields including the unique code and synced score. The photo bucket is public. Only the owner can edit their profile. |
| Workouts and GPS routes | Cached per account on the device and synced to owner-only Supabase rows. Pending uploads retry when the app returns to the foreground or the account signs in again. |
| Health and appearance | The full daily points history and dark-mode preference stay on the device under the account ID. Older workouts without an account ID remain separate. |

See the [fitness app plan](FITNESS_APP_PLAN.md) for implementation details, tests and the Friends roadmap.
