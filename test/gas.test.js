/* Runs the Apps Script files (Core.gs, Db.gs, Code.gs, Setup.gs, Triggers.gs) against a fake Google environment.
   run: node test/gas.test.js */
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var crypto = require('crypto');
var path = require('path');

// ------------------------------------------------------------ fake Google services
var ids = 0, driveFiles = {}, mails = [], triggers = [], props = {}, cacheStore = {};
function nid(p) { return p + (++ids); }

function FakeSheet(name) {
  this.name = name; this.data = []; // array of row arrays (strings)
}
FakeSheet.prototype = {
  getName: function () { return this.name; },
  width: function () { return this.data.reduce(function (m, r) { return Math.max(m, r.length); }, 0); },
  norm: function (v) { if (typeof v === 'string' && v.charAt(0) === "'") return v.slice(1); if (typeof v === 'string' && v.charAt(0) === '=') throw new Error('formula written: ' + v); return v; },
  getLastRow: function () { for (var i = this.data.length; i > 0; i--) if (this.data[i - 1].some(function (v) { return v !== ''; })) return i; return 0; },
  getLastColumn: function () { return this.width(); },
  getMaxRows: function () { return Math.max(this.data.length, 1000); },
  appendRow: function (row) { var self = this; this.data.splice(this.getLastRow(), 0, row.map(function (v) { return self.norm(v); })); },
  getDataRange: function () { var w = Math.max(this.width(), 1), h = Math.max(this.getLastRow(), 1); return this.getRange(1, 1, h, w); },
  getRange: function (r, c, nr, nc) {
    var sh = this; nr = nr || 1; nc = nc || 1;
    function ensure() { while (sh.data.length < r + nr - 1) sh.data.push([]); }
    var rng = {
      getValues: function () { var out = []; for (var i = 0; i < nr; i++) { var row = sh.data[r - 1 + i] || [], o = []; for (var j = 0; j < nc; j++) o.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]); out.push(o); } return out; },
      setValues: function (v) { ensure(); for (var i = 0; i < nr; i++) for (var j = 0; j < nc; j++) { var row = sh.data[r - 1 + i]; while (row.length < c - 1 + j) row.push(''); row[c - 1 + j] = sh.norm(v[i][j]); } return rng; },
      setValue: function (v) { return rng.setValues([[v]]); },
      clearContent: function () { for (var i = 0; i < nr; i++) { var row = sh.data[r - 1 + i]; if (row) for (var j = 0; j < nc; j++) row[c - 1 + j] = ''; } return rng; },
      setFontWeight: function () { return rng; }, setBackground: function () { return rng; }, setFontColor: function () { return rng; }, setNumberFormat: function () { return rng; }
    };
    return rng;
  },
  setFrozenRows: function () { }
};
function FakeBook(name) { this.id = nid('ss'); this.name = name; this.sheets = [new FakeSheet('Sheet1')]; driveFiles[this.id] = { name: name, book: this, created: new Date() }; }
FakeBook.prototype = {
  getId: function () { return this.id; }, getUrl: function () { return 'https://sheets/' + this.id; },
  getSheetByName: function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; },
  insertSheet: function (n) { var s = new FakeSheet(n); this.sheets.push(s); return s; },
  getSheets: function () { return this.sheets.slice(); },
  deleteSheet: function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); },
  setSpreadsheetTimeZone: function () { }
};
function FakeFolder(name) { this.id = nid('fo'); this.name = name; this.children = []; driveFiles[this.id] = { folder: this }; }
FakeFolder.prototype = {
  getId: function () { return this.id; }, getUrl: function () { return 'https://drive/' + this.id; },
  getFoldersByName: function (n) { var m = this.children.filter(function (c) { return c instanceof FakeFolder && c.name === n; }); var i = 0; return { hasNext: function () { return i < m.length; }, next: function () { return m[i++]; } }; },
  createFolder: function (n) { var f = new FakeFolder(n); this.children.push(f); return f; },
  createFile: function (blob) { var id = nid('file'); driveFiles[id] = { name: blob.getName(), blob: blob, created: new Date(), parent: this }; return fileObj(id); },
  getFiles: function () { var self = this; var m = Object.keys(driveFiles).filter(function (k) { return driveFiles[k].parent === self && !driveFiles[k].trashed; }); var i = 0; return { hasNext: function () { return i < m.length; }, next: function () { return fileObj(m[i++]); } }; }
};
var rootFolder = new FakeFolder('My Drive');
function makeBlob(bytes, mime, name) {
  return { getName: function () { return name; }, getContentType: function () { return mime; }, getBytes: function () { return bytes; } };
}
function fileObj(id) {
  var f = driveFiles[id];
  if (!f) throw new Error('No file ' + id);
  return {
    getId: function () { return id; }, getUrl: function () { return 'https://drive/file/' + id; }, getName: function () { return f.name; },
    getBlob: function () { return f.blob; }, getDateCreated: function () { return f.created; },
    moveTo: function (folder) { f.parent = folder; }, setTrashed: function (v) { f.trashed = v; },
    makeCopy: function (name, folder) { var cid = nid('copy'); driveFiles[cid] = { name: name, parent: folder, created: new Date() }; return fileObj(cid); }
  };
}
function cacheApi() {
  return {
    get: function (k) { return cacheStore[k] === undefined ? null : cacheStore[k]; },
    put: function (k, v) { cacheStore[k] = String(v); }, remove: function (k) { delete cacheStore[k]; }
  };
}

