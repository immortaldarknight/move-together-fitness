# Move Together

Move Together is an iPhone-first fitness app prototype built with Expo and React Native. It tracks daily steps, shows weekly activity trends, and lets people confirm and record timed activities such as walking, running, cycling, yoga, strength training, and meditation.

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

See [FITNESS_APP_PLAN.md](FITNESS_APP_PLAN.md) for the product plan, Stat Points calculation, design system, and current implementation notes.
