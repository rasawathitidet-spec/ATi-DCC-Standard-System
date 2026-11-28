/**
 * ATi-DCC — ที่เก็บข้อมูลบน Google Sheets สำหรับ Cloud Run
 *
 * หลักการ
 * - โหลดทุกตารางจาก Sheets ขึ้นหน่วยความจำ (อ่านเร็ว) และโหลดใหม่ทุก RELOAD_MINUTES เพื่อรับการแก้ไขจากภายนอก
 * - ตรรกะทั้งหมดอยู่ใน src/core.js (ตัวเดียวกับเดโม) — ไฟล์นี้ทำหน้าที่เป็น adapter `db`
 * - คำขอที่เขียนข้อมูลทำทีละคำขอ (mutex) แล้วบันทึกลง Sheets ครั้งเดียวต่อไฟล์ ด้วย valueInputOption RAW
 *   (ทุกค่าเป็นข้อความ: Rev. 00 ไม่กลายเป็น 0 และข้อความที่ขึ้นต้นด้วย = ไม่กลายเป็นสูตร)
 * - ถ้าบันทึกไม่สำเร็จ โหลดข้อมูลจาก Sheets ใหม่ทั้งหมด (Sheets คือข้อมูลจริงเสมอ) และลบไฟล์ที่อัปโหลดค้าง
 * - ต้องรัน Cloud Run แบบ max-instances = 1 เพื่อให้มีผู้เขียนเพียงรายเดียว
 */
'use strict';
const crypto = require('crypto');
const DCC = require('../src/core.js');

const LOG_TABLES = new Set(['Logs']);
const IMPORT_SHEET = 'Import_MasterList';
const IMPORT_HEAD = ['docNo', 'title', 'type', 'dept', 'currentRev', 'effectiveDate', 'owner', 'reviewYears',
  'confidentiality', 'source', 'distributeTo', 'symbol', 'result'];

/** ค่าเริ่มต้นตามนโยบาย ATi (พ.ย. 2569) — แก้ได้ในหน้า ตั้งค่าระบบ > ประเภทเอกสาร */
const SEED_DOC_TYPES = [
  ['QM', 'คู่มือคุณภาพ', 'Quality Manual', 60, 5, 'qmr', 'md'],
  ['PD', 'ระเบียบปฏิบัติงาน', 'Procedure', 60, 3, 'qmr', 'qmr'],
  ['WI', 'วิธีปฏิบัติงาน', 'Work Instruction', 60, 3, 'reviewer', 'manager'],
  ['EX', 'เอกสารภายนอก', 'External Document', 60, 3, 'admin', 'qmr'],
  ['FM', 'แบบฟอร์ม', 'Form', 0, 3, 'reviewer', 'manager'],
  ['SD', 'เอกสารสนับสนุน', 'Supporting Document', 0, 3, 'admin', 'qmr']
];
const SEED_DEPTS = [['MG', 'บริหาร / ระบบคุณภาพ', 'Management'], ['EN', 'วิศวกรรม', 'Engineering']];