var sandbox = {
  console: console, JSON: JSON, Math: Math, Date: Date, String: String, Number: Number, Object: Object, Array: Array, Error: Error, RegExp: RegExp, isNaN: isNaN, encodeURIComponent: encodeURIComponent,
  Logger: { lines: [], log: function (m) { sandbox.Logger.lines.push(String(m)); } },
  PropertiesService: { getScriptProperties: function () { return {
    getProperties: function () { return Object.assign({}, props); }, getProperty: function (k) { return props[k] === undefined ? null : props[k]; }, setProperties: function (o) { Object.assign(props, o); }, setProperty: function (k, v) { props[k] = v; }
  }; } },
  CacheService: { getScriptCache: cacheApi },
  LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, waitLock: function () { }, releaseLock: function () { } }; } },
  Session: { getScriptTimeZone: function () { return 'Asia/Bangkok'; }, getEffectiveUser: function () { return { getEmail: function () { return 'owner@ati.co.th'; } }; } },
  SpreadsheetApp: {
    create: function (n) { return new FakeBook(n); }, openById: function (id) { return driveFiles[id].book; }, flush: function () { }
  },
  DriveApp: {
    getRootFolder: function () { return rootFolder; },
    getFolderById: function (id) { return driveFiles[id].folder; },
    getFileById: function (id) { return fileObj(id); }
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: function (alg, s) { return Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map(function (b) { return b > 127 ? b - 256 : b; }); },
    getUuid: function () { return crypto.randomUUID(); },
    formatDate: function (d, tz, f) { var x = new Date(d.getTime() + 7 * 3600e3).toISOString(); return f === 'yyyy-MM-dd' ? x.slice(0, 10) : x.slice(0, 10) + ' ' + x.slice(11, 13) + x.slice(14, 16); },
    newBlob: function (bytes, mime, name) { return makeBlob(bytes, mime, name); },
    base64Decode: function (s) { return Array.from(Buffer.from(s, 'base64')); },
    base64Encode: function (b) { return Buffer.from(b).toString('base64'); },
    sleep: function (ms) { sandbox.slept = (sandbox.slept || 0) + ms; }
  },
  MailApp: { getRemainingDailyQuota: function () { return 100; }, sendEmail: function (o) { mails.push(o); } },
  ScriptApp: {
    getService: function () { return { getUrl: function () { return 'https://script.google.com/macros/s/X/exec'; } }; },
    getProjectTriggers: function () { return triggers.slice(); }, deleteTrigger: function (t) { triggers = triggers.filter(function (x) { return x !== t; }); },
    newTrigger: function (fn) { var b = { timeBased: function () { return b; }, everyDays: function () { return b; }, atHour: function () { return b; }, inTimezone: function () { return b; }, create: function () { var t = { getHandlerFunction: function () { return fn; } }; triggers.push(t); return t; } }; return b; }
  },
  HtmlService: { createHtmlOutput: function (html) { var o = { html: html, setTitle: function () { return o; } }; return o; } },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (s) { return { s: s, setMimeType: function () { return this; } }; } }
};
vm.createContext(sandbox);
var dir = path.join(__dirname, '..', 'dist', 'apps-script');
['Core.gs', 'Db.gs', 'Code.gs', 'Setup.gs', 'Triggers.gs'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), sandbox, { filename: f });
});
function run(src) { return vm.runInContext(src, sandbox); }

