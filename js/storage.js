import { getTodayKey, generateId } from './utils.js';

// ----------------- KEYS / CONSTANTS -----------------
const SYLLABUS_KEY = "jee_syllabus_progress";
// Notification defaults — new users start with the safety-critical/
// hard-to-recover-from ones ON (backup, exam milestones), the core
// study-workflow ones ON (planner, revision, sleep, parent-log), and the
// higher-frequency/more-personal ones OFF (break overrun, Everyday 360R,
// water break) so a fresh install isn't immediately noisy. Anyone can
// still flip any of these on/off per-user in Settings → Notifications.
// Default ON: Planner, Revision, Send-to-parent, Local backup, Water break,
// and Exam Milestone (exam dates are too easy to accidentally miss to leave
// off by default). Default OFF: break-overrun, sleep, Everyday 360R, idle
// nudge — the user opts in themselves if wanted.
const NOTIF_DEFAULTS = { enabled: false, breakOverrun: false, breakThresholdMin: 45, plannerReminder: true, plannerReminderStartTime: "20:00", examMilestones: true, idleNudge: false, idleThresholdMin: 30, revisionReminder: true, revisionReminderTime: "21:00", sleepReminder: false, sleepReminderStartTime: "22:30", parentLogReminder: true, parentLogReminderTime: "22:30", backupReminder: true, waterBreakReminder: true, waterBreakFrequencyMin: 30, smRadioReminders: false };
const YT_HISTORY_KEY = "jee_yt_history";
const YT_HISTORY_MAX = 20;
export const MOCK_DB_NAME = "jee_mocktest_db";
export const MOCK_STORE = "tests";
export const EXAM_YEAR_KEY = "jee_exam_year";
export const BASE_EXAM_YEAR = 2027;
export const BASE_EXAM_DATES = { mains1: "2027-01-19T00:00:00+05:30", mains2: "2027-04-01T00:00:00+05:30", adv: "2027-05-22T00:00:00+05:30" };

// ----------------- STUDY DAY DB -----------------
export function blankDay() {
    // questionsSolved: approximate no. of questions solved that day (set via
    // the post-sleep-log popup, or the "Log Today's Questions" button — see
    // questions.js). questionsAsked: whether the popup has already been
    // shown/answered (or explicitly skipped) for this day, so the same day
    // is never nagged twice — 0 is a valid answer, so a separate boolean is
    // needed rather than checking questionsSolved > 0.
    return { subjects: { "Physics": 0, "Organic Chemistry": 0, "Inorganic Chemistry": 0, "Physical Chemistry": 0, "Mathematics": 0, "Revision": 0, "School Preparation": 0, "Mock Test / Analysis": 0 }, breaks: [], studySessions: [], todos: [], slots: [], totalStudy: 0, totalBreak: 0, questionsSolved: 0, questionsAsked: false };
}

// One-time rename map for subject keys that changed after data already
// existed in users' localStorage. Subject names double as the storage key
// (day.subjects[name] and studySessions[].subject), so a plain find/replace
// of "School Prep" -> "School Preparation" in the UI alone would silently
// orphan every already-logged minute under the old key. getDB() runs this
// on every read; once a browser's data is migrated the old key is gone so
// it's a no-op (and skips the save) from then on.
const SUBJECT_RENAME_MAP = { "School Prep": "School Preparation" };
function migrateSubjectNames(db) {
    let changed = false;
    for (let dayKey in db) {
        let day = db[dayKey];
        if (day && day.subjects) {
            for (let oldName in SUBJECT_RENAME_MAP) {
                if (Object.prototype.hasOwnProperty.call(day.subjects, oldName)) {
                    let newName = SUBJECT_RENAME_MAP[oldName];
                    day.subjects[newName] = (day.subjects[newName] || 0) + day.subjects[oldName];
                    delete day.subjects[oldName];
                    changed = true;
                }
            }
        }
        if (day && day.studySessions) {
            day.studySessions.forEach(s => {
                if (SUBJECT_RENAME_MAP[s.subject]) { s.subject = SUBJECT_RENAME_MAP[s.subject]; changed = true; }
            });
        }
    }
    return changed;
}

