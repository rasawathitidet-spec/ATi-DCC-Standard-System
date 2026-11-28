/* Node tests for Core (run: node test/core.test.js) */
var assert = require('assert');
var crypto = require('crypto');
var DCC = require('../src/core.js');

function memDb(todayStr) {
  var t = {}; Object.keys(DCC.TABLES).forEach(function (k) { t[k] = []; });
  var files = {}, mails = [], n = 0, today = todayStr || '2026-11-28';
  function s(o) { var r = {}; Object.keys(o).forEach(function (k) { r[k] = o[k] == null ? '' : String(o[k]); }); return r; } // เหมือน Sheets: ทุกค่าเป็น string
  return {
    t: t, mails: mails, files: files,
    all: function (x) { return t[x].map(function (r) { return Object.assign({}, r); }); },
    insert: function (x, o) { t[x].push(s(o)); },
    update: function (x, k, v, patch) { var r = t[x].filter(function (y) { return String(y[k]) === String(v); })[0]; if (r) Object.assign(r, s(patch)); },
    hash: function (x) { return crypto.createHash('sha256').update(x, 'utf8').digest('hex'); },
    uuid: function () { return 'id' + (++n); },
    now: function () { return new Date(today + 'T03:00:00Z'); },
    today: function () { return today; },
    setToday: function (d) { today = d; },
    saveFile: function (name, mime, data) { var id = 'f' + (++n); files[id] = { name: name, mime: mime, data: data }; return { id: id, url: 'https://drive/' + id }; },
    readFile: function (id) { return files[id] || null; },
    notify: function (emails, subject) { mails.push({ to: emails, subject: subject }); },
    linkTo: function (p) { return 'https://app?p=' + encodeURIComponent(p); }
  };
}

function seed(db, opts) {
  opts = opts || {};
  [['MG', 'บริหาร'], ['PD', 'ผลิต'], ['QA', 'ประกันคุณภาพ'], ['EN', 'วิศวกรรม']].forEach(function (d) { db.insert('Departments', { code: d[0], nameTh: d[1], nameEn: '' }); });
  [['QM', 60, 'qmr', 'md'], ['PD', 60, 'qmr', 'qmr'], ['WI', 60, 'reviewer', 'manager'], ['EX', 60, 'admin', 'qmr'], ['FM', 0, 'reviewer', 'manager'], ['SD', 0, 'admin', 'qmr']]
    .forEach(function (r) { db.insert('DocTypes', { code: r[0], nameTh: r[0], nameEn: '', reviewMonths: r[1], retentionYears: 3, reviewerRole: r[2], approverRole: r[3] }); });
  var users = [['dcc', 'QA', 'admin'], ['qmr', 'MG', 'qmr'], ['pdmgr', 'PD', 'manager'], ['pdhead', 'PD', 'reviewer'], ['op', 'PD', 'user'], ['qa', 'QA', 'user'], ['enhead', 'EN', 'reviewer']];
  if (opts.md) users.push(['md', 'MG', 'md']);
  users.forEach(function (u, i) { db.insert('Users', { id: 'u-' + u[0], username: u[0], name: u[0], email: u[0] + '@x', dept: u[1], role: u[2], salt: 's' + i, passwordHash: db.hash('Pass1234' + 's' + i), forceChange: 'N', active: 'Y' }); });
}
function session(db) {
  var tokens = {};
  return function (who, action, payload) {
    if (!tokens[who]) { var l = DCC.handle({ action: 'login', payload: { username: who, password: 'Pass1234' } }, db); assert(l.ok, l.error); tokens[who] = l.data.token; }
    return DCC.handle({ action: action, payload: payload || {}, token: tokens[who] }, db);
  };
}
function ok(r) { assert(r.ok, 'expected ok, got: ' + r.error); return r.data; }
function bad(r, re) { assert(!r.ok, 'expected error'); if (re) assert(re.test(r.error), 'error was: ' + r.error); return r.error; }
var FILE = { name: 'draft.pdf', mime: 'application/pdf', data: 'JVBERi0x' };

var passed = 0;
function test(name, fn) { fn(); passed++; console.log('✓ ' + name); }