var passed = 0;
function test(name, fn) { fn(); passed++; console.log('✓ ' + name); }
function api(req) { return JSON.parse(sandbox.api(JSON.stringify(req))); }
function ok(r) { assert(r.ok, 'expected ok: ' + r.error); return r.data; }

// ------------------------------------------------------------ tests
// ทะเบียนพนักงานของระบบ HR (HR_Employees: id, data JSON)
var hrBook = new FakeBook('HR Data'), hrSheet = hrBook.insertSheet('HR_Employees');
hrSheet.data = [['id', 'data'],
  ['e1', JSON.stringify({ empCode: 'AT0042', prefix: 'นาย', firstName: 'สมชาย', lastName: 'ผลิตไว', nickname: 'ชาย', department: 'PR', position: 'หัวหน้าส่วน', email: 'pr@ati', status: 'Active', salary: 99999 })],
  ['e2', JSON.stringify({ empCode: 'AT0099', firstName: 'ลาออก', lastName: 'แล้ว', status: 'Resigned' })],
  ['e3', 'not json']];

var DB;
test('setupSystem creates one "ATi DCC DB" with System_*/DCC_* sheets, default admin and triggers', function () {
  var out = run('setupSystem()');
  assert(/ชื่อผู้ใช้: admin\s+รหัสผ่าน: Admin@12345/.test(out), out);
  assert(/GAS_URL/.test(out) && /APP_URL/.test(out), 'setup tells next steps for Vercel');
  props.APP_URL = 'https://ati-dcc.vercel.app';
  props.HR_SPREADSHEET_ID = hrBook.id;
  assert(props.DCC_SPREADSHEET_ID && props.FILES_FOLDER_ID && props.BACKUP_FOLDER_ID);
  DB = driveFiles[props.DCC_SPREADSHEET_ID].book;
  assert.equal(DB.name, 'ATi DCC DB');
  ['System_Users', 'System_AuditLog', 'DCC_Departments', 'DCC_DocTypes', 'DCC_Documents', 'DCC_Revisions', 'DCC_DARs', 'DCC_Distribution', 'DCC_DocReviews', 'DCC_TrainingTasks', 'Import_MasterList']
    .forEach(function (t) { assert(DB.getSheetByName(t), 'missing ' + t); });
  assert(!DB.getSheetByName('DCC_Sessions') && !DB.getSheetByName('Sessions'), 'sessions live in CacheService');
  assert(!DB.getSheetByName('Sheet1'));
  assert.equal(DB.getSheetByName('DCC_DocTypes').getLastRow(), 7);
  var head = DB.getSheetByName('System_Users').data[0];
  ['username', 'passwordHash', 'salt', 'forceChange'].forEach(function (c) { assert(head.indexOf(c) >= 0, c); });
  assert.equal(triggers.length, 2);
});

test('setup is safe to re-run and adds new columns without touching data', function () {
  var sh = DB.getSheetByName('System_Users'), before = sh.getLastRow();
  var docSheet = DB.getSheetByName('DCC_Documents');
  docSheet.data[0] = docSheet.data[0].filter(function (h) { return h !== 'source'; }); // จำลองฐานข้อมูลรุ่นเก่า
  var out = run('setup()');
  assert(!/รหัสผ่าน: Admin/.test(out), 'must not create a second admin');
  assert.equal(sh.getLastRow(), before);
  assert(docSheet.data[0].indexOf('source') >= 0);
  assert.equal(triggers.length, 2);
});