export function ensureDayShape(day) {
    if (!day.studySessions) day.studySessions = [];
    if (!day.breaks) day.breaks = [];
    // Backfill ids on entries saved before this fix — sorting/deleting now
    // relies on id, not array position.
    day.studySessions.forEach(s => { if (!s.id) s.id = generateId(); });
    day.breaks.forEach(b => { if (!b.id) b.id = generateId(); });
    // Backfill the questions-solved fields for any day saved before this
    // feature existed, so old data reads as "0, not yet asked" instead of
    // undefined.
    if (typeof day.questionsSolved !== "number" || isNaN(day.questionsSolved)) day.questionsSolved = 0;
    if (typeof day.questionsAsked !== "boolean") day.questionsAsked = false;
    return day;
}

export function getDB() {
    let raw = localStorage.getItem("jee_ypt_v3_data");
    let db = raw ? JSON.parse(raw) : {};
    if (migrateSubjectNames(db)) saveDB(db);
    return db;
}

export function saveDB(data) { localStorage.setItem("jee_ypt_v3_data", JSON.stringify(data)); }

export function initDay(dayKey) {
    let db = getDB();
    if (!db[dayKey]) { db[dayKey] = blankDay(); saveDB(db); }
    return db[dayKey];
}

export function initToday() { return initDay(getTodayKey()); }

// ----------------- ACTIVE (in-progress) SESSION -----------------
// Raw key read/write only — timer.js owns the state-machine logic
// (persistActiveSession / clearActiveSession / tryRestoreActiveSession)
// and calls these three so it never touches localStorage directly.
export function saveActiveSessionRaw(snapshot) { localStorage.setItem("jee_active_session", JSON.stringify(snapshot)); }
export function readActiveSessionRaw() { return localStorage.getItem("jee_active_session"); }
export function clearActiveSessionRaw() { localStorage.removeItem("jee_active_session"); }

// ----------------- PLANNER (todo + calendar) -----------------
// BUG FIX (deep sync/race fix): tasks never carried a stable id or a
// per-task updatedAt, so cloud sync could only ever save/restore the WHOLE
// plannerDB object as one atomic blob (`savePlannerDB(data.plannerDB ||
// {})` in firebase-sync.js) — there was no way to tell "the same task,
// possibly edited on two devices" apart from "two different tasks". That's
// exactly what turned an ordinary wake-from-background into data loss: the
// device backgrounds overnight, wakes up, immediately runs
// checkDayRollover()'s todo-carryover against today's still-local task
// list, and moments later a cloud snapshot — captured before that
// carryover, from an explicit "Load from Cloud", the very first auto-load,
// or the real-time "new data from another device" listener — gets applied
// on top and wipes it out wholesale. Reported as "the todo transfer runs,
// then it asks about syncing from another device, and the transfer just
// disappears." See mergePlannerDB() in firebase-sync.js for the actual
// merge logic this identity now enables, and checkDayRollover() in ui.js
// for the other half of the fix (catching up with the cloud BEFORE
// carryover runs, not after).
//
// ensurePlannerTaskShape() backfills `id`/`createdAt`/`updatedAt` on every
// task the moment it's first read — same pattern already used by
// ensureDayShape() above for studySessions/breaks ids — so tasks created
// before this change get upgraded automatically, with no separate
// migration step, and the generated ids are written straight back to
// localStorage so they stay stable across repeated getPlannerDB() calls
// (this runs on every render/toggle) instead of being regenerated, which
// would break identity-matching on the very next sync.
function ensurePlannerTaskShape(db) {
    let changed = false;
    for (let dayKey in db) {
        (db[dayKey] || []).forEach(t => {
            if (!t.id) { t.id = generateId(); changed = true; }
            if (!t.updatedAt) { t.updatedAt = t.createdAt || Date.now(); changed = true; }
            if (!t.createdAt) { t.createdAt = t.updatedAt; changed = true; }
        });
    }
    return changed;
}

export function getPlannerDB() {
    let raw = localStorage.getItem("jee_planner_tasks");
    let db = raw ? JSON.parse(raw) : {};
    if (ensurePlannerTaskShape(db)) savePlannerDB(db);
    return db;
}
export function savePlannerDB(data) { localStorage.setItem("jee_planner_tasks", JSON.stringify(data)); }