function colName(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function str(v) { return v === null || v === undefined ? '' : String(v); }
function todayIn(tz) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
function stampIn(tz) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}${g('minute')}`;
}
function randomPin() { return String(crypto.randomInt(0, 1e6)).padStart(6, '0'); }

class Store {
  /**
   * @param google  ตัวเชื่อมจาก google.js (หรือตัวจำลองในชุดทดสอบ)
   * @param cfg     { coreSheetId, logSheetId, filesFolderId, obsoleteFolderId, backupFolderId, appUrl, tz,
   *                  remindDays, sessionHours, reloadMinutes, maxFileMb, keepBackupDays, adminPin }
   * @param mailer  { send({to, subject, html}) }
   */
  constructor(google, cfg, mailer) {
    this.g = google;
    this.cfg = Object.assign({ tz: 'Asia/Bangkok', remindDays: 30, sessionHours: 12, reloadMinutes: 5, maxFileMb: 15, keepBackupDays: 30 }, cfg);
    this.mailer = mailer || { send: async () => {} };
    this.tables = {};
    this.loadedAt = 0;
    this.queue = Promise.resolve();
    this.log = (m) => console.log('[ati-dcc] ' + m);
  }

  bookOf(t) { return LOG_TABLES.has(t) ? this.cfg.logSheetId : this.cfg.coreSheetId; }

  /** ทำงานทีละรายการ (คำขอที่เขียนข้อมูล, โหลดใหม่, งานกลางคืน) */
  exclusive(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  // ------------------------------------------------------------ schema & load
  /** สร้างแท็บ/หัวคอลัมน์ที่ขาด (ไม่ลบข้อมูลเดิม) และใส่ข้อมูลตั้งต้นถ้าฐานข้อมูลว่าง */
  async ensureSchema() {
    const notes = [];
    const byBook = {};
    Object.keys(DCC.TABLES).forEach((t) => { (byBook[this.bookOf(t)] = byBook[this.bookOf(t)] || {})[t] = DCC.TABLES[t]; });
    byBook[this.cfg.coreSheetId][IMPORT_SHEET] = IMPORT_HEAD;
    for (const book of Object.keys(byBook)) {
      const want = byBook[book];
      const have = await this.g.listSheets(book);
      const missing = Object.keys(want).filter((t) => have.indexOf(t) < 0);
      if (missing.length) { await this.g.addSheets(book, missing); notes.push('สร้างแท็บ ' + missing.join(', ')); }
      const data = await this.g.readSheets(book, Object.keys(want));
      const writes = [];
      Object.keys(want).forEach((t) => {
        const head = ((data[t] || [])[0] || []).map(str).filter(Boolean);
        const add = want[t].filter((c) => head.indexOf(c) < 0);
        if (add.length) {
          writes.push({ range: `'${t}'!${colName(head.length + 1)}1`, values: [add] });
          if (head.length) notes.push(`แท็บ ${t}: เพิ่มคอลัมน์ ${add.join(', ')}`);
        }
      });
      await this.g.writeRanges(book, writes);
    }
    await this.load();
    await this.exclusive(async () => {
      const tx = this.tx();
      if (!tx.all('DocTypes').length) {
        SEED_DOC_TYPES.forEach((r) => tx.insert('DocTypes', { code: r[0], nameTh: r[1], nameEn: r[2], reviewMonths: r[3], retentionYears: r[4], reviewerRole: r[5], approverRole: r[6] }));
        notes.push('สร้างประเภทเอกสารตามนโยบาย ATi');
      }
      if (!tx.all('Departments').length) {
        SEED_DEPTS.forEach((r) => tx.insert('Departments', { code: r[0], nameTh: r[1], nameEn: r[2] }));
        notes.push('สร้างแผนกเริ่มต้น MG, EN');
      }
      if (!tx.all('Users').length) {
        const pin = this.cfg.adminPin || randomPin();
        tx.insert('Users', { id: tx.uuid(), empCode: 'admin', name: 'ผู้ดูแลระบบ DCC', email: '', dept: 'MG', role: 'admin', pinHash: tx.hash('admin:' + pin), active: 'Y', createdAt: new Date().toISOString() });
        notes.push(this.cfg.adminPin ? 'สร้างบัญชี admin (PIN ตาม ADMIN_PIN)' : 'สร้างบัญชี admin — PIN เริ่มต้น: ' + pin + ' (เข้าระบบแล้วเปลี่ยนทันที)');
      }
      await this.commit(tx);
    });
    notes.forEach((n) => this.log(n));
    return notes;
  }

  async load() {
    const byBook = {};
    Object.keys(DCC.TABLES).forEach((t) => { (byBook[this.bookOf(t)] = byBook[this.bookOf(t)] || []).push(t); });
    const tables = {};
    for (const book of Object.keys(byBook)) {
      const data = await this.g.readSheets(book, byBook[book]);
      byBook[book].forEach((t) => {
        const values = data[t] || [];
        const head = (values[0] || []).map(str);
        const rows = [], rowNums = [];
        for (let i = 1; i < values.length; i++) {
          const r = values[i] || [];
          const o = {}; let empty = true;
          head.forEach((h, c) => { if (!h) return; const v = str(r[c]); if (v !== '') empty = false; o[h] = v; });
          if (empty) continue;
          rows.push(o); rowNums.push(i + 1);
        }
        tables[t] = { book, head, rows, rowNums, nextRow: Math.max(values.length, 1) + 1 };
      });
    }
    this.tables = tables;
    this.loadedAt = Date.now();
  }

  async ensureFresh() {
    if (Date.now() - this.loadedAt > this.cfg.reloadMinutes * 60000) {
      await this.exclusive(async () => { if (Date.now() - this.loadedAt > this.cfg.reloadMinutes * 60000) await this.load(); });
    }
  }

  // ------------------------------------------------------------ db adapter (ต่อหนึ่งคำขอ)
  tx() {
    const self = this, cfg = this.cfg;
    const t = {
      ops: [], mails: [], uploads: [], renames: [], moves: [], prefetch: {},
      remindDays: cfg.remindDays, sessionHours: cfg.sessionHours,
      all(name) { const T = self.tables[name]; return T ? T.rows.map((r) => Object.assign({}, r)) : []; },
      insert(name, obj) {
        const T = self.tables[name];
        if (!T) throw new Error('ไม่พบตาราง ' + name);
        const o = {}; T.head.forEach((h) => { if (h) o[h] = str(obj[h]); });
        const rowNum = T.nextRow++;
        T.rows.push(o); T.rowNums.push(rowNum);
        t.ops.push({ book: T.book, range: `'${name}'!A${rowNum}`, values: [T.head.map((h) => (h ? o[h] : ''))] });
      },
      update(name, key, val, patch) {
        const T = self.tables[name];
        if (!T) return;
        const i = T.rows.findIndex((r) => String(r[key]) === String(val));
        if (i < 0) return;
        const r = T.rows[i];
        Object.keys(patch).forEach((k) => { if (T.head.indexOf(k) >= 0) r[k] = str(patch[k]); });
        const n = T.rowNums[i];
        t.ops.push({ book: T.book, range: `'${name}'!A${n}:${colName(T.head.length)}${n}`, values: [T.head.map((h) => (h ? r[h] : ''))] });
      },
      hash: (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex'),
      uuid: () => crypto.randomUUID(),
      now: () => new Date(),
      today: () => todayIn(cfg.tz),
      saveFile(name, mime, data) {
        const u = t.uploads.find((x) => x.data === data && !x.used);
        if (!u) throw new Error('ไฟล์ยังไม่ได้อัปโหลด');
        u.used = true;
        t.renames.push({ id: u.id, name });
        return { id: u.id, url: u.url };
      },
      readFile(id) { return t.prefetch[id] || null; },
      archiveFile(id) { if (cfg.obsoleteFolderId) t.moves.push(id); },
      notify(emails, subject, html) { t.mails.push({ to: emails, subject, html }); },
      linkTo(p) { return cfg.appUrl ? cfg.appUrl.replace(/\/$/, '') + '/' + String(p) : ''; }
    };
    return t;
  }

  async commit(tx) {
    const byBook = {};
    tx.ops.forEach((o) => { (byBook[o.book] = byBook[o.book] || []).push({ range: o.range, values: o.values }); });
    for (const book of Object.keys(byBook)) await this.g.writeRanges(book, byBook[book]);
    tx.ops = [];
  }

  async afterCommit(tx) {
    for (const r of tx.renames) { try { await this.g.renameFile(r.id, r.name); } catch (e) { this.log('rename failed ' + e.message); } }
    for (const id of tx.moves) { try { await this.g.moveFile(id, this.cfg.obsoleteFolderId); } catch (e) { this.log('archive failed ' + e.message); } }
    for (const m of tx.mails) {
      this.mailer.send(m).catch((e) => this.log('email failed: ' + e.message));
    }
  }

  async discardUploads(tx) {
    for (const u of tx.uploads) { try { await this.g.trashFile(u.id); } catch (e) { /* ignore */ } }
  }

  fileReferenced(id) {
    return ['Documents', 'Revisions', 'DARs'].some((t) => (this.tables[t] ? this.tables[t].rows.some((r) => r.fileId === id) : false));
  }

  // ------------------------------------------------------------ requests
  async handle(req) {
    req = req || {};
    await this.ensureFresh();
    if (DCC.isRead(req.action)) {
      const tx = this.tx();
      const id = req.action === 'getFile' && req.payload ? String(req.payload.fileId || '') : '';
      if (id && this.fileReferenced(id)) {
        try {
          const f = await this.g.downloadFile(id);
          tx.prefetch[id] = { name: f.name, mime: f.mime, data: f.buffer.toString('base64') };
        } catch (e) { this.log('download failed ' + e.message); }
      }
      return DCC.handle(req, tx);
    }
    return this.exclusive(async () => {
      const tx = this.tx();
      const p = req.payload || {};
      if (p.file && p.file.data) {
        const buf = Buffer.from(String(p.file.data), 'base64');
        if (buf.length > this.cfg.maxFileMb * 1048576) return { ok: false, error: 'ไฟล์ใหญ่เกิน ' + this.cfg.maxFileMb + ' MB' };
        if (!this.cfg.filesFolderId) return { ok: false, error: 'ยังไม่ได้ตั้งค่าโฟลเดอร์เก็บไฟล์ (FILES_FOLDER_ID)' };
        const name = 'upload_' + Date.now() + '_' + String(p.file.name || 'document').replace(/[\\/]/g, '_');
        const up = await this.g.uploadFile(this.cfg.filesFolderId, name, p.file.mime || 'application/octet-stream', buf);
        tx.uploads.push({ data: p.file.data, id: up.id, url: up.url });
      }
      const res = DCC.handle(req, tx);
      if (!res.ok) {
        if (tx.ops.length) await this.load(); // ย้อนหน่วยความจำให้ตรงกับ Sheets
        await this.discardUploads(tx);
        return res;
      }
      try {
        await this.commit(tx);
      } catch (e) {
        this.log('commit failed: ' + e.message);
        await this.load();
        await this.discardUploads(tx);
        return { ok: false, error: 'บันทึกลง Google Sheets ไม่สำเร็จ กรุณาลองใหม่ (' + e.message + ')' };
      }
      await this.discardUploads({ uploads: tx.uploads.filter((u) => !u.used) });
      await this.afterCommit(tx);
      return res;
    });
  }

  /** ตรวจ token แล้วคืนข้อมูลผู้ใช้ (ใช้กับคำสั่งพิเศษนอก Core) */
  whoami(token) {
    const r = DCC.handle({ action: 'me', token }, this.tx());
    return r.ok ? r.data : null;
  }

  // ------------------------------------------------------------ import master list (FM-MG-03)
  async importMasterList(actorEmpCode) {
    return this.exclusive(async () => {
      const book = this.cfg.coreSheetId;
      const values = (await this.g.readSheets(book, [IMPORT_SHEET]))[IMPORT_SHEET] || [];
      const head = (values[0] || []).map(str);
      const resCol = head.indexOf('result');
      if (resCol < 0) return { imported: 0, failed: 0, errors: ['แท็บ Import_MasterList ไม่มีคอลัมน์ result'] };
      const tx = this.tx();
      const results = [];
      let ok = 0, failed = 0;
      const errors = [];
      for (let i = 1; i < values.length; i++) {
        const row = {};
        head.forEach((h, c) => { row[h] = str((values[i] || [])[c]).trim(); });
        if (!row.docNo || row.result === 'OK') continue;
        if (row.reviewYears !== '' && row.reviewYears !== undefined) row.reviewMonths = String(Number(row.reviewYears) * 12);
        const r = DCC.importDocuments(tx, [row], actorEmpCode);
        const msg = r.imported ? 'OK' : r.errors[0].replace(/^แถว \d+ \([^)]*\): /, '');
        if (r.imported) ok++; else { failed++; errors.push(row.docNo + ': ' + msg); }
        results.push({ range: `'${IMPORT_SHEET}'!${colName(resCol + 1)}${i + 1}`, values: [[msg]] });
      }
      try {
        await this.commit(tx);
        await this.g.writeRanges(book, results);
      } catch (e) {
        await this.load();
        throw e;
      }
      return { imported: ok, failed, errors };
    });
  }

  // ------------------------------------------------------------ scheduled tasks
  async runDaily() {
    await this.ensureFresh();
    return this.exclusive(async () => {
      const tx = this.tx();
      const res = DCC.runReminders(tx);
      await this.commit(tx);
      await this.afterCommit(tx);
      return Object.assign({ emails: tx.mails.length }, res);
    });
  }

  async runNightly() {
    return this.exclusive(async () => {
      const out = {};
      // สำรองฐานข้อมูล
      if (this.cfg.backupFolderId) {
        const stamp = stampIn(this.cfg.tz);
        await this.g.copyFile(this.cfg.coreSheetId, this.cfg.backupFolderId, 'Backup ' + stamp + ' — Core');
        await this.g.copyFile(this.cfg.logSheetId, this.cfg.backupFolderId, 'Backup ' + stamp + ' — Logs');
        const cutoff = Date.now() - this.cfg.keepBackupDays * 864e5;
        const old = (await this.g.listFiles(this.cfg.backupFolderId)).filter((f) => /^Backup /.test(f.name) && Date.parse(f.createdTime) < cutoff);
        for (const f of old) await this.g.trashFile(f.id);
        out.backup = stamp; out.removedBackups = old.length;
      }
      // ล้าง session หมดอายุ
      await this.load();
      const T = this.tables.Sessions, now = new Date();
      const keep = T.rows.filter((r) => r.token && new Date(r.expires) > now);
      const removed = T.rows.length - keep.length;
      if (removed) {
        await this.g.clearRange(this.cfg.coreSheetId, `'Sessions'!A2:${colName(T.head.length)}`);
        if (keep.length) await this.g.writeRanges(this.cfg.coreSheetId, [{ range: "'Sessions'!A2", values: keep.map((r) => T.head.map((h) => (h ? r[h] : ''))) }]);
        await this.load();
      }
      out.removedSessions = removed;
      return out;
    });
  }
}

module.exports = { Store, IMPORT_SHEET, IMPORT_HEAD, colName };
