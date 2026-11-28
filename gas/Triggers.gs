/**
 * ATi-DCC & Standard System — งานอัตโนมัติ (ตั้งโดย setup)
 *   dailyReminders      ทุกวัน 07:00 — อีเมลเตือนรอบทบทวน, สรุปงานให้ DCC
 *   nightlyMaintenance  ทุกคืน 01:00 — สำรองฐานข้อมูล, ลบสำรองเก่า (session อยู่ใน CacheService หมดอายุเอง)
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
  } finally {
    lock.releaseLock();
  }
}

/** สำรองไฟล์ฐานข้อมูลทั้งหมดไปโฟลเดอร์ Backups และลบชุดที่เก่ากว่า KEEP_BACKUP_DAYS วัน */
function backupNow() {
  var p = PropertiesService.getScriptProperties().getProperties();
  var folder = DriveApp.getFolderById(p.BACKUP_FOLDER_ID);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd HHmm');
  DriveApp.getFileById(p.DCC_SPREADSHEET_ID).makeCopy('Backup ' + stamp + ' — ATi DCC DB', folder);
  var cutoff = new Date(Date.now() - KEEP_BACKUP_DAYS * 864e5);
  var it = folder.getFiles(), removed = 0;
  while (it.hasNext()) {
    var f = it.next();
    if (f.getDateCreated() < cutoff && /^Backup /.test(f.getName())) { f.setTrashed(true); removed++; }
  }
  Logger.log('สำรองแล้ว ' + stamp + ' · ลบชุดเก่า ' + removed + ' ไฟล์');
}