// ----------------- SLEEP LOG -----------------
const SLEEP_LOG_KEY = "jee_sleep_log";
export function getSleepLog() {
    try { return JSON.parse(localStorage.getItem(SLEEP_LOG_KEY) || "{}"); } catch (e) { return {}; }
}
// Raw setter for the whole log object. Named writeSleepLog (not saveSleepLog)
// because sleep.js's saveSleepLog() is the UI-facing "save today's entry"
// handler — that name was already taken by the blueprint's Step 4 file.
// The original inline importDataJSON() wrote localStorage.setItem(SLEEP_LOG_KEY, ...)
// directly; routed through here instead so storage.js stays the only file
// touching localStorage.
export function writeSleepLog(log) { localStorage.setItem(SLEEP_LOG_KEY, JSON.stringify(log)); }

export function getSleepPending() {
    try { return JSON.parse(localStorage.getItem("jee_sleep_pending") || "null"); } catch (e) { return null; }
}

// BUG FIX (root cause of "sleep data logged on one device doesn't come
// through when I finish it on the other"): the pending-bedtime flag used
// to be synced by blindly overwriting it in both directions (whichever
// device pushed/pulled last won, no matter how stale), unlike every other
// synced field which properly merges. Every local mutation of this flag —
// setting a fresh bedtime OR clearing it once a wake time completes it —
// is now stamped with "now", so firebase-sync.js's merge can tell which
// device's most recent real action (set OR clear) should win, instead of
// one side's stale pending silently resurrecting after the other device
// already resolved it. UI code (sleep.js) always calls setSleepPending()
// below; setSleepPendingRaw() is for sync code only, which needs to apply
// an already-decided merge result without stamping a brand-new "now" over
// the real decision time that was actually used to pick a winner.
export function setSleepPending(pending) {
    setSleepPendingRaw(pending, Date.now());
}
export function setSleepPendingRaw(pending, updatedAt) {
    localStorage.setItem("jee_sleep_pending", JSON.stringify(pending));
    localStorage.setItem("jee_sleep_pending_updated_at", String(updatedAt || Date.now()));
}
export function getSleepPendingUpdatedAt() {
    let v = parseInt(localStorage.getItem("jee_sleep_pending_updated_at") || "0", 10);
    return isNaN(v) ? 0 : v;
}

// ----------------- SYNC DELETION TOMBSTONES -----------------
// Every merge function in firebase-sync.js is add-only/union-based by
// design (a task/entry that exists on only one side always survives a
// merge) — which is exactly what makes a real DELETE on one device
// invisible to that logic: the deleted row simply still exists on the
// other side (or in an older cloud snapshot that hasn't caught up yet), so
// the very next merge adds it right back in — looking like data
// "duplicating" or a delete that "didn't stick." A tombstone records that
// an id was deliberately removed on THIS device, and when — every merge
// function checks these before deciding whether a matching id surviving on
// the other side should really be kept. Kept as one small JSON blob (not
// one localStorage key per deleted id) since the whole thing needs to be
// read/merged/written together on every sync anyway; old entries are
// pruned by firebase-sync.js after merging so this never grows forever.
const TOMBSTONES_KEY = "jee_tombstones";
// One sub-object per synced category that supports a user-initiated
// delete. "study" covers both studySessions and breaks — their ids are
// already globally unique (see generateId() in utils.js), so one shared
// bucket is enough; no need to separate them.
function blankTombstones() { return { planner: {}, sleep: {}, mocktest: {}, mistake: {}, study: {} }; }
export function getTombstones() {
    try { return { ...blankTombstones(), ...JSON.parse(localStorage.getItem(TOMBSTONES_KEY) || "{}") }; }
    catch (e) { return blankTombstones(); }
}
export function saveTombstones(t) { localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(t)); }
// Called from every delete action across the app (planner.js, sleep.js,
// history.js, mocktest.js, mistakes.js) right when something is actually
// removed — id is whatever that category already uses to identify a row
// (a task's id, a sleep log's date-key, a study/break entry's id, etc.).
export function recordTombstone(category, id) { recordTombstones(category, [id]); }
export function recordTombstones(category, ids) {
    if (!ids || !ids.length) return;
    let t = getTombstones();
    if (!t[category]) t[category] = {};
    let now = Date.now();
    ids.forEach(id => { t[category][String(id)] = now; });
    saveTombstones(t);
}

