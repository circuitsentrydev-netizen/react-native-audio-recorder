# Voice Journal — Task 3

A simple React Native voice journal built with Expo. It lets you record, play, rename, search and delete voice notes. Audio files are kept in the app's document storage and note details are saved locally, so the journal works offline.

## Requirements

- Node.js LTS
- npm
- Expo Go on a physical Android or iPhone for a quick test
- Microphone permission

## Install and run

```bash
npm install
npx expo start
```

Scan the QR code using Expo Go. For Android:

```bash
npx expo start --android
```

For iOS (requires macOS and Xcode for a local native build):

```bash
npx expo run:ios
```

## Features

- Record audio using the device microphone
- Save recordings in the app's document directory
- Show saved notes with date, time and duration
- Play and pause recordings
- Rename voice notes
- Search by note name
- Delete a note and its audio file
- Local storage and offline access

## Storage and permissions

Audio files are stored in the app's private document directory. The note list is stored with AsyncStorage. The app asks for microphone permission when the user starts the first recording. It does not need broad device storage access because recordings remain inside the app's own storage.

## Notes

- Use a real phone to test microphone recording and playback. Browser preview does not provide the same native recording experience.
- Uninstalling the app removes its private local recordings.
- Cloud backup is not included because it is optional in the task.
- Playback speed controls are not included; the required play/pause controls are included.

## Project structure

```text
voice-journal/
├── App.tsx
├── app.json
├── package.json
├── tsconfig.json
└── README.md
```