test('NEW WI: reviewer → manager approval → training gate → release', function () {
  var db = memDb(); seed(db); var as = session(db);
  var dar = ok(as('op', 'createDAR', { reqType: 'NEW', title: 'วิธีตั้งเครื่องพิมพ์', type: 'WI', dept: 'PD', reason: 'ใหม่', distributeTo: ['PD', 'QA'], file: FILE }));
  assert.equal(dar.status, 'PENDING_REVIEW');
  assert.equal(dar.trainingRequired, 'Y');
  bad(as('qmr', 'reviewDAR', { id: dar.id, decision: 'approve' }), /หัวหน้าส่วน/);
  bad(as('enhead', 'reviewDAR', { id: dar.id, decision: 'approve' }), /หัวหน้าส่วน/);
  ok(as('pdhead', 'reviewDAR', { id: dar.id, decision: 'approve' }));
  bad(as('pdhead', 'approveDAR', { id: dar.id, decision: 'approve' }), /ผู้จัดการแผนก/);
  bad(as('qmr', 'approveDAR', { id: dar.id, decision: 'approve' }), /ผู้จัดการแผนก/);
  var d = ok(as('pdmgr', 'approveDAR', { id: dar.id, decision: 'approve' }));
  assert.equal(d.status, 'PENDING_TRAINING');
  assert.equal(d.training.length, 2);
  assert.equal(db.t.Documents.length, 0, 'document must not be released before training');
  var dash = ok(as('pdhead', 'dashboard'));
  assert.equal(dash.counts.myTraining, 1);
  var pdTask = d.training.filter(function (t) { return t.dept === 'PD'; })[0];
  var qaTask = d.training.filter(function (t) { return t.dept === 'QA'; })[0];
  bad(as('op', 'completeTraining', { id: pdTask.id, ref: 'TR-1' }), /เฉพาะหัวหน้าแผนก/);
  bad(as('pdhead', 'completeTraining', { id: pdTask.id }), /เลขที่บันทึก/);
  var r1 = ok(as('pdhead', 'completeTraining', { id: pdTask.id, ref: 'TR-1' }));
  assert.equal(r1.released, null);
  bad(as('pdhead', 'completeTraining', { id: qaTask.id, ref: 'TR-2' }), /เฉพาะหัวหน้าแผนก QA/);
  var r2 = ok(as('dcc', 'completeTraining', { id: qaTask.id, ref: 'TR-2' }));
  assert.equal(r2.released.docNo, 'WI-PD-01');
  assert.equal(r2.dar.status, 'APPROVED');
  var doc = db.t.Documents[0];
  assert.equal(doc.currentRev, '00');
  assert.equal(doc.nextReviewDate, '2031-11-28', 'WI = 5-year cycle');
  assert.equal(doc.confidentiality, 'B');
  assert.equal(db.t.Distribution.length, 2);
  assert.equal(db.t.Revisions[0].approvedBy, 'pdmgr');
});

test('REVISE without training: Rev up, old copies pending recall, uncontrolled copy untouched', function () {
  var db = memDb(); seed(db); var as = session(db);
  var doc = ok(as('dcc', 'registerExisting', { docNo: 'wi-pd-05', title: 'เดิม', type: 'WI', dept: 'PD', effectiveDate: '2025-01-10', currentRev: '3', distributeTo: ['PD'] }));
  assert.equal(doc.docNo, 'WI-PD-05');
  assert.equal(doc.nextReviewDate, '2030-01-10');
  ok(as('dcc', 'issueCopy', { docId: doc.id, dept: 'QA', symbol: '◐', copyType: 'UNCONTROLLED' }));
  bad(as('dcc', 'issueCopy', { docId: doc.id, dept: 'QA', symbol: 'X' }), /สัญลักษณ์/);
  var dar = ok(as('op', 'createDAR', { reqType: 'REVISE', docId: doc.id, reason: 'ปรับ', changeDesc: 'ข้อ 3', trainingRequired: 'N', file: FILE }));
  bad(as('op', 'createDAR', { reqType: 'REVISE', docId: doc.id, reason: 'ซ้ำ', changeDesc: 'x', file: FILE }), /ยังไม่ปิด/);
  ok(as('pdhead', 'reviewDAR', { id: dar.id, decision: 'approve' }));
  var d = ok(as('pdmgr', 'approveDAR', { id: dar.id, decision: 'approve' }));
  assert.equal(d.status, 'APPROVED');
  assert.equal(d.resultRev, '04');
  var dist = db.t.Distribution;
  assert.equal(dist.filter(function (x) { return x.status === 'PENDING_RECALL'; }).length, 1);
  assert.equal(dist.filter(function (x) { return x.copyType === 'UNCONTROLLED' && x.status === 'ISSUED'; }).length, 1);
  assert.equal(dist.filter(function (x) { return x.rev === '04'; }).length, 1);
  assert.equal(db.t.Revisions.filter(function (r) { return r.status === 'CURRENT'; })[0].rev, '04');
});