// ----------------- SYLLABUS -----------------
export function getSyllabusProgress() { try { return JSON.parse(localStorage.getItem(SYLLABUS_KEY) || "{}"); } catch (e) { return {}; } }
export function saveSyllabusProgress(p) { localStorage.setItem(SYLLABUS_KEY, JSON.stringify(p)); }

// ----------------- NOTIFICATIONS -----------------
export function getNotifSettings() { let raw = localStorage.getItem("jee_notif_settings"); return raw ? { ...NOTIF_DEFAULTS, ...JSON.parse(raw) } : { ...NOTIF_DEFAULTS }; }
export function saveNotifSettings(s) { localStorage.setItem("jee_notif_settings", JSON.stringify(s)); }

// ----------------- YOUTUBE HISTORY -----------------
// Pure read/write only — storage.js stays the only file touching
// localStorage directly. The render/re-fetch behavior around these
// (addToYtHistory, deleteYtHistoryEntry) now lives in youtube.js itself,
// since that's the only module that ever calls them; this also removes the
// storage.js -> youtube.js -> storage.js circular import that used to exist.
export function getYtHistory() { try { return JSON.parse(localStorage.getItem(YT_HISTORY_KEY) || "[]"); } catch (e) { return []; } }
export function saveYtHistory(hist) { localStorage.setItem(YT_HISTORY_KEY, JSON.stringify(hist)); }
export const YT_HISTORY_MAX_ENTRIES = YT_HISTORY_MAX;

