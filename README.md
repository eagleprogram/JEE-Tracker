# JEE 2027 Study Tracker & Planner — v2.0

> [!WARNING]
> **Official Web App Only — No `.exe` Download**
>
> **JEE-Tracker** is strictly a browser-based offline web app (PWA) hosted at **[eagleprogram.github.io/JEE-Tracker](https://eagleprogram.github.io/JEE-Tracker/)**. There is **no `.exe` installer** or desktop download.
>
> Any cloned repository or third-party site offering a `JEE-Tracker.exe` file—or telling you to bypass Windows SmartScreen—is unauthorized and likely malware.

JEE Study Tracker v2.0 is a complete, modular overhaul of a personal productivity tool designed specifically for JEE 2027 aspirants. Unlike generic study apps, this tracker combines a precision-engineered study timer, a comprehensive syllabus tracker, and a visual reward system (garden & heatmap) into an offline-first, installable Progressive Web App (PWA).

Rebuilt from the ground up using modern ES module architecture, this version eliminates previous bottlenecks and bug traps, such as the XSS vulnerability in the task planner and the phantom features that never triggered. The core remains an accurate, `performance.now()`-based timer capable of handling midnight rollovers and crash recovery. The day-to-day experience is enhanced by a seamless planner calendar, a 9-tag syllabus progress monitor across Physics, Chemistry, and Mathematics, and a mock test dashboard that supports mistake tagging and file attachments. The app automatically generates stunning A4 weekly and monthly reports and can send them via email through a secure Cloudflare Worker proxy.

For multi-device users, Firebase Firestore provides effortless, cross-device synchronization of study logs, planner tasks, sleep data, and syllabus progress. Reminders now have two delivery channels: in-tab notifications (always on, no setup) and an optional background push channel — powered by Firebase Cloud Messaging and a free GitHub Actions cron job — that reaches the device even when the browser is fully closed. Everything is designed to work offline-first, ensuring students can maintain their focus without worrying about network connectivity. This v2.0 isn't just a feature update; it's a refactoring milestone, structured into modular, single-responsibility files, making it significantly more maintainable, performant, and resilient for the years of preparation ahead. It's more than a tracker—it's a complete daily study companion built with a developer's precision and a student's needs in mind.

## Key Features

* **Precision Timer Engine:** Powered by `performance.now()`, handles midnight rollovers, session recovery, and auto-saves every 20 seconds.
* **Comprehensive Planner:** Includes a daily to-do list, interactive calendar, and task management.
* **Question Practice Tracker:** Records the approximate number of questions solved each day, automatically prompts after a completed sleep log, and shows a color-coded weekly question ring. The data is included in backups, cloud sync, and reports.
* **Syllabus Tracker:** 9 custom tags per chapter across Physics, Chemistry, and Mathematics with visual progress bars.
* **Advanced Analytics:** Visualize your habits with a 12-month study heatmap, weekly subject trend charts, and an interactive tree garden that rewards 10-hour streaks.
* **Automated A4 Reports:** Generates professional, stylized weekly and monthly PNG reports with automatic email delivery via Cloudflare Worker.
* **Mock Test & Analysis:** IndexedDB-backed storage for scores, mistake tags (e.g., "Concept gap", "Calculation error"), and file attachments (images/PDFs).
* **Chapter-Wise Mistakes:** Dedicated mistakes log tied to individual syllabus chapters.
* **Offline-First PWA:** Service worker caching enables full functionality without an internet connection, including the question-practice tracker module.
* **Cross-Device Cloud Sync:** Merge-based sync across devices using Firebase Auth and Firestore (combines study logs, planner, sleep, syllabus, question counts, and mock-test/mistake metadata without silently overwriting either side, with an optional force-overwrite escape hatch; file attachments stay device-local).
* **Background Push Reminders:** Optional second delivery channel (Firebase Cloud Messaging + a free GitHub Actions cron job) that delivers reminders/alarms even when the browser is fully closed.
* **Google Calendar Sync:** Pushes the next 7 days of planner tasks into the user's real primary Google Calendar as all-day events, and lists their own upcoming Google Calendar events in the app. Syncs on sign-in and on tap (not a continuous background sync).

---

## Tech Stack

* **Frontend:** HTML5 / CSS3 / Vanilla JavaScript (ES Modules)
* **Authentication & Sync:** Firebase Auth (Google Sign-In) + Firestore
* **Attachments:** IndexedDB (mock test files and images)
* **Background Push:** Firebase Cloud Messaging (FCM) + a Node script scheduled by GitHub Actions
* **Email Automation:** Cloudflare Worker + Brevo (Sendinblue)
* **Hosting & PWA:** GitHub Pages (100% static, installable)

---

## Folder Structure

```text
JEE-Tracker/
├── LICENSE.txt
├── README.md
├── AUDIT_LOG.md                      — running log of the module-by-module code audit (bugs found + fixed, batch by batch)
├── index.html                       — page shell, all markup
├── manifest.json                    — PWA manifest
├── sw.js                            — service worker (offline app-shell caching + background push display)
├── .github/
│   └── workflows/
│       └── scheduled-alarms.yml     — GitHub Actions cron (every 5 min) that runs the push scheduler
├── server/
│   ├── package.json                 — scheduler dependencies (firebase-admin)
│   ├── send-scheduled-alarms.js     — reads Firestore, decides which reminders are due, sends FCM pushes
│   └── .gitignore                   — ignores node_modules/
├── assets/
│   ├── icon-192.png / icon-512.png                 — PWA icons
│   ├── icon-192-maskable.png / icon-512-maskable.png — maskable variants for adaptive home-screen icons
│   ├── target-icon.png              — used for the header title icon
│   └── garden-icon.png              — garden chart icon
├── css/
│   ├── variables.css    — color/spacing tokens + shared --tint-* button palette
│   ├── base.css         — layout, sidebar, scrollbars
│   ├── components.css   — cards, buttons, modals, inputs, badges
│   └── charts.css       — garden, heatmap, pie, trend chart styling
└── js/
    ├── utils.js              — pure helper functions, no DOM/storage
    ├── storage.js            — the only file that touches localStorage/IndexedDB
    ├── timer.js              — study/break timer state machine
    ├── notifications.js      — idle nudge, break overrun, reminders, pings (in-tab delivery)
    ├── push-notifications.js — registers the device for background push (FCM token + VAPID key)
    ├── planner.js            — to-do list + calendar
    ├── history.js            — logs, per-entry delete
    ├── sleep.js              — sleep/wake log
    ├── questions.js          — daily question count prompt + weekly question-practice ring
    ├── syllabus.js           — chapter-by-chapter syllabus tracker
    ├── mocktest.js           — mock test scores + mistake tags
    ├── mistakes.js           — chapter-wise mistakes tracker
    ├── youtube.js            — study-music player + history
    ├── charts.js             — garden, heatmap, streak, trend
    ├── week-nav.js           — shared per-widget "which week am I viewing" state
    ├── reports.js            — share/download/email reports
    ├── backup.js             — export/import JSON
    ├── firebase-sync.js      — auth + cloud sync
    ├── google-calendar.js    — two-way-ish sync of planner tasks with the user's real Google Calendar
    ├── ui.js                 — sidebar, toasts, countdown
    └── main.js               — entry point, wires it all
```

The account/guest "person" icon is no longer a separate PNG (`icon-user.png` was removed) — it's now an inline SVG data URI used directly as a CSS mask in `components.css`, so it can be recolored with a plain CSS variable and doesn't need its own file.

## Background Push Notifications

In-tab reminders work out of the box and need no configuration. For reminders that should arrive even when the browser is fully closed, this repo adds an optional background channel:

1. The browser registers a push token with Firebase Cloud Messaging and saves it to the user's Firestore document (`js/push-notifications.js`).
2. `server/send-scheduled-alarms.js` reads notification settings from Firestore, works out what's due, and sends the matching push message(s).
3. `.github/workflows/scheduled-alarms.yml` runs that script every 5 minutes for free via GitHub Actions — no server to host or pay for.
4. `sw.js` receives the push in the background and shows the same alarm notification (sound/vibrate/"Stop Alarm") it already shows in-tab.

Break-overrun and idle-nudge reminders remain tab-only, since they depend on live timer state that isn't synced to Firestore in real time. Every other reminder type (revision, parent log, sleep, planner tasks, exam milestones, backup) is covered.

## Known Bugs Fixed in This Rebuild

During the v2.0 code audit, the following critical and phantom bugs were confirmed and permanently resolved:

* **Planner XSS** – Task text is now strictly escaped using `escapeHtml()`.
* **Missing `renderSyncUI` / `deleteCloudData`** – Sync UI and cloud data deletion now function correctly.
* **Subject-Modal Back Button** – Cancelling subject selection no longer freezes the timer.
* **Idle Nudge, Exam Milestone pings, and Backup Reminder** – All three features now have fully implemented, working logic (previously only the UI existed).
* **Heatmap 0-hour cells** – Colors are now clearly visible against the dark card background.

## Resources Used

* **GitHub Pages** — Hosting (repo: `eagleprogram/JEE-Tracker`)
* **Firebase** — Auth + Firestore (free Spark plan) + Cloud Messaging for background push
* **GitHub Actions** — Free scheduled cron job for background push delivery
* **Cloudflare Worker** — Email-sending proxy (keeps the Brevo API key server-side)
* **Brevo (Sendinblue)** — Transactional email provider