test('FM has no fixed review cycle; review record (FM-MG-42) still saved', function () {
  var db = memDb(); seed(db); var as = session(db);
  var doc = ok(as('dcc', 'registerExisting', { docNo: 'FM-MG-03', title: 'ทะเบียนเอกสาร', type: 'FM', dept: 'MG', effectiveDate: '2026-01-05', currentRev: '02' }));
  assert.equal(doc.reviewMonths, '0');
  assert.equal(doc.nextReviewDate, '');
  var r = ok(as('dcc', 'markReviewed', { docId: doc.id, note: 'ยังใช้ได้' }));
  assert.equal(r.nextReviewDate, '');
  var g = ok(as('dcc', 'getDocument', { id: doc.id }));
  assert.equal(g.reviews.length, 1);
  assert.equal(g.reviews[0].result, 'NO_CHANGE');
  // ตั้งรอบเฉพาะเอกสาร 2 ปี
  ok(as('dcc', 'updateDocument', { id: doc.id, title: doc.title, reviewMonths: '24', nextReviewDate: '' }));
  assert.equal(db.t.Documents[0].nextReviewDate, '2028-11-28', '2 years from last review');
  bad(as('dcc', 'updateDocument', { id: doc.id, title: doc.title, reviewMonths: '18' }), /1–5 ปี/);
  var dash = ok(as('dcc', 'dashboard'));
  assert.equal(dash.counts.overdue, 0);
});

test('QM: QMR reviews, MD approves; DCC fills in only when no MD exists', function () {
  var db = memDb(); seed(db); var as = session(db);
  var dar = ok(as('qmr', 'createDAR', { reqType: 'NEW', title: 'คู่มือคุณภาพ', type: 'QM', dept: 'MG', reason: 'x', trainingRequired: 'N', file: FILE }));
  bad(as('dcc', 'reviewDAR', { id: dar.id, decision: 'approve' }), /QMR/);
  ok(as('qmr', 'reviewDAR', { id: dar.id, decision: 'approve' }));
  bad(as('qmr', 'approveDAR', { id: dar.id, decision: 'approve' }), /MD/);
  var d = ok(as('dcc', 'approveDAR', { id: dar.id, decision: 'approve' })); // ไม่มีผู้ใช้ MD → DCC ทำแทนได้
  assert.equal(d.status, 'APPROVED');
  assert.equal(d.docNo, 'QM-MG-01');

  var db2 = memDb(); seed(db2, { md: true }); var as2 = session(db2);
  var dar2 = ok(as2('qmr', 'createDAR', { reqType: 'NEW', title: 'คู่มือ', type: 'QM', dept: 'MG', reason: 'x', trainingRequired: 'N', file: FILE }));
  ok(as2('qmr', 'reviewDAR', { id: dar2.id, decision: 'approve' }));
  bad(as2('dcc', 'approveDAR', { id: dar2.id, decision: 'approve' }), /MD/);
  assert.equal(ok(as2('md', 'approveDAR', { id: dar2.id, decision: 'approve' })).status, 'APPROVED');
});

