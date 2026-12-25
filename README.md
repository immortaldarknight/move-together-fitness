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

**Prototype status:** daily score calculation is present in the app, but friend accounts, score sharing, and comparison history are not implemented yet. The current Home score uses a zero weight modifier and does not yet smooth against saved prior scores. The Friends tab is a planned part of the product, not a working network feature.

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
- Activity history is currently stored locally with AsyncStorage; friend accounts and cloud sync are not implemented yet.

## Optional Sarvam API smoke test

`chat.py` is a separate Python example that makes one Sarvam chat completion call. Install its SDK with:

```powershell
pip install sarvamai
```

Set `SARVAM_API_KEY` in your local environment before running `python .\chat.py`. Never put the key in source code or commit it. The root `.env` file is ignored by Git; provide your own key locally.

## Project notes

See [FITNESS_APP_PLAN.md](FITNESS_APP_PLAN.md) for the product plan, detailed Stat Points calculation, design system, and current implementation notes.