var token;
test('login like ATi Training: admin/Admin@12345 → forced change, lockout after 5 failures, sleep on failure', function () {
  var r = ok(api({ action: 'login', payload: { username: 'Admin', password: 'Admin@12345' } }));
  assert.equal(r.forcePasswordChange, true);
  assert(cacheStore['TOKEN_' + r.token], 'session stored in CacheService');
  assert(/เปลี่ยนรหัสผ่าน/.test(api({ action: 'bootstrap', token: r.token }).error), 'blocked until password changed');
  assert(!api({ action: 'changePassword', token: r.token, payload: { oldPassword: 'Admin@12345', newPassword: 'short' } }).ok);
  ok(api({ action: 'changePassword', token: r.token, payload: { oldPassword: 'Admin@12345', newPassword: 'Dcc2569ok' } }));
  ok(api({ action: 'bootstrap', token: r.token }));
  ok(api({ action: 'logout', token: r.token }));
  assert(!cacheStore['TOKEN_' + r.token]);
  sandbox.slept = 0;
  for (var i = 0; i < 5; i++) assert(/ไม่ถูกต้อง/.test(api({ action: 'login', payload: { username: 'admin', password: 'wrong1234' } }).error));
  assert.equal(sandbox.slept, 2500);
  var locked = api({ action: 'login', payload: { username: 'admin', password: 'Dcc2569ok' } });
  assert(/15 นาที/.test(locked.error), locked.error);
  run("resetAdminPassword()");
  assert(/Admin@12345/.test(sandbox.Logger.lines.slice(-1)[0]));
  r = ok(api({ action: 'login', payload: { username: 'admin', password: 'Admin@12345' } }));
  assert.equal(r.forcePasswordChange, true);
  ok(api({ action: 'changePassword', token: r.token, payload: { oldPassword: 'Admin@12345', newPassword: 'Dcc2569ok' } }));
  token = r.token;
});

test('employee list comes from the HR system (no resigned, no extra fields)', function () {
  var emps = ok(api({ action: 'listEmployees', token: token }));
  assert.equal(emps.length, 1);
  assert.equal(emps[0].empCode, 'AT0042');
  assert.equal(emps[0].name, 'นาย สมชาย ผลิตไว');
  assert.equal(emps[0].salary, undefined, 'must not leak HR fields');
});

function newUser(username, role, pw) {
  ok(api({ action: 'saveUser', token: token, payload: { username: username, name: username, dept: 'PR', role: role, tempPassword: 'Temp1234', email: username + '@ati' } }));
  var r = ok(api({ action: 'login', payload: { username: username, password: 'Temp1234' } }));
  ok(api({ action: 'changePassword', token: r.token, payload: { oldPassword: 'Temp1234', newPassword: pw } }));
  return r.token;
}
var t2;
test('full DAR flow persists strings correctly in Sheets (Rev 00, dates, formulas)', function () {
  ok(api({ action: 'saveDepartment', token: token, payload: { code: 'PR', nameTh: 'ผลิต' } }));
  t2 = newUser('pr.head', 'reviewer', 'Head1234');
  var t3 = newUser('pr.mgr', 'manager', 'Mgr12345');
  var file = { name: 'wi.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1.4 test').toString('base64') };
  var dar = ok(api({ action: 'createDAR', token: t2, payload: { reqType: 'NEW', title: '=HYPERLINK("x")', type: 'WI', dept: 'PR', reason: '+1 สูตร', file: file, distributeTo: ['PR'] } }));
  ok(api({ action: 'reviewDAR', token: t2, payload: { id: dar.id, decision: 'approve' } }));
  var d = ok(api({ action: 'approveDAR', token: t3, payload: { id: dar.id, decision: 'approve' } }));
  assert.equal(d.status, 'PENDING_TRAINING');
  var r = ok(api({ action: 'completeTraining', token: t2, payload: { id: d.training[0].id, ref: 'TR-69-001' } }));
  assert.equal(r.released.docNo, 'WI-PR-01');
  assert.equal(r.released.rev, '00');
  var docs = ok(api({ action: 'listDocuments', token: token }));
  assert.equal(docs[0].currentRev, '00');
  assert.equal(docs[0].title, '=HYPERLINK("x")');
  assert.equal(docs[0].owner, 'pr.head');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(docs[0].nextReviewDate));
  var f = ok(api({ action: 'getFile', token: t2, payload: { fileId: docs[0].fileId } }));
  assert.equal(Buffer.from(f.data, 'base64').toString(), '%PDF-1.4 test');
  var logSheet = DB.getSheetByName('System_AuditLog');
  assert(logSheet.getLastRow() > 5);
  assert(mails.length > 0);
  assert(/ati-dcc\.vercel\.app\/#\/dar\//.test(JSON.stringify(mails)), 'email deep link points to Vercel page');
});