test('Confidentiality A/B/C controls file access', function () {
  var db = memDb(); seed(db); var as = session(db);
  var a = ok(as('dcc', 'registerExisting', { docNo: 'SD-PD-01', title: 'สูตรลับ', type: 'SD', dept: 'PD', effectiveDate: '2026-01-01', confidentiality: 'A', file: FILE }));
  var b = ok(as('dcc', 'registerExisting', { docNo: 'WI-PD-09', title: 'ภายใน', type: 'WI', dept: 'PD', effectiveDate: '2026-01-01', confidentiality: 'B', file: FILE }));
  var c = ok(as('dcc', 'registerExisting', { docNo: 'EX-QA-01', title: 'มาตรฐาน', type: 'EX', dept: 'QA', effectiveDate: '2026-01-01', confidentiality: 'C', source: 'TISI', file: FILE }));
  bad(as('dcc', 'registerExisting', { docNo: 'X-1', title: 'x', type: 'WI', dept: 'PD', effectiveDate: '2026-01-01', confidentiality: 'Z' }), /ชั้นความลับ/);
  // A
  bad(as('op', 'getFile', { fileId: a.fileId }), /ไม่มีสิทธิ์/);
  bad(as('qa', 'getFile', { fileId: a.fileId }), /ไม่มีสิทธิ์/);
  ok(as('pdhead', 'getFile', { fileId: a.fileId }));
  ok(as('qmr', 'getFile', { fileId: a.fileId }));
  var list = ok(as('op', 'listDocuments'));
  assert.equal(list.filter(function (d) { return d.docNo === 'SD-PD-01'; })[0].fileLocked, true);
  // B
  ok(as('op', 'getFile', { fileId: b.fileId }));
  bad(as('qa', 'getFile', { fileId: b.fileId }), /ไม่มีสิทธิ์/);
  ok(as('dcc', 'issueCopy', { docId: b.id, dept: 'QA' }));
  ok(as('qa', 'getFile', { fileId: b.fileId }));
  // C
  ok(as('enhead', 'getFile', { fileId: c.fileId }));
  assert.equal(db.t.Documents.filter(function (d) { return d.docNo === 'EX-QA-01'; })[0].source, 'TISI');
});

test('Obsolete revision files only for top roles; DAR draft only for those involved', function () {
  var db = memDb(); seed(db); var as = session(db);
  var doc = ok(as('dcc', 'registerExisting', { docNo: 'WI-PD-02', title: 'x', type: 'WI', dept: 'PD', effectiveDate: '2026-01-01', confidentiality: 'C', file: FILE }));
  var dar = ok(as('op', 'createDAR', { reqType: 'REVISE', docId: doc.id, reason: 'r', changeDesc: 'c', trainingRequired: 'N', file: FILE }));
  bad(as('qa', 'getFile', { fileId: dar.fileId }), /ไม่มีสิทธิ์/);
  ok(as('op', 'getFile', { fileId: dar.fileId }));
  ok(as('pdhead', 'getFile', { fileId: dar.fileId }));
  ok(as('pdhead', 'reviewDAR', { id: dar.id, decision: 'approve' }));
  ok(as('pdmgr', 'approveDAR', { id: dar.id, decision: 'approve' }));
  bad(as('op', 'getFile', { fileId: doc.fileId }), /ไม่มีสิทธิ์/); // Rev.00 now obsolete
  ok(as('qmr', 'getFile', { fileId: doc.fileId }));
  ok(as('op', 'getFile', { fileId: dar.fileId })); // current Rev.01
});

test('CANCEL and reject paths', function () {
  var db = memDb(); seed(db); var as = session(db);
  var doc = ok(as('dcc', 'registerExisting', { docNo: 'FM-PD-01', title: 'x', type: 'FM', dept: 'PD', effectiveDate: '2026-01-01', distributeTo: ['PD'] }));
  var dar = ok(as('op', 'createDAR', { reqType: 'CANCEL', docId: doc.id, reason: 'เลิกใช้' }));
  assert.equal(dar.trainingRequired, 'N');
  bad(as('pdhead', 'reviewDAR', { id: dar.id, decision: 'reject' }), /เหตุผล/);
  ok(as('pdhead', 'reviewDAR', { id: dar.id, decision: 'approve' }));
  var d = ok(as('pdmgr', 'approveDAR', { id: dar.id, decision: 'approve', trainingRequired: 'Y' }));
  assert.equal(d.status, 'APPROVED', 'CANCEL never waits for training');
  assert.equal(db.t.Documents[0].status, 'OBSOLETE');
  assert.equal(db.t.Distribution[0].status, 'PENDING_RECALL');
});

