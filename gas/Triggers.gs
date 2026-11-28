/**
 * ATi-DCC & Standard System — งานอัตโนมัติ (ตั้งโดย setup)
 *   dailyReminders      ทุกวัน 07:00 — อีเมลเตือนรอบทบทวน, สรุปงานให้ DCC
 *   nightlyMaintenance  ทุกคืน 01:00 — สำรองฐานข้อมูล, ลบสำรองเก่า, ล้าง session หมดอายุ
 */

var KEEP_BACKUP_DAYS = 30;

function dailyReminders() {
  var res = DCC.runReminders(SheetDb.open());
  Logger.log(JSON.stringify(res));
  return res;
}

function nightlyMaintenance() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) { Logger.log('ข้ามคืนนี้: ระบบไม่ว่าง'); return; }
  try {
    backupNow();
    cleanupSessions_();
  } finally {
    lock.releaseLock();
  }
}

/** สำรองไฟล์ฐานข้อมูลทั้งหมดไปโฟลเดอร์ Backups และลบชุดที่เก่ากว่า KEEP_BACKUP_DAYS วัน */
function backupNow() {
  var p = PropertiesService.getScriptProperties().getProperties();
  var folder = DriveApp.getFolderById(p.BACKUP_FOLDER_ID);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd HHmm');
  [['Core', p.DB_CORE_ID], ['Logs', p.DB_LOG_ID]].forEach(function (x) {
    if (x[1]) DriveApp.getFileById(x[1]).makeCopy('Backup ' + stamp + ' — ' + x[0], folder);
  });
  var cutoff = new Date(Date.now() - KEEP_BACKUP_DAYS * 864e5);
  var it = folder.getFiles(), removed = 0;
  while (it.hasNext()) {
    var f = it.next();
    if (f.getDateCreated() < cutoff && /^Backup /.test(f.getName())) { f.setTrashed(true); removed++; }
  }
  Logger.log('สำรองแล้ว ' + stamp + ' · ลบชุดเก่า ' + removed + ' ไฟล์');
}

function cleanupSessions_() {
  var p = PropertiesService.getScriptProperties().getProperties();
  var sh = SpreadsheetApp.openById(p.DB_CORE_ID).getSheetByName('Sessions');
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return;
  var head = values[0], col = head.indexOf('expires'), now = new Date();
  var keep = values.slice(1).filter(function (r) { return r[0] && new Date(r[col]) > now; });
  sh.getRange(2, 1, values.length - 1, head.length).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, head.length).setValues(keep.map(function (r) { return r.map(SheetDb.cell); }));
  Logger.log('ล้าง session หมดอายุ ' + (values.length - 1 - keep.length) + ' รายการ');
}
