/** ATi-DCC & Standard System — จุดเริ่มเซิร์ฟเวอร์บน Cloud Run */
'use strict';
const { createGoogle } = require('./google');
const { createMailer } = require('./mailer');
const { Store } = require('./store');
const { createApp } = require('./app');

const env = process.env;
const required = ['CORE_SHEET_ID', 'LOG_SHEET_ID', 'FILES_FOLDER_ID'];
const missing = required.filter((k) => !env[k]);

const cfg = {
  coreSheetId: env.CORE_SHEET_ID,
  logSheetId: env.LOG_SHEET_ID,
  filesFolderId: env.FILES_FOLDER_ID,
  obsoleteFolderId: env.OBSOLETE_FOLDER_ID || '',
  backupFolderId: env.BACKUP_FOLDER_ID || '',
  appUrl: env.APP_URL || '',
  tz: env.APP_TZ || 'Asia/Bangkok',
  remindDays: Number(env.REMIND_DAYS || 30),
  sessionHours: Number(env.SESSION_HOURS || 12),
  reloadMinutes: Number(env.RELOAD_MINUTES || 5),
  maxFileMb: Number(env.MAX_FILE_MB || 15),
  keepBackupDays: Number(env.KEEP_BACKUP_DAYS || 30),
  adminPin: env.ADMIN_PIN || ''
};

let ready;
if (missing.length) {
  const msg = 'ยังไม่ได้ตั้งค่า Environment variables: ' + missing.join(', ') + ' (ดู docs/DEPLOY.md)';
  console.error('[ati-dcc] ' + msg);
  ready = Promise.resolve({ handle: async () => ({ ok: false, error: msg }), whoami: () => null });
} else {
  const store = new Store(createGoogle(), cfg, createMailer(env));
  let init = null;
  const ensure = () => {
    if (!init) {
      init = store.ensureSchema().then(() => store).catch((e) => {
        init = null; // คำขอถัดไปจะลองเชื่อมใหม่
        console.error('[ati-dcc] เชื่อม Google Sheets ไม่สำเร็จ — ตรวจว่าแชร์ Shared Drive ให้ service account แล้ว และ ID ถูกต้อง', e.message);
        throw e;
      });
    }
    return init;
  };
  ensure().catch(() => {});
  const fail = (e) => ({ ok: false, error: 'เชื่อม Google Sheets ไม่สำเร็จ: ' + e.message });
  ready = Promise.resolve({
    handle: (req) => ensure().then((s) => s.handle(req), fail),
    whoami: (token) => (store.loadedAt ? store.whoami(token) : null),
    importMasterList: (who) => ensure().then((s) => s.importMasterList(who)),
    runDaily: () => ensure().then((s) => s.runDaily()),
    runNightly: () => ensure().then((s) => s.runNightly())
  });
}

const port = Number(env.PORT || 8080);
createApp(ready, { taskKey: env.TASK_KEY || '' }).listen(port, () => console.log('[ati-dcc] listening on ' + port));