test('Approver can switch off training at approval', function () {
  var db = memDb(); seed(db); var as = session(db);
  var dar = ok(as('op', 'createDAR', { reqType: 'NEW', title: 'ฟอร์ม', type: 'FM', dept: 'PD', reason: 'x', file: FILE }));
  ok(as('pdhead', 'reviewDAR', { id: dar.id, decision: 'approve' }));
  var d = ok(as('pdmgr', 'approveDAR', { id: dar.id, decision: 'approve', trainingRequired: 'N' }));
  assert.equal(d.status, 'APPROVED');
  assert.equal(db.t.Documents[0].nextReviewDate, '', 'FM no cycle');
});

test('Import from master list collects row errors', function () {
  var db = memDb(); seed(db);
  var r = DCC.importDocuments(db, [
    { docNo: 'PD-MG-01', title: 'การควบคุมเอกสาร', type: 'PD', dept: 'MG', currentRev: '08', effectiveDate: '2025-06-01', owner: 'dcc', distributeTo: 'MG,PD' },
    { docNo: 'PD-MG-01', title: 'ซ้ำ', type: 'PD', dept: 'MG', effectiveDate: '2025-06-01' },
    { docNo: 'WI-XX-01', title: 'แผนกผิด', type: 'WI', dept: 'XX', effectiveDate: '2025-06-01' }
  ], 'dcc');
  assert.equal(r.imported, 1);
  assert.equal(r.errors.length, 2);
  assert.equal(db.t.Documents[0].currentRev, '08');
  assert.equal(db.t.Distribution.length, 2);
});

test('Daily reminders email owners and DCC', function () {
  var db = memDb('2026-11-28'); seed(db); var as = session(db);
  ok(as('dcc', 'registerExisting', { docNo: 'WI-PD-03', title: 'x', type: 'WI', dept: 'PD', owner: 'pdhead', effectiveDate: '2021-12-10' }));
  var r = DCC.runReminders(db);
  assert.equal(r.soon, 1);
  assert(db.mails.some(function (m) { return m.to.indexOf('pdhead@x') >= 0; }));
  assert(db.mails.some(function (m) { return m.to.indexOf('dcc@x') >= 0 && /สรุป/.test(m.subject); }));
});

test('Admin settings validation', function () {
  var db = memDb(); seed(db); var as = session(db);
  bad(as('dcc', 'saveDocType', { code: 'WI', nameTh: 'x', reviewMonths: '60', reviewerRole: 'boss' }), /ไม่ถูกต้อง/);
  ok(as('dcc', 'saveDocType', { code: 'WI', nameTh: 'วิธีปฏิบัติงาน', reviewMonths: '36', reviewerRole: 'reviewer', approverRole: 'qmr' }));
  assert.equal(db.t.DocTypes.filter(function (t) { return t.code === 'WI'; })[0].approverRole, 'qmr');
  bad(as('op', 'saveDepartment', { code: 'HR', nameTh: 'บุคคล' }), /DCC/);
  bad(as('dcc', 'saveDepartment', { code: 'H R', nameTh: 'บุคคล' }), /ตัวอักษร/);
  bad(as('dcc', 'saveUser', { username: 'new1', name: 'x', dept: 'PD', role: 'approver', tempPassword: 'Temp1234' }), /บทบาท/);
  ok(as('dcc', 'saveUser', { username: 'new.md', name: 'x', dept: 'PD', role: 'md', tempPassword: 'Temp1234' }));
  var boot = ok(as('op', 'bootstrap'));
  assert(boot.docTypes.every(function (t) { return t.reviewerRole && t.approverRole; }));
  assert(!boot.users[0].email, 'non-admin cannot see emails');
});

test('Dates: Thai Buddhist year and dd/mm/yyyy are normalised', function () {
  assert.equal(DCC.util.isoDate('01/06/2568', 'x'), '2025-06-01');
  assert.equal(DCC.util.isoDate('2568-06-01', 'x'), '2025-06-01');
  assert.equal(DCC.util.isoDate('5.1.2026', 'x'), '2026-01-05');
  assert.throws(function () { DCC.util.isoDate('June 1', 'วันที่'); }, /รูปแบบ/);
  assert.throws(function () { DCC.util.isoDate('2026-13-01', 'วันที่'); }, /ไม่ถูกต้อง/);
});

