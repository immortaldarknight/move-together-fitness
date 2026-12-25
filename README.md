# Move Together

**Move Together turns daily movement into Stat Points people can compare with friends.** The app is built around a simple idea: make progress visible, then make it more motivating through friendly competition.

## The core idea: Stat Points

Each day, a user's movement contributes to a score from 0 to 1,000. The score combines steps, active calories, and distance, then can include a small weight-trend adjustment. Friends will be able to compare their Stat Points over time, see daily or weekly/monthly trends, and encourage one another. Sharing is intended to be opt-in, with Stat Points as the main comparison and other health metrics shared only when the user chooses.

The scoring targets are 10,000 steps, 600 active calories, and 8 km. Each metric is normalized to its target and capped at 120% so one unusually large or faulty reading cannot dominate the score:

```text
Base = clamp(1000 × (0.40 × step ratio
                  + 0.35 × calorie ratio
                  + 0.15 × distance ratio), 0, 900)
Raw day score = clamp(Base + weight-trend modifier, 0, 1000)
Displayed score = round(0.70 × previous score + 0.30 × raw day score)
```

The weight-trend modifier is bounded from -100 to +100. Height and weight are meant to calibrate activity expectations, not penalize a person's body size. See [FITNESS_APP_PLAN.md](FITNESS_APP_PLAN.md) for the formulas, an example, and edge cases.

**Prototype status:** daily score calculation and a red-to-green semicircle score display are present on Home and Profile. The gauge uses a correctly sized arc and shows the score below it. The Profile screen supports email sign-in, Google OAuth, a unique public code, profile editing, interests, social links, and photo upload. Cloud profile data is active after the Supabase setup below. Friend search, score sharing, and comparison history are not implemented yet. The current Home score uses a zero weight modifier and does not yet smooth against saved prior scores. Dark appearance persists across app screens until the user switches it off in Profile settings.

## Run the mobile app

### Requirements

- Node.js and npm
- Expo Go on an iPhone for the current preview
- Phone and computer on the same Wi-Fi network

### Start Expo

From the project folder:

```powershell
cd mobile
npm install
npx expo start --lan
```

Scan the QR code with Expo Go. If Expo is already running, press `r` in its terminal to reload the app after code changes.

## Current platform notes

- iPhone step counts use the phone's motion sensor when permission is granted.
- A confirmed activity starts a timer; outdoor distance and speed need location permission. Completed sessions are saved locally on the device.
- Apple Health data (including calories, distance, sleep, height, and weight) requires an iOS development build. It is not available in Expo Go.
- Activity history is currently stored locally with AsyncStorage. Profiles use cloud storage after Supabase is configured; activity and daily score history are not yet synced.

## Configure cloud profiles and sign-in

The Profile tab uses Supabase Auth, Database, and Storage. Until these steps are complete, sign-in buttons stay disabled and no profile data is sent anywhere.

1. Create a free project at [supabase.com/dashboard](https://supabase.com/dashboard) and wait for it to finish provisioning.
2. In the project, open **SQL Editor**, create a query, paste in [`supabase/schema.sql`](supabase/schema.sql), and run it. This creates the public profile table, unique-code trigger, and photo bucket with access rules.
3. Click **Connect** in the project dashboard to copy the **Project URL** and **publishable key** (or find them under **Settings → API Keys**). Put them in a new `mobile/.env` file using this format (the file is ignored by Git):

   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-publishable-anon-key
   ```

4. In **Authentication → URL Configuration**, add `movetogether://auth/callback` and `exp://**` to the allowed redirect URLs. The Expo Go pattern is for local testing; replace it with exact app links when preparing a release.
5. In **Authentication → Sign In / Providers**, enable Google and Email. Google OAuth needs provider credentials from Google Cloud. The app accepts either an email code or a magic link; it sends a return URL and handles the sign-in callback. No phone/SMS provider is needed.
6. Restart Expo from `mobile` so it loads the new values: `npx expo start --lan --clear`.

Email sign-in can be tested in Expo Go. Google OAuth needs an iOS development build because Expo Go cannot register the app's custom OAuth return scheme; the app explains this if Google is tapped in Expo Go.

The **Dark appearance** switch under Profile settings saves the preference locally and applies it across Home, Activity, Profile, detail screens, and chat.

The mobile app only uses the publishable/anon key. Never put a Supabase service-role key in the app or send one to anyone. The profile fields and photo are public by design; account phone/email remain in Supabase Auth and are not shown on the profile.

## Try the Sarvam fitness coach

The Home screen has a **Fitness coach** card powered by Sarvam-105B. To use it, keep your iPhone and computer on the same Wi-Fi network and run the local server from the repository root in one PowerShell window:

```powershell
node server.mjs
```

Then start Expo from a second window as above. The coach server reads `SARVAM_API_KEY` from the root `.env`; the mobile app never receives the key. In the coach screen, turn on **Personalize with today's activity** only when you want to send today's Stat Points, steps, active calories, and distance to Sarvam for that reply. Weight, sleep, and heart rate are not included. Replies are capped at 320 tokens, with limits of 5 messages per minute and 30 per day per device.

## Optional Sarvam API smoke test

`chat.py` is a separate Python example that makes one Sarvam chat completion call. Install its SDK with:

```powershell
pip install sarvamai
```

Set `SARVAM_API_KEY` in your local environment before running `python .\chat.py`. Never put the key in source code or commit it. The root `.env` file is ignored by Git; provide your own key locally.

## Project notes

See [FITNESS_APP_PLAN.md](FITNESS_APP_PLAN.md) for the product plan, detailed Stat Points calculation, design system, and current implementation notes.
