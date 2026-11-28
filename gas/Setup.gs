/**
 * ATi-DCC & Standard System — ติดตั้ง / ซ่อม / นำเข้าข้อมูล
 *
 * 1) setup()              รันครั้งแรก (และรันซ้ำได้เมื่ออัปเดตเวอร์ชัน — จะเพิ่มแท็บ/คอลัมน์ที่ขาด ไม่ลบข้อมูลเดิม)
 * 2) importMasterList()   นำเข้าทะเบียนเอกสารเดิมจากแท็บ Import_MasterList
 * 3) resetAdminPin()      ตั้ง PIN ใหม่ให้บัญชีผู้ดูแล กรณีลืม
 *
 * ถ้าต้องการเก็บไฟล์ใน Shared Drive ของ DCC: ก่อนรัน setup ให้ตั้ง Script Property
 *   ROOT_FOLDER_ID = รหัสโฟลเดอร์ใน Shared Drive (ส่วนท้ายของ URL โฟลเดอร์)
 */

var APP_NAME = 'ATi-DCC & Standard System';

/** ค่าเริ่มต้นตามนโยบาย ATi (พ.ย. 2569) — แก้ได้ภายหลังในหน้า ตั้งค่าระบบ > ประเภทเอกสาร
 *  [รหัส, ชื่อไทย, English, รอบทบทวน(เดือน; 0 = ไม่กำหนด), เก็บหลังยกเลิก(ปี), ผู้ตรวจสอบ, ผู้อนุมัติ] */
var SEED_DOC_TYPES = [
  ['QM', 'คู่มือคุณภาพ', 'Quality Manual', 60, 5, 'qmr', 'md'],
  ['PD', 'ระเบียบปฏิบัติงาน', 'Procedure', 60, 3, 'qmr', 'qmr'],
  ['WI', 'วิธีปฏิบัติงาน', 'Work Instruction', 60, 3, 'reviewer', 'manager'],
  ['EX', 'เอกสารภายนอก', 'External Document', 60, 3, 'admin', 'qmr'],
  ['FM', 'แบบฟอร์ม', 'Form', 0, 3, 'reviewer', 'manager'],
  ['SD', 'เอกสารสนับสนุน', 'Supporting Document', 0, 3, 'admin', 'qmr']
];
/** แผนกเริ่มต้น — เพิ่ม/แก้ให้ตรงกับรหัสแผนกจริงของ ATi ที่หน้า ตั้งค่าระบบ > แผนก */
var SEED_DEPTS = [
  ['MG', 'บริหาร / ระบบคุณภาพ', 'Management'],
  ['EN', 'วิศวกรรม', 'Engineering']
];
var IMPORT_SHEET = 'Import_MasterList';
var IMPORT_HEAD = ['docNo', 'title', 'type', 'dept', 'currentRev', 'effectiveDate', 'owner', 'reviewYears',
  'confidentiality', 'source', 'distributeTo', 'symbol', 'result'];

