import { downloadBlob, getTodayKey } from './utils.js';
import { getExamDateRecords, mergeExamDateRecords, getDB, saveDB, getPlannerDB, savePlannerDB, getNotifSettings, saveNotifSettings, getAllMockTests, openMockDB, MOCK_STORE, getSleepLog, writeSleepLog, getSleepPending, setSleepPending, getSyllabusProgress, saveSyllabusProgress, markBackupDone, getYtHistory, saveYtHistory, getExamYear, setStoredExamYear } from './storage.js';
import { renderYtHistory } from './youtube.js';
// Forward references — land in later steps (ui.js Step 7; planner.js,
// history.js, sleep.js, notifications.js Step 4; syllabus.js/mocktest.js
// Step 5; charts.js Step 6). Only called inside function bodies, safe once
// the full module graph is wired in main.js.
import { showToast, renderExamYearUI, tickCountdowns } from './ui.js';
import { renderPlannerCalendar, renderSidebarTools } from './planner.js';
import { updateLiveSummary } from './timer.js';
import { loadHistoryData } from './history.js';
import { renderGarden, renderHeatmap, renderTrendChart } from './charts.js';
import { renderSleepLog } from './sleep.js';
import { renderSyllabusTracker } from './syllabus.js';
import { renderMockTestList } from './mocktest.js';
import { renderNotifSettingsUI } from './notifications.js';
import { initToday } from './storage.js';

// NOTIF_DEFAULTS is duplicated here (matches the pattern already used in
// notifications.js) so importDataJSON can merge a partial/old backup's
// notifSettings the same way getNotifSettings() does on read.
// BUG FIX: this copy had drifted out of sync with the canonical list in
// storage.js's NOTIF_DEFAULTS — it was missing backupReminder,
// waterBreakReminder/waterBreakFrequencyMin, and smRadioReminders entirely
// (so importing an old/partial backup file that also lacked those keys left
// them `undefined` in what got saved — only bailed out by storage.js's OWN
// separate default-merge on the next read), and it had breakOverrun/
// examMilestones/idleNudge hardcoded to `true` here vs. `false` in the
// canonical list. Now a straight copy of storage.js's NOTIF_DEFAULTS so an
// imported backup's missing settings resolve to the exact same defaults a
// brand-new install gets.
const NOTIF_DEFAULTS = { enabled: false, breakOverrun: false, breakThresholdMin: 45, plannerReminder: true, plannerReminderStartTime: "20:00", examMilestones: true, idleNudge: false, idleThresholdMin: 30, revisionReminder: true, revisionReminderTime: "21:00", sleepReminder: false, sleepReminderStartTime: "22:30", parentLogReminder: true, parentLogReminderTime: "22:30", backupReminder: true, waterBreakReminder: true, waterBreakFrequencyMin: 30, smRadioReminders: false };

export async function exportDataJSON() {
    let mockTests = await getAllMockTests();
    let payload = {
        exportedAt: new Date().toISOString(),
        studyDB: getDB(),
        plannerDB: getPlannerDB(),
        notifSettings: getNotifSettings(),
        mockTests,
        sleepLog: getSleepLog(),
        sleepPending: getSleepPending(),
        syllabusProgress: getSyllabusProgress(),
        ytHistory: getYtHistory(),
        examYear: getExamYear(),
        ...getExamDateRecords()
    };
    downloadBlob(JSON.stringify(payload, null, 2), `jee-tracker-backup-${getTodayKey()}.json`, "application/json");
    markBackupDone();
}

export function importDataJSON(file) {
    if (!file) return;
    let reader = new FileReader();
    reader.onload = async (e) => {
        let payload;
        try { payload = JSON.parse(e.target.result); } catch (err) { alert("Couldn't read that file."); return; }
        if (!payload || (!payload.studyDB && !payload.plannerDB && !payload.mockTests && !payload.sleepLog && !payload.syllabusProgress)) { alert("Invalid backup file."); return; }

        let dayCount = payload.studyDB ? Object.keys(payload.studyDB).length : 0;
        let taskDayCount = payload.plannerDB ? Object.keys(payload.plannerDB).length : 0;
        let mockCount = payload.mockTests ? payload.mockTests.length : 0;

        if (!confirm(`Import this backup?\n\n${dayCount} day(s) of study data, ${taskDayCount} day(s) of planner tasks, and ${mockCount} mock test entr${mockCount === 1 ? 'y' : 'ies'}. Continue?`)) return;

        if (payload.studyDB) { let db = getDB(); Object.assign(db, payload.studyDB); saveDB(db); }
        if (payload.plannerDB) { let pdb = getPlannerDB(); Object.assign(pdb, payload.plannerDB); savePlannerDB(pdb); }
        if (payload.notifSettings) { saveNotifSettings({ ...NOTIF_DEFAULTS, ...payload.notifSettings }); renderNotifSettingsUI(); }
        if (payload.mockTests && Array.isArray(payload.mockTests) && payload.mockTests.length) {
            let mdb = await openMockDB();
            let tx = mdb.transaction(MOCK_STORE, "readwrite");
            let store = tx.objectStore(MOCK_STORE);
            payload.mockTests.forEach(entry => store.put(entry));
            await new Promise((resolve) => { tx.oncomplete = resolve; tx.onerror = resolve; });
            renderMockTestList();
        }
        // FIXED: original wrote localStorage.setItem(SLEEP_LOG_KEY, ...) directly
        // here, bypassing storage.js. Routed through writeSleepLog() instead —
        // same end result, keeps storage.js the only file touching localStorage.
        if (payload.sleepLog && typeof payload.sleepLog === "object") { let slog = getSleepLog(); Object.assign(slog, payload.sleepLog); writeSleepLog(slog); renderSleepLog(); }
        if (payload.sleepPending) { setSleepPending(payload.sleepPending); renderSleepLog(); }
        if (payload.syllabusProgress && typeof payload.syllabusProgress === "object") { let sprog = getSyllabusProgress(); Object.assign(sprog, payload.syllabusProgress); saveSyllabusProgress(sprog); renderSyllabusTracker(); }
        if (payload.ytHistory && Array.isArray(payload.ytHistory)) { saveYtHistory(payload.ytHistory); renderYtHistory(); }
        if (payload.mains1Date || payload.mains2Date || payload.advDate) { mergeExamDateRecords(payload); renderExamYearUI(); tickCountdowns(); }
        if (payload.examYear) { setStoredExamYear(payload.examYear); renderExamYearUI(); tickCountdowns(); }

        initToday(); renderSidebarTools(); renderPlannerCalendar(); updateLiveSummary(); loadHistoryData(); renderGarden(); renderHeatmap(); renderTrendChart();
        showToast(`Backup Imported — ${dayCount} Day(s), ${mockCount} Mock Test(s) Restored.`);
    };
    reader.readAsText(file);
}
