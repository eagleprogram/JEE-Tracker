// IMPORTANT: bump this version string on every deploy that changes any file
// listed in APP_SHELL below (i.e. basically every deploy). The fetch handler
// is cache-first, so returning visitors keep getting served whatever was
// cached under CACHE_NAME until the string itself changes — that's the only
// thing that makes the activate handler below delete the old cache and let
// the new files be fetched fresh. Forgetting this step means fixes silently
// never reach anyone who doesn't manually hard-refresh.
const CACHE_NAME = "jee-tracker-v2.8.14";

// ----------------- BACKGROUND PUSH (Firebase Cloud Messaging) -----------------
// Handles push messages that arrive while no tab of this app is open or
// focused — the one channel that can still reach the user with the browser
// fully closed (as far as the OS/platform allows at all — see the "HONEST
// LIMIT" comment in js/push-notifications.js). Sent by the free scheduled
// job in server/send-scheduled-alarms.js.
//
// A classic (non-module) service worker can't `import` js/firebase-sync.js,
// so the Firebase compat SDK is loaded the same way that file loads it in
// index.html, and the same PUBLIC (client-side-safe) config values are
// duplicated here — there is no secret in a Firebase web config; it's
// designed to be embedded in client code. Keep this object in sync with
// FIREBASE_CONFIG in js/firebase-sync.js if that project is ever rotated.
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCHvTipTo9yc19FOB-o31GfRu0El3SIqzc",
  authDomain: "jee-study-tracker-99.firebaseapp.com",
  projectId: "jee-study-tracker-99",
  storageBucket: "jee-study-tracker-99.firebasestorage.app",
  messagingSenderId: "221533539699",
  appId: "1:221533539699:web:5a68a74a33898627cb4906"
});

const messaging = firebase.messaging();

// The scheduled server script sends DATA-ONLY messages (no top-level
// "notification" field) on purpose. A "notification" payload gets
// auto-displayed by the browser with no way to control its tag, vibrate
// pattern, or action buttons from here — that would make a server-sent
// alarm look and behave differently from every in-tab one. Data-only
// messages always land in onBackgroundMessage instead, so this builds the
// exact same requireInteraction + vibrate + "Stop Alarm" action notification
// that fireOsNotification() in js/notifications.js already builds — one
// consistent alarm experience no matter which path sent it. The existing
// notificationclick handler further down already handles taps on these
// (same tag/action shape), so nothing extra is needed there.
messaging.onBackgroundMessage((payload) => {
  const d = payload.data || {};
  const title = d.title || "JEE Tracker reminder";
  const persistent = d.persistent !== "0";
  self.registration.showNotification(title, {
    body: d.body || "",
    icon: "./assets/icon-192.png",
    badge: "./assets/icon-192.png",
    tag: "jee-alarm-" + String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    renotify: true,
    requireInteraction: persistent,
    vibrate: persistent ? [300, 100, 300, 100, 300] : [150],
    actions: persistent ? [{ action: "stop-alarm", title: "Stop Alarm" }] : []
  });
});

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/variables.css",
  "./css/base.css",
  "./css/components.css",
  "./css/charts.css",
  "./js/utils.js",
  "./js/storage.js",
  "./js/timer.js",
  "./js/notifications.js",
  "./js/push-notifications.js",
  "./js/planner.js",
  "./js/history.js",
  "./js/sleep.js",
  "./js/questions.js",
  "./js/week-nav.js",
  "./js/syllabus.js",
  "./js/mocktest.js",
  "./js/mistakes.js",
  "./js/youtube.js",
  "./js/charts.js",
  "./js/reports.js",
  "./js/backup.js",
  "./js/firebase-sync.js",
  "./js/google-calendar.js",
  "./js/ui.js",
  "./js/main.js",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/icon-192-maskable.png",
  "./assets/icon-512-maskable.png",
  "./assets/target-icon.png",
  "./assets/garden-icon.png"
];

