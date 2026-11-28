/* Server tests with an in-memory fake of Google Sheets/Drive. run: node test/server.test.js */
'use strict';
const assert = require('assert');
const path = require('path');
const { Store } = require('../server/store');
const { createApp } = require('../server/app');

const { fakeGoogle } = require('./fake-google');
const CFG = { coreSheetId: 'CORE', logSheetId: 'LOG', filesFolderId: 'FILES', obsoleteFolderId: 'OBS', backupFolderId: 'BAK', appUrl: 'https://dcc.example.run.app', reloadMinutes: 5 };

async function boot(extra) {
  const g = fakeGoogle();
  const mails = [];
  const store = new Store(g, Object.assign({}, CFG, extra), { send: async (m) => { mails.push(m); } });
  store.log = () => {};
  const notes = await store.ensureSchema();
  const app = createApp(store, { taskKey: 'secret-key', pagePath: path.join(__dirname, '..', 'dist', 'web', 'index.html') });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const api = async (action, payload, token) => (await fetch(base + '/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, payload, token }) })).json();
  return { g, store, mails, notes, server, base, api };
}
function ok(r) { assert(r.ok, 'expected ok: ' + r.error); return r.data; }
const pdf = (s) => ({ name: 'draft.pdf', mime: 'application/pdf', data: Buffer.from(s).toString('base64') });
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('✓ ' + name); }

(async () => {
  let env;
  await test('first start creates tabs, headers and ATi seed data', async () => {
    env = await boot({ adminPin: '135790' });
    const core = env.g.books.CORE;
    ['Users', 'DocTypes', 'Documents', 'DARs', 'TrainingTasks', 'DocReviews', 'Sessions', 'Import_MasterList'].forEach((t) => assert(core[t], 'missing ' + t));
    assert(env.g.books.LOG.Logs);
    assert.deepStrictEqual(core.DocTypes[0].slice(0, 4), ['code', 'nameTh', 'nameEn', 'reviewMonths']);
    assert.strictEqual(core.DocTypes.length, 7);
    assert.strictEqual(core.DocTypes[5][3], '0', 'FM has no fixed cycle');
    assert(env.notes.some((x) => /admin/.test(x)));
  });

  let admin;
  await test('login, wrong PIN lockout after 5 tries', async () => {
    for (let i = 0; i < 5; i++) assert(!(await env.api('login', { empCode: 'admin', pin: '000000' })).ok);
    const r = await env.api('login', { empCode: 'admin', pin: '135790' });
    assert(/15 นาที/.test(r.error), r.error);
    // บัญชีอื่นไม่ถูกล็อกไปด้วย — สร้างบัญชี DCC ผ่าน store โดยตรง
    const tx = env.store.tx();
    tx.insert('Users', { id: 'u-dcc', empCode: 'dcc', name: 'DCC', email: 'dcc@ati', dept: 'MG', role: 'admin', pinHash: tx.hash('dcc:2468'), active: 'Y' });
    await env.store.commit(tx);
    admin = ok(await env.api('login', { empCode: 'dcc', pin: '2468' })).token;
  });

  let head, mgr;
  await test('admin sets up department and users (stored as text in Sheets)', async () => {
    ok(await env.api('saveDepartment', { code: 'PR', nameTh: 'ผลิต' }, admin));
    ok(await env.api('saveUser', { empCode: '0042', name: 'หัวหน้าส่วนผลิต', dept: 'PR', role: 'reviewer', pin: '1111', email: 'pr@ati' }, admin));
    ok(await env.api('saveUser', { empCode: '0043', name: 'ผจก.ผลิต', dept: 'PR', role: 'manager', pin: '2222', email: 'prm@ati' }, admin));
    const users = env.g.books.CORE.Users;
    assert(users.some((r) => r[1] === '0042'), 'employee code keeps leading zero');
    head = ok(await env.api('login', { empCode: '0042', pin: '1111' })).token;
    mgr = ok(await env.api('login', { empCode: '0043', pin: '2222' })).token;
  });

  let docNo, fileId;
  await test('DAR with file → review → approve → training → released; files renamed', async () => {
    const dar = ok(await env.api('createDAR', { reqType: 'NEW', title: '=HYPERLINK("x") วิธีตั้งเครื่อง', type: 'WI', dept: 'PR', reason: 'ใหม่', distributeTo: ['PR'], file: pdf('%PDF-1.4 hello') }, head));
    assert(/^DAR-\d{4}-001$/.test(dar.darNo));
    assert.strictEqual(env.g.files[dar.fileId].name, dar.darNo + '_draft.pdf');
    ok(await env.api('reviewDAR', { id: dar.id, decision: 'approve' }, head));
    const d = ok(await env.api('approveDAR', { id: dar.id, decision: 'approve' }, mgr));
    assert.strictEqual(d.status, 'PENDING_TRAINING');
    const r = ok(await env.api('completeTraining', { id: d.training[0].id, ref: 'TR-69-001' }, head));
    docNo = r.released.docNo;
    assert.strictEqual(docNo, 'WI-PR-01');
    const docRow = env.g.books.CORE.Documents.find((x) => x[1] === 'WI-PR-01');
    const H = env.g.books.CORE.Documents[0];
    assert.strictEqual(docRow[H.indexOf('currentRev')], '00');
    assert.strictEqual(docRow[H.indexOf('title')], '=HYPERLINK("x") วิธีตั้งเครื่อง');
    fileId = docRow[H.indexOf('fileId')];
    assert(env.g.books.LOG.Logs.length > 5);
    assert(env.mails.some((m) => /dcc\.example\.run\.app\/#\/dar\//.test(m.html)), 'email has deep link');
  });

  await test('getFile streams the file through the server with permission check', async () => {
    const f = ok(await env.api('getFile', { fileId }, head));
    assert.strictEqual(Buffer.from(f.data, 'base64').toString(), '%PDF-1.4 hello');
    ok(await env.api('saveUser', { empCode: '0099', name: 'QA', dept: 'MG', role: 'user', pin: '9999' }, admin));
    const other = ok(await env.api('login', { empCode: '0099', pin: '9999' })).token;
    assert(/ไม่มีสิทธิ์/.test((await env.api('getFile', { fileId }, other)).error));
  });

  await test('rejected request does not leave an uploaded file or rows behind', async () => {
    const before = env.g.books.CORE.DARs.length;
    const r = await env.api('createDAR', { reqType: 'NEW', title: 'x', type: 'ZZ', dept: 'PR', reason: 'x', file: pdf('junk') }, head);
    assert(!r.ok && /ประเภท/.test(r.error));
    assert.strictEqual(env.g.books.CORE.DARs.length, before);
    const junk = Object.values(env.g.files).filter((f) => f.buffer && f.buffer.toString() === 'junk');
    assert(junk.length === 1 && junk[0].trashed);
  });

  await test('Sheets write failure → error, memory rolled back, upload trashed', async () => {
    env.g.failNextWrite = true;
    const r = await env.api('createDAR', { reqType: 'NEW', title: 'จะล้มเหลว', type: 'WI', dept: 'PR', reason: 'x', file: pdf('fail') }, head);
    assert(!r.ok && /Google Sheets/.test(r.error));
    const list = ok(await env.api('listDARs', {}, admin));
    assert(!list.some((d) => d.title === 'จะล้มเหลว'), 'no phantom DAR in memory');
    const f = Object.values(env.g.files).find((x) => x.buffer && x.buffer.toString() === 'fail');
    assert(f.trashed);
  });

  await test('10 DARs at once get unique numbers and all reach Sheets', async () => {
    const docs = ok(await env.api('listDocuments', {}, head));
    const target = docs.find((d) => d.docNo === docNo);
    const reqs = [];
    for (let i = 0; i < 10; i++) reqs.push(env.api('createDAR', { reqType: 'NEW', title: 'งานพร้อมกัน ' + i, type: 'FM', dept: 'PR', reason: 'x', file: pdf('p' + i) }, head));
    const res = await Promise.all(reqs);
    const nos = res.map((r) => ok(r).darNo);
    assert.strictEqual(new Set(nos).size, 10);
    const rows = env.g.books.CORE.DARs.filter((r) => /งานพร้อมกัน/.test(r[5] || ''));
    assert.strictEqual(rows.length, 10);
    assert(target);
  });

  await test('reload picks up rows added directly in Sheets', async () => {
    env.g.books.CORE.Departments.push(['QA', 'ประกันคุณภาพ', 'QA']);
    env.store.cfg.reloadMinutes = 0;
    const b = ok(await env.api('bootstrap', {}, admin));
    env.store.cfg.reloadMinutes = 5;
    assert(b.departments.some((d) => d.code === 'QA'));
  });

  await test('import master list via API writes per-row result', async () => {
    const sh = env.g.books.CORE.Import_MasterList;
    sh.push(['PD-MG-01', 'การควบคุมเอกสาร', 'PD', 'MG', '08', '01/06/2568', '', '', 'C', '', 'MG,PR', '●', '']);
    sh.push(['WI-XX-01', 'แผนกไม่มี', 'WI', 'XX', '00', '2025-06-01', '', '', '', '', '', '', '']);
    assert(/เฉพาะผู้ควบคุม/.test((await env.api('importMasterList', {}, head)).error));
    const r = ok(await env.api('importMasterList', {}, admin));
    assert.strictEqual(r.imported, 1); assert.strictEqual(r.failed, 1);
    assert.strictEqual(sh[1][12], 'OK');
    assert(/แผนก/.test(sh[2][12]));
    const docs = ok(await env.api('listDocuments', {}, admin));
    const pd = docs.find((d) => d.docNo === 'PD-MG-01');
    assert.strictEqual(pd.effectiveDate, '2025-06-01');
    assert.strictEqual(pd.nextReviewDate, '2030-06-01');
    assert.strictEqual(ok(await env.api('importMasterList', {}, admin)).imported, 0, 'rows marked OK are skipped');
  });

  await test('scheduled tasks need the key; nightly backs up and clears expired sessions', async () => {
    const post = (name, key) => fetch(env.base + '/tasks/' + name, { method: 'POST', headers: key ? { 'X-Task-Key': key } : {} });
    assert.strictEqual((await post('daily')).status, 403);
    assert.strictEqual((await post('daily', 'wrong')).status, 403);
    const d = await (await post('daily', 'secret-key')).json();
    assert(d.ok);
    env.g.books.CORE.Sessions.push(['old', 'u', '2020-01-01T00:00:00.000Z']);
    const n = await (await post('nightly', 'secret-key')).json();
    assert(n.ok && n.data.removedSessions >= 1, JSON.stringify(n));
    assert.strictEqual(Object.values(env.g.files).filter((f) => /^Backup /.test(f.name || '')).length, 2);
    ok(await env.api('me', {}, admin)); // session ที่ยังไม่หมดอายุยังใช้ได้
  });

  await test('page served with security headers; schema re-run adds missing column only', async () => {
    const r = await fetch(env.base + '/');
    assert.strictEqual(r.status, 200);
    assert(/frame-ancestors 'none'/.test(r.headers.get('content-security-policy')));
    assert(/MODE: 'http'/.test(await r.text()));
    const H = env.g.books.CORE.Documents[0];
    const i = H.indexOf('source'); H.splice(i, 1); // จำลองฐานข้อมูลรุ่นเก่า
    const rowsBefore = env.g.books.CORE.Documents.length;
    const notes = await env.store.ensureSchema();
    assert(notes.some((x) => /source/.test(x)));
    assert.strictEqual(env.g.books.CORE.Documents.length, rowsBefore);
    assert.strictEqual(env.g.books.CORE.Users.filter((u) => u[1] === 'admin').length, 1, 'no second admin');
  });

  env.server.close();
  console.log('\n' + passed + ' server tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