test('Login like ATi Training: username/password, forced change, policy, reset', function () {
  var db = memDb(); seed(db); var as = session(db);
  var r = DCC.handle({ action: 'login', payload: { username: 'DCC', password: 'Pass1234' } }, db);
  assert(r.ok, 'username is case-insensitive');
  var w = DCC.handle({ action: 'login', payload: { username: 'dcc', password: 'wrong' } }, db);
  assert(!w.ok && w.loginFailed && /ชื่อผู้ใช้หรือรหัสผ่าน/.test(w.error));
  bad(as('dcc', 'saveUser', { username: 'ท ไทย', name: 'x', dept: 'PD', role: 'user', tempPassword: 'Temp1234' }), /ภาษาอังกฤษ/);
  bad(as('dcc', 'saveUser', { username: 'pd.new', name: 'x', dept: 'PD', role: 'user', tempPassword: 'short1' }), /8 ตัว/);
  bad(as('dcc', 'saveUser', { username: 'pd.new', name: 'x', dept: 'PD', role: 'user', tempPassword: 'onlyletters' }), /ตัวเลข/);
  bad(as('dcc', 'saveUser', { username: 'PDHEAD', name: 'x', dept: 'PD', role: 'user', tempPassword: 'Temp1234' }), /มีอยู่แล้ว/);
  ok(as('dcc', 'saveUser', { username: 'pd.new', name: 'พนักงานใหม่', dept: 'PD', role: 'user', empCode: '0042', tempPassword: 'Temp1234' }));
  var l = DCC.handle({ action: 'login', payload: { username: 'pd.new', password: 'Temp1234' } }, db);
  assert(l.ok && l.data.forcePasswordChange === true);
  var t = l.data.token;
  var blocked = DCC.handle({ action: 'listDocuments', token: t }, db);
  assert(/เปลี่ยนรหัสผ่าน/.test(blocked.error), 'must change password first');
  assert(!DCC.handle({ action: 'changePassword', token: t, payload: { oldPassword: 'Temp1234', newPassword: 'Temp1234' } }, db).ok);
  assert(DCC.handle({ action: 'changePassword', token: t, payload: { oldPassword: 'Temp1234', newPassword: 'NewPass99' } }, db).ok);
  assert(DCC.handle({ action: 'listDocuments', token: t }, db).ok);
  var u = db.t.Users.filter(function (x) { return x.username === 'pd.new'; })[0];
  assert.equal(u.empCode, '0042');
  assert.notEqual(u.passwordHash, db.hash('NewPass99'), 'salted');
  ok(as('dcc', 'resetPassword', { userId: u.id, tempPassword: 'Reset1234' }));
  var l2 = DCC.handle({ action: 'login', payload: { username: 'pd.new', password: 'Reset1234' } }, db);
  assert(l2.ok && l2.data.forcePasswordChange);
  bad(as('op', 'resetPassword', { userId: u.id, tempPassword: 'Reset1234' }), /DCC/);
  // ปิดบัญชี → session เดิมใช้ไม่ได้
  ok(as('dcc', 'saveUser', { id: u.id, username: 'pd.new', name: 'พนักงานใหม่', dept: 'PD', role: 'user', active: 'N' }));
  assert.equal(DCC.handle({ action: 'me', token: l2.data.token }, db).error, 'SESSION_EXPIRED');
  // ต้องมี admin อย่างน้อย 1 คน
  bad(as('dcc', 'saveUser', { id: 'u-dcc', username: 'dcc', name: 'dcc', dept: 'QA', role: 'user' }), /ตัวเอง/);
  // logout
  ok(as('op', 'logout'));
  assert.equal(DCC.handle({ action: 'me', token: null }, db).error, 'SESSION_EXPIRED');
  assert.deepEqual(ok(as('dcc', 'listEmployees')), []);
});

console.log('\n' + passed + ' tests passed');
