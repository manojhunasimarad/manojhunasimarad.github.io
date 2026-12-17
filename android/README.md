# Dinachari for Android

A small native app (`io.github.manojhunasimarad.dinachari`, Java, no AndroidX) around the live site, adding what a web
page can't do on a phone: alarms that ring with the app closed and the phone locked, a voice, and a task to stop the
wake-up alarm.

**Install:** on the phone, open
<https://github.com/manojhunasimarad/manojhunasimarad.github.io/releases/latest/download/Dinachari.apk> and install it.
Each new build installs over the old one.

## How it works

- `MainActivity` opens <https://manojhunasimarad.github.io/> in a WebView, so site updates need no new APK. The page
  sees `window.KitchenAndroid` (save a file, share, keep awake: the helpers Dinachari already used) and
  `window.DinachariNative` (alarms).
- The page sends a **plan** (`day/phone.mjs` builds it): repeating rules (wake-up, leave for the office, cleaning,
  meal prep, review, wind-down, lights out, trading), one-off moments (Kitchen prep, cooking timers) and each day's
  words (the morning briefing, today's cleaning steps). The phone keeps it (`Store`), so alarms ring for weeks without
  opening the app.
- `Scheduler` keeps two system alarms set: the next loud one with `setAlarmClock` (on time in any battery mode, shown
  in the status bar) and the next gentle one with `setExactAndAllowWhileIdle`. Reboots, updates and clock changes
  reschedule (`AlarmReceiver`).
- `RingService` (a media foreground service) rings: a melodic tune made on the phone (`Melody`, no audio files),
  text-to-speech (`Voice`), vibration, and the full-screen `RingActivity` over the lock screen.

## The wake-up

1. A soft, melodic tune that grows over 45 s (melodic alarms are linked with less grogginess than harsh beeps), the
   screen at full brightness, the voice: "Good morning. It's 6:00. Time to get up. Go and scan the code in the
   bathroom." Vibration after 25 s. The alarm volume is raised to at least 70% and put back afterwards.
2. The task: scan the barcode you saved (`ScanActivity`, ZXing) — getting up, walking, light — or 3 sums. The alarm goes
   quiet while you work on it and comes back after 30 s of nothing (90 s while scanning). After 45 s of scanning,
   "Can't scan it" offers 5 sums instead. One 5-minute snooze, set in Settings.
3. Done: the briefing is read out (time, office or home and when to leave, today's three, meals and soaking, cleaning,
   the next study step). Dinachari logs the wake-up time.
4. 5 minutes later, "Still up?": tap within a minute, or it rings again with sums.

Lights out plays a low, slow tune with a dim screen and stops when the phone goes on charge (logged as bedtime), with
"15 more minutes" twice. Cooking timers ring and say the dish until Stop. Gentle reminders chime and speak once, and
only speak when the phone isn't on silent or in a call.

## v2: the day plan on the phone

- **Block reminders.** Dinachari plans the day in blocks (`day/plan.mjs`) and sends each study, workout, cooking,
  order, cleaning and reading block for the next week. A study block arms `FocusService`: the timer counts only
  while the phone lies face down, pauses (and says so) when it is picked up, and reports the minutes as study.
- **Late.** With each day come late versions of the morning and the evening. When the wake-up stops 40 minutes
  late, or a ride home ends late, `Late` applies the matching version: the block reminders move or drop and the
  voice says what changed (e.g. no workout, DSA 30 minutes instead of 45, 15 minutes moved to tonight).
- **Rides.** `RideService` logs scooter rides between home and the office: armed by the leave reminders (by itself
  with "Allow all the time" location, otherwise from the notification's "Log the ride"), it starts on moving and
  stops at the other place, learned from where rides end. `day/commute.mjs` groups rides into routes and learns
  the best time to leave and the quickest road.
- **Screen time.** `Usage` reads the phone's own usage records (with usage access): minutes per app, unlocks and
  screen-on time; Dinachari shows reels and video next to study.

## Kitchen: Cook with me

Kitchen From Zero (opened inside this app at `/Kitchen/`) has a hands-free cooking mode. The app gives it what a web
page can't do on a phone:

- `listen(lang)`: one spoken command through the phone's recogniser (`Listener`): Indian English, Kannada, or both
  (Android 14+ switches between them). Up to five guesses come back as a `dinachari-voice` event; the page matches
  them. The microphone permission is asked the first time.
- `wave(on)`: a hand waved over the earpiece (the proximity sensor, `Wave`) starts listening, so messy hands never
  touch the screen. Only while the app is open.
- `speakAs(text, lang, queue)`: English steps with Kannada replies, when the phone has a Kannada voice (`voices()`).
- `cookTimer(json)` / `cancelCookTimers()`: when you leave the app mid-cook, the page hands its pot timers to the
  alarm scheduler, so they ring like any cooking timer; back in the app, it takes them back.

## Build

CI (`.github/workflows/android.yml`) builds on every change under `android/` and publishes from `main`. Locally,
with JDK 17 and Gradle 8.7+: `gradle -p android assembleRelease`.

Signing uses `android/dinachari-signing.jks` (in the repo, so every build has the same key and installs over the last).
For a private key instead, add the repository secrets `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`; switching keys means uninstalling the app once.