function setup() {
  var sp = PropertiesService.getScriptProperties();
  var p = sp.getProperties();
  var out = [];

  // ---- โฟลเดอร์
  var root = p.ROOT_FOLDER_ID ? DriveApp.getFolderById(p.ROOT_FOLDER_ID) : getOrCreateFolder_(DriveApp.getRootFolder(), APP_NAME);
  var files = getOrCreateFolder_(root, 'Files — ต้นฉบับเอกสาร');
  var obsolete = getOrCreateFolder_(root, 'Obsolete — ฉบับยกเลิก');
  var backups = getOrCreateFolder_(root, 'Backups — สำรองฐานข้อมูล');
  sp.setProperties({
    ROOT_FOLDER_ID: root.getId(), FILES_FOLDER_ID: files.getId(),
    OBSOLETE_FOLDER_ID: obsolete.getId(), BACKUP_FOLDER_ID: backups.getId()
  });

  // ---- ไฟล์ฐานข้อมูล (Google Sheets)
  var core = p.DB_CORE_ID ? SpreadsheetApp.openById(p.DB_CORE_ID) : createBook_('ATi-DCC DB — Core', root);
  var logs = p.DB_LOG_ID ? SpreadsheetApp.openById(p.DB_LOG_ID) : createBook_('ATi-DCC DB — Logs', root);
  core.setSpreadsheetTimeZone('Asia/Bangkok'); logs.setSpreadsheetTimeZone('Asia/Bangkok');
  sp.setProperties({ DB_CORE_ID: core.getId(), DB_LOG_ID: logs.getId() });
  if (!p.REMIND_DAYS) sp.setProperty('REMIND_DAYS', '30');
  if (!p.SESSION_HOURS) sp.setProperty('SESSION_HOURS', '12');

  Object.keys(DCC.TABLES).forEach(function (t) {
    var added = ensureTable_(t === 'Logs' ? logs : core, t, DCC.TABLES[t]);
    if (added) out.push('แท็บ ' + t + ': ' + added);
  });
  ensureTable_(core, IMPORT_SHEET, IMPORT_HEAD);
  [core, logs].forEach(removeDefaultSheet_);

  // ---- ข้อมูลเริ่มต้น
  var db = SheetDb.open();
  if (!db.all('DocTypes').length) {
    SEED_DOC_TYPES.forEach(function (r) {
      db.insert('DocTypes', { code: r[0], nameTh: r[1], nameEn: r[2], reviewMonths: r[3], retentionYears: r[4], reviewerRole: r[5], approverRole: r[6] });
    });
    out.push('สร้างประเภทเอกสารตามนโยบาย ATi ' + SEED_DOC_TYPES.length + ' ประเภท');
  }
  if (!db.all('Departments').length) {
    SEED_DEPTS.forEach(function (r) { db.insert('Departments', { code: r[0], nameTh: r[1], nameEn: r[2] }); });
    out.push('สร้างแผนกเริ่มต้น ' + SEED_DEPTS.map(function (r) { return r[0]; }).join(', ') + ' — เพิ่มแผนกที่เหลือในหน้าตั้งค่า');
  }
  if (!db.all('Users').length) {
    var pin = randomPin_();
    db.insert('Users', {
      id: db.uuid(), empCode: 'admin', name: 'ผู้ดูแลระบบ DCC', email: Session.getEffectiveUser().getEmail(),
      dept: 'MG', role: 'admin', pinHash: db.hash('admin:' + pin), active: 'Y', createdAt: new Date().toISOString()
    });
    out.push('สร้างบัญชีผู้ดูแล — รหัสพนักงาน: admin  PIN: ' + pin + '  (เข้าระบบแล้วเปลี่ยน PIN และเพิ่มบัญชีจริงทันที)');
  }

  // ---- งานอัตโนมัติ
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (['dailyReminders', 'nightlyMaintenance'].indexOf(tr.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('dailyReminders').timeBased().everyDays(1).atHour(7).inTimezone('Asia/Bangkok').create();
  ScriptApp.newTrigger('nightlyMaintenance').timeBased().everyDays(1).atHour(1).inTimezone('Asia/Bangkok').create();
  out.push('ตั้งงานอัตโนมัติ: เตือนทุกวัน 07:00, สำรองข้อมูลทุกคืน 01:00');

  out.push('ฐานข้อมูล Core: ' + core.getUrl());
  out.push('ฐานข้อมูล Logs: ' + logs.getUrl());
  out.push('โฟลเดอร์ระบบ: ' + root.getUrl());
  out.push('ขั้นต่อไป: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone) แล้วนำ URL /exec ไปตั้งเป็น GAS_URL ใน Vercel');
  if (!PropertiesService.getScriptProperties().getProperty('APP_URL')) out.push('อย่าลืมตั้ง Script Property APP_URL = URL หน้าเว็บบน Vercel (ใช้ทำลิงก์ในอีเมล)');
  Logger.log('\n' + out.join('\n'));
  return out.join('\n');
}

/** นำเข้าทะเบียนเอกสารเดิม (FM-MG-03) จากแท็บ Import_MasterList — รันจาก Apps Script editor ได้ด้วย */
function importMasterList() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var db = SheetDb.open();
    var actor = (db.all('Users').filter(function (u) { return u.role === 'admin' && u.active !== 'N'; })[0] || {}).empCode || 'SYSTEM';
    var r = importMasterList_(actor);
    var summary = 'นำเข้าสำเร็จ ' + r.imported + ' ฉบับ · ไม่สำเร็จ ' + r.failed + ' ฉบับ (ดูคอลัมน์ result)';
    Logger.log(summary);
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/** แถวที่ผลเป็น OK แล้วจะข้าม — ผู้เรียกต้องถือ lock */
function importMasterList_(actor) {
  {
    var p = PropertiesService.getScriptProperties().getProperties();
    var sh = SpreadsheetApp.openById(p.DB_CORE_ID).getSheetByName(IMPORT_SHEET);
    var values = sh.getDataRange().getValues();
    var head = values[0].map(String), resCol = head.indexOf('result');
    var db = SheetDb.open();
    var ok = 0, fail = 0, errors = [];
    for (var i = 1; i < values.length; i++) {
      var row = {};
      head.forEach(function (h, c) { row[h] = SheetDb.readCell(values[i][c]).trim(); });
      if (!row.docNo || row.result === 'OK') continue;
      if (row.reviewYears !== '') row.reviewMonths = String(Number(row.reviewYears) * 12);
      var r = DCC.importDocuments(db, [row], actor);
      var msg = r.imported ? 'OK' : r.errors[0].replace(/^แถว \d+ \([^)]*\): /, '');
      if (r.imported) ok++; else { fail++; errors.push(row.docNo + ': ' + msg); }
      sh.getRange(i + 1, resCol + 1).setValue(msg);
    }
    return { imported: ok, failed: fail, errors: errors };
  }
}

/** ตั้ง PIN ใหม่ให้บัญชี admin (หรือรหัสพนักงานที่ระบุ) — ดู PIN ใหม่ใน Execution log */
function resetAdminPin(empCode) {
  empCode = empCode || 'admin';
  var db = SheetDb.open();
  var u = db.all('Users').filter(function (x) { return x.empCode === empCode; })[0];
  if (!u) throw new Error('ไม่พบผู้ใช้ ' + empCode);
  var pin = randomPin_();
  db.update('Users', 'id', u.id, { pinHash: db.hash(empCode + ':' + pin), active: 'Y' });
  CacheService.getScriptCache().remove('fail:' + empCode.toLowerCase());
  Logger.log('PIN ใหม่ของ ' + empCode + ': ' + pin);
  return pin;
}

// ------------------------------------------------------------------ helpers
function getOrCreateFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function createBook_(name, folder) {
  var ss = SpreadsheetApp.create(name);
  DriveApp.getFileById(ss.getId()).moveTo(folder);
  return ss;
}
/** สร้างแท็บ/เพิ่มคอลัมน์ที่ขาด — ไม่ลบหรือย้ายคอลัมน์เดิม */
function ensureTable_(ss, name, cols) {
  var sh = ss.getSheetByName(name), note = '';
  if (!sh) { sh = ss.insertSheet(name); note = 'สร้างใหม่'; }
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String).filter(String);
  var missing = cols.filter(function (c) { return head.indexOf(c) < 0; });
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]);
    if (!note) note = 'เพิ่มคอลัมน์ ' + missing.join(', ');
  }
  var width = head.length + missing.length;
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#0b3d91').setFontColor('#ffffff');
  sh.getRange(1, 1, sh.getMaxRows(), width).setNumberFormat('@');
  return note;
}
function removeDefaultSheet_(ss) {
  ss.getSheets().forEach(function (sh) {
    if (/^(Sheet1|แผ่น1|ชีต1)$/.test(sh.getName()) && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}
function randomPin_() {
  var s = ''; for (var i = 0; i < 6; i++) s += Math.floor(Math.random() * 10);
  return s;
}