// Third-party files that index.html loads with plain <script>/<link> tags.
// They are cross-origin, so before this fix the service worker ignored them
// completely: offline, `firebase` and `JSZip` simply did not exist and the
// Google Fonts stylesheet failed. Caching them lets the app boot (and the
// signed-in Firebase session restore) with no connection. Versions are
// pinned in the URLs, so cache-first is safe.
const CDN_PRECACHE = [
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  "https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Sora:wght@700;800&family=Space+Grotesk:wght@500;600;700&display=swap"
];

function isCacheableCdn(url) {
  if (url.hostname === "www.gstatic.com") return url.pathname.startsWith("/firebasejs/");
  return url.hostname === "cdnjs.cloudflare.com" ||
         url.hostname === "fonts.googleapis.com" ||
         url.hostname === "fonts.gstatic.com";
}

self.addEventListener("install", (event) => {
  // {cache: "reload"} forces a real network round-trip so the new cache
  // holds what is actually deployed, not a stale browser-disk-cached copy.
  // A non-OK response (e.g. a 404 for a file missing from the repo) now
  // fails the install instead of being cached as if it were the file —
  // the old worker keeps running and the problem is visible, rather than
  // silently shipping an offline cache with a broken module in it.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async (url) => {
      const res = await fetch(new Request(url, { cache: "reload" }));
      if (!res.ok) throw new Error("Precache failed for " + url + " (" + res.status + ")");
      await cache.put(url, res);
    }));
    // CDN files are best-effort: if one is unreachable right now the
    // runtime handler below still caches it the first time it loads.
    await Promise.all(CDN_PRECACHE.map((url) =>
      fetch(new Request(url, { mode: "no-cors" }))
        .then((res) => cache.put(url, res))
        .catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Cross-origin: only the pinned CDN files listed above are handled
  // (cache-first, refreshed in the background). Firebase/Firestore/Auth
  // API calls, YouTube, Google Calendar and the email Worker are NOT
  // touched and go straight to the network.
  if (url.origin !== self.location.origin) {
    if (!isCacheableCdn(url)) return;
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req).then((res) => {
          if (res && (res.ok || res.type === "opaque")) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        });
        if (cached) {
          event.waitUntil(network.catch(() => {}));
          return cached;
        }
        return network;
      })
    );
    return;
  }

  // Same-origin app files: cache-first, with a safe offline fallback.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;

      return fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() =>
          // Offline and not cached under this exact URL: retry ignoring a
          // query string (e.g. "index.html?source=pwa"), then fall back to
          // the app shell for page loads. Never resolve to `undefined`.
          caches.match(req, { ignoreSearch: true }).then((hit) => {
            if (hit) return hit;
            if (req.mode === "navigate") return caches.match("./index.html");
            return Response.error();
          })
        );
    })
  );
});

// ----------------- ALARM NOTIFICATIONS: CLICK / ACTION HANDLING ---------
// Notifications raised via registration.showNotification() (see
// fireOsNotification() in js/notifications.js) are delivered by the
// browser's own OS-level notification system, which is what lets them
// still appear when this app's tab is minimized or another app is
// fullscreened over the browser — the OS, not this page, owns rendering
// them. Tapping either the notification body or its "Stop Alarm" action
// button needs to reach back into the actual running page to silence the
// in-page alarm loop/modal, which is what this does: find an already-open
// client (tab) for this app and postMessage it; if none is open, open one
// (there's no live page yet to message in that case — the fresh load just
// boots normally, which is the best a static, backend-less site can do).
// BUG FIX (feature request): when 2+ reminders are due close together,
// each gets its own tray notification — but this used to just say
// {type: "STOP_ALARM"} with no indication of WHICH reminder was tapped.
// js/notifications.js's stopAlarmLoop() then had no way to tell "stop the
// one that's still queued/waiting" from "stop whatever's on screen right
// now," so tapping Stop on a reminder that hadn't started its in-page turn
// yet did nothing to actually cancel it — it rang anyway once its turn
// came up. Passing event.notification.title through lets stopAlarmLoop()
// find and cancel THAT specific reminder wherever it's currently sitting.
self.addEventListener("notificationclick", (event) => {
  const isStop = event.action === "stop-alarm";
  const notifTitle = event.notification.title;
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.postMessage({ type: isStop ? "STOP_ALARM" : "FOCUS_ALARM", title: notifTitle });
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});