// ----------------- MOCK TESTS (IndexedDB) -----------------
// Bumped from 1 -> 2. Some browsers ended up with this database already
// created at version 1 but missing the "tests" object store (a stale/partial
// DB from an earlier session). IndexedDB only runs onupgradeneeded — which
// is where the store gets created — when the requested version is HIGHER
// than what's already stored. Reopening at the same version 1 forever never
// re-ran that check, so the store was permanently missing and every
// transaction() call (including the one inside syncNow()) threw
// "One of the specified object stores was not found." Requesting version 2
// forces onupgradeneeded to run once more; the existing
// `if (!contains(MOCK_STORE))` guard then creates the missing store without
// touching any data that *was* already there.
// Bumped 2 -> 3 to add the "mistakes" store (per-chapter mistake counter,
// notes, and attachments) alongside the existing mock-test store. Same
// database as mock tests — one IndexedDB connection covers both, and
// onupgradeneeded's per-store `if (!contains(...))` guards mean this never
// touches data already in the "tests" store.
// Bumped 3 -> 4: any browser that had already opened this DB at version 3
// BEFORE the "mistakes" store-creation line above existed (i.e. it visited
// between the version bump shipping and the store-creation code shipping —
// the exact same class of incident the 1 -> 2 bump above was written to
// fix) is permanently stuck on a version-3 database missing the "mistakes"
// store. indexedDB.open() only fires onupgradeneeded when the requested
// version is HIGHER than what's already recorded for that origin, so
// reopening at version 3 forever would never re-run the creation guard for
// those browsers — every saveMistakeEntry()/getAllMistakeChapters() call
// then throws "NotFoundError: One of the specified object stores was not
// found" the moment it opens a transaction, which was silently swallowed
// (no .catch on the promise chain) and looked like "adding a mistake
// doesn't save anything." Requesting version 4 forces onupgradeneeded to
// run once more for every browser, and the existing per-store `if
// (!contains(...))` guards mean this is a no-op for anyone who already has
// the store — no data in "tests" or "mistakes" is touched.
export const MISTAKE_STORE = "mistakes";
const MOCK_DB_VERSION = 4;
export function openMockDB() {
    return new Promise((resolve, reject) => {
        let req = indexedDB.open(MOCK_DB_NAME, MOCK_DB_VERSION);
        req.onupgradeneeded = (e) => {
            let db = e.target.result;
            if (!db.objectStoreNames.contains(MOCK_STORE)) db.createObjectStore(MOCK_STORE, { keyPath: "id" });
            if (!db.objectStoreNames.contains(MISTAKE_STORE)) db.createObjectStore(MISTAKE_STORE, { keyPath: "key" });
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = (e) => reject(e.target.error);
    });
}

export function getAllMockTests() {
    return openMockDB().then(db => new Promise((resolve, reject) => {
        let tx = db.transaction(MOCK_STORE, "readonly");
        let req = tx.objectStore(MOCK_STORE).getAll();
        req.onsuccess = () => resolve(req.result.sort((a,b) => b.id - a.id));
        req.onerror = () => reject(req.error);
    }));
}

// ----------------- MISTAKES (per syllabus chapter, IndexedDB) -----------------
// One record per "Subject|Chapter" key — the same key format syllabus.js
// uses for its progress object, so the chapter list can be shared.
export function getMistakeEntry(key) {
    return openMockDB().then(db => new Promise((resolve, reject) => {
        let tx = db.transaction(MISTAKE_STORE, "readonly");
        let req = tx.objectStore(MISTAKE_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
    }));
}

export function saveMistakeEntry(entry) {
    return openMockDB().then(db => new Promise((resolve, reject) => {
        let tx = db.transaction(MISTAKE_STORE, "readwrite");
        tx.objectStore(MISTAKE_STORE).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    }));
}

export function getAllMistakeChapters() {
    return openMockDB().then(db => new Promise((resolve, reject) => {
        let tx = db.transaction(MISTAKE_STORE, "readonly");
        let req = tx.objectStore(MISTAKE_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
    }));
}

// ----------------- EXAM YEAR -----------------
export const EXAM_YEAR_COUNT = 5;
// The year list moves on by itself: once May ends (IST), that year's exams are
// over and the list starts from the next year.
export function getFirstExamYear() {
    let ist = new Date(Date.now() + 5.5 * 3600000);
    let year = ist.getUTCFullYear() + (ist.getUTCMonth() >= 5 ? 1 : 0);
    return Math.max(BASE_EXAM_YEAR, year);
}
export function getExamYear() {
    let y = parseInt(localStorage.getItem(EXAM_YEAR_KEY), 10);
    let first = getFirstExamYear();
    return (y && y >= first && y < first + EXAM_YEAR_COUNT) ? y : first;
}
// Raw setter — original's setExamYear() (ui.js) wrote localStorage directly;
// routed through here so storage.js stays the only file touching localStorage.
export function setStoredExamYear(year) { localStorage.setItem(EXAM_YEAR_KEY, String(year)); }

// ----------------- MY EXAM DATES -----------------
// One saved date per session. No per-year date lists: each calendar is built
// from the estimated session date, shifted to the selected exam year.
export const EXAM_SESSIONS = {
    mains1: { name: "JEE Main January Attempt", short: "JEE Main", months: [1], field: "mains1Date", key: "jee_mains1_date" },
    mains2: { name: "JEE Main April Attempt", short: "JEE Main", months: [4], field: "mains2Date", key: "jee_mains2_date" },
    adv: { name: "JEE Advanced", short: "JEE Advanced", months: [5], field: "advDate", key: "jee_adv_date" }
};
// Stored as "YYYY-MM-DD|savedAt" so sync can keep whichever choice is newest.
const savedAt = (r) => Number((r || "").split("|")[1]) || 0;
export function getExamDateRecords() {
    return Object.fromEntries(Object.values(EXAM_SESSIONS).map(s => [s.field, localStorage.getItem(s.key) || ""]));
}
export function mergeExamDateRecords(remote) {
    Object.values(EXAM_SESSIONS).forEach(s => {
        let incoming = remote && remote[s.field];
        if (savedAt(incoming) > savedAt(localStorage.getItem(s.key))) localStorage.setItem(s.key, incoming);
    });
}
export function setExamDate(session, date) { localStorage.setItem(EXAM_SESSIONS[session].key, `${date}|${Date.now()}`); }
export function getMyExamDate(session) {
    let s = EXAM_SESSIONS[session];
    let date = (localStorage.getItem(s.key) || "").split("|")[0];
    let [year, month] = date.split("-").map(Number);
    return year === getExamYear() && s.months.includes(month) ? date : "";
}
// The countdown ends as the day before the exam begins, so neither that day nor exam day is counted.
export function getMyExamTarget(session) {
    let date = getMyExamDate(session);
    return date ? new Date(Date.parse(`${date}T00:00:00+05:30`) - 86400000) : null;
}
// A session's calendar opens one month before its default exam date, and locks
// once the session's last month is over.
export function getExamDateWindow(session) {
    let year = getExamYear();
    let estimate = new Date(BASE_EXAM_DATES[session]);
    estimate.setFullYear(estimate.getFullYear() + year - BASE_EXAM_YEAR);
    let opens = new Date(estimate.getTime() - 30 * 86400000);
    let last = EXAM_SESSIONS[session].months.at(-1);
    let closes = new Date(`${year}-${String(last + 1).padStart(2, "0")}-01T00:00:00+05:30`);
    return { opens, closes };
}

// ----------------- BACKUP -----------------
export function markBackupDone() { localStorage.setItem("jee_last_backup", Date.now().toString()); }
export function getLastBackupAt() {
    let v = parseInt(localStorage.getItem("jee_last_backup") || "0", 10);
    return isNaN(v) ? 0 : v;
}

// Generic raw key read/write for the handful of one-off "last notified at"
// / "already notified today" flag keys notifications.js uses (per-day
// planner/sleep/revision/parent-log reminder cooldowns). The original wrote
// these with localStorage.getItem/setItem directly; routed through here so
// storage.js stays the only file touching localStorage.
export function getRawFlag(key) { return localStorage.getItem(key); }
export function setRawFlag(key, value) { localStorage.setItem(key, value); }
export function clearRawFlag(key) { localStorage.removeItem(key); }

// ----------------- PER-TAB IDENTITY (cross-tab session lock) -----------------
// BUG FIX: timer.js needs to tell "this same tab, just reloaded" apart from
// "a genuinely different tab/window" so it can warn when a second tab tries
// to run a study/break session while another tab already has one live (the
// reported symptom: Total Breaks in the live summary climbing much faster
// than the on-screen break timer, because two tabs were each independently
// committing their own elapsed time for the same real-world break into the
// same day record). A plain random ID generated in memory would be reborn
// on every page load/refresh, so the SAME tab would look like a brand-new
// one immediately after a reload — sessionStorage is the one browser
// storage that is both per-tab (unlike localStorage, which is shared by
// every tab on the same origin) AND survives a reload of that same tab
// (unlike an in-memory variable), which is exactly the distinction needed
// here.
let cachedTabId = null;
export function getTabId() {
    if (cachedTabId) return cachedTabId;
    try {
        let existing = sessionStorage.getItem("jee_tab_id");
        if (existing) { cachedTabId = existing; return cachedTabId; }
        cachedTabId = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
        sessionStorage.setItem("jee_tab_id", cachedTabId);
    } catch (e) {
        // Private-browsing modes that block sessionStorage: fall back to a
        // per-load ID. Worst case is this specific tab not being recognized
        // across its own reload — never a crash, and the lock itself still
        // degrades safely (see LOCK_STALE_MS in timer.js).
        cachedTabId = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    }
    return cachedTabId;
}

// ----------------- FULL RESET -----------------
// Core wipe logic shared by resetAllData() (below) and ui.js's
// deleteCookiesAndReload() — clears every bit of this app's on-device
// storage (localStorage: study logs/planner/sleep/syllabus/settings/flags,
// and the mock-test/mistakes IndexedDB database). Returns a promise so
// callers can sequence a reload after it actually finishes, rather than
// racing the IndexedDB deletion like the old inline version did.
export function wipeLocalData() {
    localStorage.clear();
    return new Promise((resolve) => {
        let req = indexedDB.deleteDatabase(MOCK_DB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve(); // best-effort — still resolve so the caller's reload isn't blocked
        req.onblocked = () => resolve(); // e.g. another tab has the DB open; don't hang forever
    });
}

export function resetAllData() {
    if (!confirm("This will permanently DELETE all study logs, planner tasks, sleep logs, and mock tests from this device. This action cannot be undone! Are you sure?")) return;
    wipeLocalData().then(() => location.reload());
}