test('import master list from sheet, with Buddhist-year dates', function () {
  var sh = DB.getSheetByName('Import_MasterList');
  sh.appendRow(['PD-MG-01', 'การควบคุมเอกสาร', 'PD', 'MG', '08', '01/06/2568', 'admin', '', 'B', '', 'MG,PR', '●', '']);
  sh.appendRow(['FM-MG-03', 'ทะเบียนเอกสาร', 'FM', 'MG', '02', '2025-06-01', 'admin', '2', 'B', '', 'MG', '◐', '']);
  sh.appendRow(['WI-XX-01', 'แผนกไม่มี', 'WI', 'XX', '00', '2025-06-01', '', '', '', '', '', '', '']);
  var out = run('importMasterList()');
  assert(/สำเร็จ 2/.test(out), out);
  var res = sh.data.slice(1).map(function (r) { return r[12]; });
  assert.deepEqual(res.slice(0, 2), ['OK', 'OK']);
  assert(/ไม่พบแผนก/.test(res[2]));
  assert(/สำเร็จ 0/.test(run('importMasterList()')), 'second run skips OK rows');
  var docs = ok(api({ action: 'listDocuments', token: token }));
  var pd = docs.filter(function (d) { return d.docNo === 'PD-MG-01'; })[0];
  assert.equal(pd.effectiveDate, '2025-06-01');
  assert.equal(pd.nextReviewDate, '2030-06-01');
  var fm = docs.filter(function (d) { return d.docNo === 'FM-MG-03'; })[0];
  assert.equal(fm.reviewMonths, '24');
});

test('cached small tables are invalidated on write', function () {
  ok(api({ action: 'bootstrap', token: token })); // warm cache
  ok(api({ action: 'saveDepartment', token: token, payload: { code: 'QA', nameTh: 'ประกันคุณภาพ' } }));
  var b = ok(api({ action: 'bootstrap', token: token }));
  assert(b.departments.some(function (d) { return d.code === 'QA'; }));
});

test('nightly maintenance backs up the single database file', function () {
  run('nightlyMaintenance()');
  var backups = Object.keys(driveFiles).filter(function (k) { return /^Backup .*ATi DCC DB$/.test(driveFiles[k].name || ''); });
  assert.equal(backups.length, 1);
  ok(api({ action: 'me', token: token })); // ยังใช้ token เดิมได้
});

test('import from the web page (admin only) and doGet points to Vercel', function () {
  var sh = DB.getSheetByName('Import_MasterList');
  sh.appendRow(['FM-EN-07', 'ประวัติการซ่อมเครื่องจักร', 'FM', 'EN', '02', '2025-09-15', '', '', 'B', '', 'EN', '◐', '']);
  var r = ok(api({ action: 'importMasterList', token: token }));
  assert.equal(r.imported, 1);
  assert(Array.isArray(r.errors));
  assert(/เฉพาะผู้ควบคุม/.test(api({ action: 'importMasterList', token: t2 }).error));
  assert(!api({ action: 'importMasterList', token: 'bad' }).ok);
  var o = run('doGet()');
  assert(/ati-dcc\.vercel\.app/.test(o.html));
});

test('doPost returns JSON for fetch from the Vercel page; daily reminders run', function () {
  var out = run("doPost({ postData: { contents: JSON.stringify({ action: 'ping' }) } })");
  assert(JSON.parse(out.s).ok);
  var r = run('dailyReminders()');
  assert.equal(typeof r.overdue, 'number');
});

console.log('\n' + passed + ' Apps Script tests passed');
