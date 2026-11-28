/**
 * ATi-DCC & Standard System — Core business logic
 * โมดูล DCC (ISO 9001 ข้อ 7.5 — Documented information) — Phase 1
 *
 * ไฟล์นี้ใช้ร่วมกัน 2 ที่:
 *   1) หน้าเว็บโหมดเดโม (เก็บข้อมูลใน localStorage)
 *   2) Google Apps Script (Core.gs — เก็บข้อมูลใน Google Sheets)
 * ห้ามใช้ window / document / SpreadsheetApp ในไฟล์นี้ — ทุกอย่างผ่าน adapter `db`
 *
 * db adapter ต้องมี:
 *   all(table) -> array of row objects (ค่าทุกช่องเป็น string)
 *   insert(table, obj)
 *   update(table, keyField, keyValue, patch)
 *   hash(str) -> hex SHA-256
 *   uuid() -> string
 *   now() -> Date
 *   today() -> 'YYYY-MM-DD' (เวลาไทย)
 *   saveFile(name, mime, base64) -> {id, url}        (optional)
 *   readFile(fileId) -> {name, mime, data(base64)}    (optional)
 *   archiveFile(fileId)                               (optional: ย้ายไฟล์ Rev. เก่าไปโฟลเดอร์ Obsolete)
 *   notify(emails[], subject, htmlBody)               (optional)
 *   linkTo(path) -> url                               (optional: ลิงก์ในอีเมล)
 *   sessionHours, remindDays                          (optional settings)
 */
var DCC = (function () {
  'use strict';

  var VERSION = '1.2.0';

  var TABLES = {
    Users: ['id', 'username', 'name', 'email', 'dept', 'role', 'empCode', 'passwordHash', 'salt', 'forceChange', 'active', 'createdAt'],
    Departments: ['code', 'nameTh', 'nameEn'],
    DocTypes: ['code', 'nameTh', 'nameEn', 'reviewMonths', 'retentionYears', 'reviewerRole', 'approverRole'],
    Documents: ['id', 'docNo', 'title', 'type', 'dept', 'owner', 'currentRev', 'status', 'effectiveDate',
      'reviewMonths', 'nextReviewDate', 'retentionYears', 'obsoleteDate', 'confidentiality', 'source',
      'fileUrl', 'fileId', 'createdAt', 'updatedAt'],
    Revisions: ['id', 'docId', 'docNo', 'rev', 'effectiveDate', 'changeDesc', 'darNo', 'fileUrl', 'fileId',
      'status', 'approvedBy', 'obsoleteDate', 'createdAt'],
    DARs: ['id', 'darNo', 'reqType', 'docId', 'docNo', 'title', 'type', 'dept', 'reason', 'changeDesc',
      'effectiveDate', 'distributeTo', 'confidentiality', 'trainingRequired', 'requester', 'requesterName', 'requestDate', 'status',
      'reviewer', 'reviewDate', 'reviewComment', 'approver', 'approveDate', 'approveComment', 'releasedDate',
      'resultRev', 'fileUrl', 'fileId', 'updatedAt'],
    Distribution: ['id', 'docId', 'docNo', 'rev', 'copyNo', 'dept', 'holder', 'symbol', 'copyType', 'issuedDate', 'issuedBy',
      'status', 'recalledDate', 'recalledBy', 'note'],
    DocReviews: ['id', 'docId', 'docNo', 'rev', 'reviewDate', 'result', 'note', 'reviewer', 'nextReviewDate', 'createdAt'],
    TrainingTasks: ['id', 'darId', 'darNo', 'docNo', 'rev', 'dept', 'status', 'completedDate', 'completedBy', 'ref', 'note', 'createdAt'],
    Logs: ['ts', 'user', 'action', 'ref', 'detail'],
    Sessions: ['token', 'userId', 'expires']
  };

  var ROLES = {
    admin: 'DCC (ผู้ควบคุมเอกสาร)',
    qmr: 'QMR / MR',
    md: 'ผู้บริหาร (MD)',
    manager: 'ผู้จัดการแผนก',
    reviewer: 'หัวหน้าส่วน / หัวหน้าแผนก',
    user: 'ผู้ใช้งานทั่วไป'
  };

  /** ผู้ทำหน้าที่ในแต่ละขั้น (ตั้งต่อประเภทเอกสารที่ DocTypes.reviewerRole / approverRole) */
  var STEP_ROLES = {
    reviewer: 'หัวหน้าส่วน (แผนกเจ้าของ)',
    manager: 'ผู้จัดการแผนกเจ้าของ',
    admin: 'DCC',
    qmr: 'QMR',
    md: 'ผู้บริหาร (MD)'
  };

  var CONF = { A: 'A — ลับมาก', B: 'B — ใช้ภายใน', C: 'C — เปิดเผยได้' };
  var SYMBOLS = ['●', '◐', '-'];
  var CYCLES = [0, 12, 24, 36, 48, 60];

  var SESSION_SECONDS = 6 * 60 * 60; // 6 ชั่วโมง ต่ออายุทุกครั้งที่ใช้งาน (เหมือนระบบ Training)
  var READ_ACTIONS = ['ping', 'me', 'bootstrap', 'listEmployees', 'dashboard', 'listDocuments', 'getDocument', 'listDARs',
    'getDAR', 'listDistribution', 'listLogs', 'listTraining', 'getFile'];

  // ---------------------------------------------------------------- helpers
  function UserError(msg) { var e = new Error(msg); e.userError = true; return e; }
  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function str(v) { return v == null ? '' : String(v).trim(); }
  function required(v, label) { v = str(v); if (!v) throw UserError('กรุณาระบุ' + label); return v; }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function addMonths(dateStr, m) {
    if (!dateStr) return '';
    var p = String(dateStr).slice(0, 10).split('-').map(Number);
    var tm = p[1] - 1 + Number(m || 0);
    var d = new Date(Date.UTC(p[0], tm, p[2]));
    if (d.getUTCMonth() !== ((tm % 12) + 12) % 12) d = new Date(Date.UTC(p[0], tm + 1, 0));
    return iso(d);
  }
  function daysBetween(fromStr, toStr) {
    var a = String(fromStr).slice(0, 10).split('-').map(Number);
    var b = String(toStr).slice(0, 10).split('-').map(Number);
    return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
  }
  function find(db, t, f, v) {
    var rows = db.all(t);
    for (var i = 0; i < rows.length; i++) if (String(rows[i][f]) === String(v)) return rows[i];
    return null;
  }
  function where(db, t, fn) { return db.all(t).filter(fn); }
  function unique(arr) { var o = {}, r = []; arr.forEach(function (x) { if (x && !o[x]) { o[x] = 1; r.push(x); } }); return r; }
  function splitList(s) { return unique(String(s || '').split(',').map(function (x) { return x.trim(); })); }
  function listParam(v) { return splitList(Array.isArray(v) ? v.join(',') : v); }
  function copy(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }
  function nowIso(db) { return db.now().toISOString(); }
  function nextRev(rev) { var n = parseInt(rev, 10); return pad(isNaN(n) ? 0 : n + 1, 2); }
  function remindDays(db) { return Number(db.remindDays || 30); }

  /** รอบทบทวน (เดือน): 0 = ไม่กำหนดรอบ (ทบทวนเมื่อจำเป็น), 12–60 = 1–5 ปี */
  function cycle(v, fallback) {
    var s = str(v);
    var n = s === '' ? Number(fallback) : Number(s);
    if (isNaN(n)) n = 0;
    if (CYCLES.indexOf(n) < 0) throw UserError('รอบทบทวนต้องเป็น "ไม่กำหนด" หรือ 1–5 ปี');
    return n;
  }
  function nextReview(fromDate, months) { return Number(months) > 0 ? addMonths(fromDate, Number(months)) : ''; }
  /** วันที่รูปแบบ YYYY-MM-DD (ค.ศ.) — รับ พ.ศ. หรือ วว/ดด/ปปปป แล้วแปลงให้ */
  function isoDate(v, label) {
    var s = str(v), m;
    if ((m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s))) s = m[3] + '-' + pad(m[2], 2) + '-' + pad(m[1], 2);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw UserError(label + 'ต้องเป็นรูปแบบ ปปปป-ดด-วว');
    var y = Number(s.slice(0, 4));
    if (y > 2400) s = (y - 543) + s.slice(4);
    var mo = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
    if (mo < 1 || mo > 12 || d < 1 || d > 31) throw UserError(label + 'ไม่ถูกต้อง');
    return s;
  }
  function conf(v, fallback) {
    var c = str(v).toUpperCase() || fallback || 'B';
    if (!CONF[c]) throw UserError('ชั้นความลับต้องเป็น A, B หรือ C');
    return c;
  }

  function roleOf(u) { return u.role === 'approver' ? 'qmr' : u.role; } // รองรับข้อมูลเดโมรุ่นเก่า
  function publicUser(u) {
    return { id: u.id, username: u.username, name: u.name, email: u.email, dept: u.dept, role: roleOf(u), empCode: u.empCode || '', active: u.active, forcePasswordChange: u.forceChange === 'Y' };
  }
  function isAdmin(u) { return roleOf(u) === 'admin'; }
  function isTop(u) { var r = roleOf(u); return r === 'admin' || r === 'qmr' || r === 'md'; }
  function isDeptHead(u, dept) { var r = roleOf(u); return (r === 'reviewer' || r === 'manager') && u.dept === dept; }
  function canReview(u, dept) { return isAdmin(u) || isDeptHead(u, dept); }
  function canSeeObsolete(u) { return isTop(u); }
  function needAdmin(ctx) { if (!isAdmin(ctx.user)) throw UserError('เฉพาะผู้ควบคุมเอกสาร (DCC) เท่านั้น'); }

  function log(ctx, action, ref, detail) {
    ctx.db.insert('Logs', { ts: nowIso(ctx.db), user: ctx.user ? ctx.user.username : '', action: action, ref: ref || '', detail: detail || '' });
  }

  function usersBy(db, fn) { return where(db, 'Users', function (u) { return u.active !== 'N' && fn(u); }); }
  function admins(db) { return usersBy(db, isAdmin); }
  function notify(ctx, users, subject, lines, linkPath) {
    var db = ctx.db;
    if (!db.notify) return;
    var emails = unique(users.map(function (u) { return u.email; }));
    if (!emails.length) return;
    var url = linkPath ? (db.linkTo ? db.linkTo(linkPath) : (db.appUrl ? db.appUrl + linkPath : '')) : '';
    var link = url ? '<p><a href="' + url + '">เปิดในระบบ ATi-DCC</a></p>' : '';
    var body = '<div style="font-family:Tahoma,sans-serif;font-size:14px">' +
      lines.map(function (l) { return '<p>' + l + '</p>'; }).join('') + link +
      '<p style="color:#888;font-size:12px">อีเมลอัตโนมัติจากระบบ ATi-DCC &amp; Standard System</p></div>';
    try { db.notify(emails, '[ATi-DCC] ' + subject, body); } catch (e) { /* อีเมลล้มเหลวไม่ให้กระทบงานหลัก */ }
  }

  // ---------------------------------------------------------------- approval authority per document type
  function docTypeOf(db, code) { return find(db, 'DocTypes', 'code', code); }
  function stepsOf(db, type) {
    var dt = docTypeOf(db, type) || {};
    return { review: STEP_ROLES[dt.reviewerRole] ? dt.reviewerRole : 'reviewer', approve: STEP_ROLES[dt.approverRole] ? dt.approverRole : 'qmr' };
  }
  function hasStep(u, step, dept) {
    var r = roleOf(u);
    if (step === 'reviewer') return (r === 'reviewer' || r === 'manager') && u.dept === dept;
    if (step === 'manager') return r === 'manager' && u.dept === dept;
    return r === step;
  }
  function holders(db, step, dept) { return usersBy(db, function (u) { return hasStep(u, step, dept); }); }
  /** ทำขั้นนั้นได้ถ้าถือบทบาทนั้น — ถ้ายังไม่มีใครถือบทบาท DCC ทำแทนได้ (กันงานค้าง) */
  function canStep(db, u, step, dept) { return hasStep(u, step, dept) || (isAdmin(u) && !holders(db, step, dept).length); }
  function stepUsers(db, step, dept) { var h = holders(db, step, dept); return h.length ? h : admins(db); }

  function darFlags(db, u, d) {
    var st = stepsOf(db, d.type);
    return {
      canReview: d.status === 'PENDING_REVIEW' && canStep(db, u, st.review, d.dept),
      canApprove: d.status === 'PENDING_APPROVAL' && canStep(db, u, st.approve, d.dept)
    };
  }
  function isOpenDar(d) { return d.status === 'PENDING_REVIEW' || d.status === 'PENDING_APPROVAL' || d.status === 'PENDING_TRAINING'; }

  // ---------------------------------------------------------------- confidentiality / file access
  function holdsCopy(db, doc, dept) {
    return where(db, 'Distribution', function (x) { return x.docId === doc.id && x.dept === dept && x.status === 'ISSUED'; }).length > 0;
  }
  /** A = ผู้บริหาร/DCC/หัวหน้าแผนกเจ้าของ · B = + พนักงานแผนกเจ้าของและแผนกที่ถือสำเนา · C = ทุกคน */
  function canSeeConf(db, u, doc) {
    var c = doc.confidentiality || 'B';
    if (isTop(u) || c === 'C') return true;
    if (c === 'A') return isDeptHead(u, doc.dept);
    return u.dept === doc.dept || holdsCopy(db, doc, u.dept);
  }
  function canOpenDocFile(db, u, doc, current) {
    if (!canSeeConf(db, u, doc)) return false;
    if (!(doc.status === 'ACTIVE' && current) && !canSeeObsolete(u)) return false;
    return true;
  }
  function stripFile(o) { o.fileUrl = ''; o.fileId = ''; o.fileLocked = true; return o; }

  function saveUpload(ctx, file, prefix) {
    if (!file || !file.data) return { id: '', url: '' };
    if (!ctx.db.saveFile) throw UserError('ระบบยังไม่ได้ตั้งค่าที่เก็บไฟล์');
    var name = (prefix ? prefix + '_' : '') + str(file.name || 'document');
    return ctx.db.saveFile(name, file.mime || 'application/octet-stream', file.data);
  }

  // ---------------------------------------------------------------- auth (ชื่อผู้ใช้ + รหัสผ่าน แบบเดียวกับระบบ ATi Training)
  function checkPassword(pw) {
    pw = String(pw || '');
    if (pw.length < 8) return 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร';
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'รหัสผ่านต้องมีทั้งตัวอักษรและตัวเลข';
    return '';
  }
  function hashPw(db, pw, salt) { return db.hash(String(pw == null ? '' : pw) + String(salt == null ? '' : salt)); }
  function findByUsername(db, name) {
    name = str(name).toLowerCase();
    if (!name) return null;
    return db.all('Users').filter(function (x) { return String(x.username).toLowerCase() === name; })[0] || null;
  }
  /** session: CacheService ใน Apps Script (db.sessions) หรือตาราง Sessions (เดโม) — 6 ชั่วโมงแบบต่ออายุ */
  function sessionPut(db, token, userId) {
    if (db.sessions) return db.sessions.put(token, userId, SESSION_SECONDS);
    db.insert('Sessions', { token: token, userId: userId, expires: new Date(db.now().getTime() + SESSION_SECONDS * 1000).toISOString() });
  }
  function sessionGet(db, token) {
    if (!token) return '';
    if (db.sessions) { var id = db.sessions.get(token); if (id) db.sessions.put(token, id, SESSION_SECONDS); return id || ''; }
    var s = find(db, 'Sessions', 'token', token);
    return s && new Date(s.expires) > db.now() ? s.userId : '';
  }
  function sessionEnd(db, token) {
    if (!token) return;
    if (db.sessions) return db.sessions.remove(token);
    db.update('Sessions', 'token', token, { expires: nowIso(db) });
  }
  function login(db, p) {
    var u = findByUsername(db, p.username);
    if (!u || u.active === 'N' || hashPw(db, p.password, u.salt) !== u.passwordHash) {
      var e = UserError('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'); e.loginFailed = true; throw e;
    }
    var token = db.uuid();
    sessionPut(db, token, u.id);
    log({ db: db, user: u }, 'LOGIN', u.username, '');
    return { token: token, user: publicUser(u), forcePasswordChange: u.forceChange === 'Y' };
  }
  function auth(db, token) {
    var id = sessionGet(db, token);
    if (!id) throw UserError('SESSION_EXPIRED');
    var u = find(db, 'Users', 'id', id);
    if (!u || u.active === 'N') { sessionEnd(db, token); throw UserError('SESSION_EXPIRED'); }
    return u;
  }

  // ---------------------------------------------------------------- distribution helpers
  function issueCopies(ctx, doc, depts, holder, note, symbol, copyType) {
    var db = ctx.db, out = [];
    depts.forEach(function (dept) {
      var n = where(db, 'Distribution', function (d) { return d.docId === doc.id && d.rev === doc.currentRev; }).length + 1;
      var row = {
        id: db.uuid(), docId: doc.id, docNo: doc.docNo, rev: doc.currentRev, copyNo: 'C' + pad(n, 2),
        dept: dept, holder: holder || '', symbol: symbol || '●', copyType: copyType || 'CONTROLLED',
        issuedDate: ctx.today, issuedBy: ctx.user.username,
        status: 'ISSUED', recalledDate: '', recalledBy: '', note: note || ''
      };
      db.insert('Distribution', row);
      out.push(row);
    });
    return out;
  }
  /** สำเนาควบคุมเดิมต้องเรียกคืน · สำเนาไม่ควบคุม (Uncontrolled) ไม่ต้อง */
  function flagRecall(ctx, docId) {
    var issued = where(ctx.db, 'Distribution', function (d) { return d.docId === docId && d.status === 'ISSUED' && d.copyType !== 'UNCONTROLLED'; });
    issued.forEach(function (d) { ctx.db.update('Distribution', 'id', d.id, { status: 'PENDING_RECALL' }); });
    return issued.map(function (d) { return d.dept; });
  }
  function obsoleteRevisions(ctx, docId, date) {
    where(ctx.db, 'Revisions', function (r) { return r.docId === docId && r.status === 'CURRENT'; }).forEach(function (r) {
      ctx.db.update('Revisions', 'id', r.id, { status: 'OBSOLETE', obsoleteDate: date });
      if (r.fileId && ctx.db.archiveFile) { try { ctx.db.archiveFile(r.fileId); } catch (e) { } }
    });
  }

  // ---------------------------------------------------------------- actions
  var A = {};

  A.me = function (ctx) { return publicUser(ctx.user); };

  A.logout = function (ctx, p, token) { sessionEnd(ctx.db, token); return true; };

  A.bootstrap = function (ctx) {
    var admin = isAdmin(ctx.user);
    return {
      version: VERSION,
      user: publicUser(ctx.user),
      roles: ROLES, stepRoles: STEP_ROLES, conf: CONF, symbols: SYMBOLS,
      remindDays: remindDays(ctx.db),
      today: ctx.today,
      departments: ctx.db.all('Departments').map(copy),
      docTypes: ctx.db.all('DocTypes').map(function (t) {
        var c = copy(t), st = stepsOf(ctx.db, t.code); c.reviewerRole = st.review; c.approverRole = st.approve; return c;
      }),
      users: ctx.db.all('Users').filter(function (u) { return admin || u.active !== 'N'; }).map(function (u) {
        var pu = publicUser(u); if (!admin) delete pu.email; return pu;
      })
    };
  };

  function trainingFor(db, u) {
    return where(db, 'TrainingTasks', function (t) { return t.status === 'OPEN' && (isAdmin(u) || isDeptHead(u, t.dept)); }).map(copy);
  }

  function computeSummary(db, today) {
    var rd = remindDays(db);
    var active = where(db, 'Documents', function (d) { return d.status === 'ACTIVE'; });
    var withDays = active.filter(function (d) { return d.nextReviewDate; }).map(function (d) {
      var c = copy(d); c.daysLeft = daysBetween(today, d.nextReviewDate); return c;
    });
    var overdue = withDays.filter(function (d) { return d.daysLeft < 0; }).sort(function (a, b) { return a.daysLeft - b.daysLeft; });
    var soon = withDays.filter(function (d) { return d.daysLeft >= 0 && d.daysLeft <= rd; }).sort(function (a, b) { return a.daysLeft - b.daysLeft; });
    var retentionDue = where(db, 'Documents', function (d) {
      return d.status === 'OBSOLETE' && d.obsoleteDate && addMonths(d.obsoleteDate, 12 * Number(d.retentionYears || 0)) <= today;
    }).map(function (d) { var c = copy(d); c.disposeAfter = addMonths(d.obsoleteDate, 12 * Number(d.retentionYears || 0)); return c; });
    var pendingRecall = where(db, 'Distribution', function (d) { return d.status === 'PENDING_RECALL'; }).map(copy);
    var openDars = where(db, 'DARs', function (d) { return d.status === 'PENDING_REVIEW' || d.status === 'PENDING_APPROVAL'; });
    var pendingTraining = where(db, 'DARs', function (d) { return d.status === 'PENDING_TRAINING'; });
    return { active: active, overdue: overdue, soon: soon, retentionDue: retentionDue, pendingRecall: pendingRecall, openDars: openDars, pendingTraining: pendingTraining };
  }

  A.dashboard = function (ctx) {
    var db = ctx.db, u = ctx.user;
    var s = computeSummary(db, ctx.today);
    var myActions = s.openDars.filter(function (d) { var f = darFlags(db, u, d); return f.canReview || f.canApprove; }).map(copy);
    var myOpen = s.openDars.concat(s.pendingTraining).filter(function (d) { return d.requester === u.username; }).map(copy);
    var myTraining = trainingFor(db, u);
    var byDept = {}, byType = {};
    s.active.forEach(function (d) { byDept[d.dept] = (byDept[d.dept] || 0) + 1; byType[d.type] = (byType[d.type] || 0) + 1; });
    var logs = db.all('Logs').slice(-10).reverse().map(copy);
    return {
      counts: {
        active: s.active.length, openDars: s.openDars.length, myActions: myActions.length + myTraining.length,
        soon: s.soon.length, overdue: s.overdue.length, pendingRecall: s.pendingRecall.length, retentionDue: s.retentionDue.length,
        pendingTraining: s.pendingTraining.length, myTraining: myTraining.length
      },
      myActions: myActions, myOpen: myOpen, myTraining: myTraining, soon: s.soon, overdue: s.overdue,
      retentionDue: s.retentionDue, pendingRecall: s.pendingRecall, pendingTraining: s.pendingTraining.map(copy),
      byDept: byDept, byType: byType, recent: logs
    };
  };

  A.listDocuments = function (ctx) {
    var db = ctx.db, u = ctx.user;
    return db.all('Documents').map(function (d) {
      var c = copy(d);
      if (!canOpenDocFile(db, u, d, true)) stripFile(c);
      return c;
    }).sort(function (a, b) { return a.docNo < b.docNo ? -1 : a.docNo > b.docNo ? 1 : 0; });
  };

  A.getDocument = function (ctx, p) {
    var db = ctx.db, u = ctx.user;
    var doc = find(db, 'Documents', 'id', p.id);
    if (!doc) throw UserError('ไม่พบเอกสาร');
    var d = copy(doc);
    if (!canOpenDocFile(db, u, doc, true)) stripFile(d);
    var revs = where(db, 'Revisions', function (r) { return r.docId === doc.id; }).map(function (r) {
      var c = copy(r); if (!canOpenDocFile(db, u, doc, r.status === 'CURRENT')) stripFile(c); return c;
    }).sort(function (a, b) { return Number(b.rev) - Number(a.rev); });
    var dist = where(db, 'Distribution', function (x) { return x.docId === doc.id; }).map(copy)
      .sort(function (a, b) { return Number(b.rev) - Number(a.rev) || (a.copyNo < b.copyNo ? -1 : 1); });
    var dars = where(db, 'DARs', function (x) { return x.docId === doc.id; }).map(copy).reverse();
    var reviews = where(db, 'DocReviews', function (x) { return x.docId === doc.id; }).map(copy).reverse();
    return {
      doc: d, revisions: revs, distribution: dist, dars: dars, reviews: reviews,
      perms: {
        canMarkReviewed: doc.status === 'ACTIVE' && (isAdmin(u) || doc.owner === u.username || canReview(u, doc.dept)),
        canRequest: doc.status === 'ACTIVE' && !dars.some(isOpenDar),
        isAdmin: isAdmin(u)
      }
    };
  };

  /** เปิดไฟล์ผ่านระบบ (ตรวจสิทธิ์ทุกครั้ง) — พนักงานที่ไม่มีบัญชี Google ก็เปิดได้ */
  A.getFile = function (ctx, p) {
    var db = ctx.db, u = ctx.user, id = required(p.fileId, 'ไฟล์');
    if (!db.readFile) throw UserError('ระบบยังไม่ได้ตั้งค่าที่เก็บไฟล์');
    var ok = false;
    var doc = find(db, 'Documents', 'fileId', id);
    if (doc) ok = canOpenDocFile(db, u, doc, true);
    if (!ok) {
      var r = find(db, 'Revisions', 'fileId', id);
      var rd = r && find(db, 'Documents', 'id', r.docId);
      if (rd) ok = canOpenDocFile(db, u, rd, r.status === 'CURRENT');
    }
    if (!ok) {
      var dar = find(db, 'DARs', 'fileId', id);
      if (dar) {
        var st = stepsOf(db, dar.type);
        ok = isTop(u) || dar.requester === u.username || hasStep(u, st.review, dar.dept) || hasStep(u, st.approve, dar.dept) || isDeptHead(u, dar.dept);
      }
    }
    if (!ok) throw UserError('คุณไม่มีสิทธิ์เปิดไฟล์นี้ (ตามชั้นความลับของเอกสาร)');
    var f = db.readFile(id);
    if (!f) throw UserError('ไม่พบไฟล์ในที่เก็บ');
    return f;
  };

  A.createDAR = function (ctx, p) {
    var db = ctx.db, u = ctx.user, t = str(p.reqType);
    if (['NEW', 'REVISE', 'CANCEL'].indexOf(t) < 0) throw UserError('ประเภทคำขอไม่ถูกต้อง');
    var dar = {
      id: db.uuid(), reqType: t, reason: required(p.reason, 'เหตุผลของคำขอ'), changeDesc: str(p.changeDesc),
      effectiveDate: str(p.effectiveDate) ? isoDate(p.effectiveDate, 'วันที่ต้องการให้มีผล') : '', distributeTo: listParam(p.distributeTo).join(','),
      trainingRequired: t === 'CANCEL' ? 'N' : (str(p.trainingRequired) === 'N' ? 'N' : 'Y'),
      requester: u.username, requesterName: u.name, requestDate: ctx.today, status: 'PENDING_REVIEW',
      reviewer: '', reviewDate: '', reviewComment: '', approver: '', approveDate: '', approveComment: '', releasedDate: '', resultRev: '',
      docId: '', docNo: '', fileUrl: '', fileId: '', updatedAt: nowIso(db)
    };
    if (t === 'NEW') {
      dar.title = required(p.title, 'ชื่อเอกสาร');
      dar.type = required(p.type, 'ประเภทเอกสาร');
      dar.dept = required(p.dept, 'แผนกเจ้าของเอกสาร');
      if (!docTypeOf(db, dar.type)) throw UserError('ไม่พบประเภทเอกสาร ' + dar.type);
      if (!find(db, 'Departments', 'code', dar.dept)) throw UserError('ไม่พบแผนก ' + dar.dept);
      dar.confidentiality = conf(p.confidentiality, 'B');
    } else {
      var doc = find(db, 'Documents', 'id', p.docId);
      if (!doc || doc.status !== 'ACTIVE') throw UserError('กรุณาเลือกเอกสารที่ใช้งานอยู่');
      var open = where(db, 'DARs', function (d) { return d.docId === doc.id && isOpenDar(d); });
      if (open.length) throw UserError('เอกสาร ' + doc.docNo + ' มีคำขอที่ยังไม่ปิด (' + open[0].darNo + ')');
      dar.docId = doc.id; dar.docNo = doc.docNo; dar.title = doc.title; dar.type = doc.type; dar.dept = doc.dept;
      dar.confidentiality = conf(p.confidentiality, doc.confidentiality || 'B');
    }
    if (t !== 'CANCEL' && !(p.file && p.file.data)) throw UserError('กรุณาแนบไฟล์ร่างเอกสาร');
    if (t === 'REVISE' && !dar.changeDesc) throw UserError('กรุณาระบุรายละเอียดการแก้ไข');

    var ym = ctx.today.slice(2, 4) + ctx.today.slice(5, 7);
    var prefix = 'DAR-' + ym + '-';
    var n = where(db, 'DARs', function (d) { return String(d.darNo).indexOf(prefix) === 0; }).length + 1;
    dar.darNo = prefix + pad(n, 3);
    var f = saveUpload(ctx, p.file, dar.darNo);
    dar.fileId = f.id; dar.fileUrl = f.url;
    db.insert('DARs', dar);
    log(ctx, 'DAR_CREATE', dar.darNo, (dar.docNo || dar.title) + ' (' + t + ')');
    var st = stepsOf(db, dar.type);
    notify(ctx, stepUsers(db, st.review, dar.dept), 'คำขอ ' + dar.darNo + ' รอตรวจสอบ',
      ['มีคำขอ<b>' + ({ NEW: 'ออกเอกสารใหม่', REVISE: 'แก้ไขเอกสาร', CANCEL: 'ยกเลิกเอกสาร' })[t] + '</b> รอ' + STEP_ROLES[st.review] + 'ตรวจสอบ',
        'เอกสาร: ' + (dar.docNo ? dar.docNo + ' ' : '') + dar.title, 'ผู้ขอ: ' + u.name, 'เหตุผล: ' + dar.reason], '#/dar/' + dar.id);
    return copy(dar);
  };

  A.listDARs = function (ctx) {
    var u = ctx.user, db = ctx.db;
    var tasks = trainingFor(db, u);
    return db.all('DARs').map(function (d) {
      var c = copy(d), f = darFlags(db, u, d);
      c.canAct = f.canReview || f.canApprove || tasks.some(function (t) { return t.darId === d.id; });
      return c;
    }).reverse();
  };

  A.getDAR = function (ctx, p) {
    var db = ctx.db, u = ctx.user;
    var d = find(db, 'DARs', 'id', p.id);
    if (!d) throw UserError('ไม่พบคำขอ');
    var c = copy(d), f = darFlags(db, u, d), st = stepsOf(db, d.type);
    c.canReview = f.canReview; c.canApprove = f.canApprove;
    c.reviewStep = st.review; c.approveStep = st.approve;
    c.training = where(db, 'TrainingTasks', function (t) { return t.darId === d.id; }).map(function (t) {
      var x = copy(t); x.canComplete = t.status === 'OPEN' && (isAdmin(u) || isDeptHead(u, t.dept)); return x;
    });
    return c;
  };

  A.reviewDAR = function (ctx, p) {
    var db = ctx.db, u = ctx.user;
    var d = find(db, 'DARs', 'id', p.id);
    if (!d || d.status !== 'PENDING_REVIEW') throw UserError('คำขอนี้ไม่อยู่ในขั้นตอนตรวจสอบ');
    var st = stepsOf(db, d.type);
    if (!canStep(db, u, st.review, d.dept)) throw UserError('ขั้นตรวจสอบของเอกสารประเภท ' + d.type + ' ต้องเป็น' + STEP_ROLES[st.review]);
    var comment = str(p.comment);
    var reject = p.decision === 'reject';
    if (reject && !comment) throw UserError('กรุณาระบุเหตุผลที่ไม่อนุมัติ');
    var patch = {
      status: reject ? 'REJECTED' : 'PENDING_APPROVAL', reviewer: u.username, reviewDate: ctx.today,
      reviewComment: comment, updatedAt: nowIso(db)
    };
    if (!reject && p.confidentiality) patch.confidentiality = conf(p.confidentiality, d.confidentiality);
    db.update('DARs', 'id', d.id, patch);
    log(ctx, reject ? 'DAR_REVIEW_REJECT' : 'DAR_REVIEW_PASS', d.darNo, comment);
    var requester = usersBy(db, function (x) { return x.username === d.requester; });
    if (reject) notify(ctx, requester, 'คำขอ ' + d.darNo + ' ไม่ผ่านการตรวจสอบ', ['เหตุผล: ' + comment], '#/dar/' + d.id);
    else notify(ctx, stepUsers(db, st.approve, d.dept), 'คำขอ ' + d.darNo + ' รออนุมัติ',
      ['ตรวจสอบแล้ว รอ' + STEP_ROLES[st.approve] + 'อนุมัติ', 'เอกสาร: ' + (d.docNo ? d.docNo + ' ' : '') + d.title], '#/dar/' + d.id);
    return A.getDAR(ctx, { id: d.id });
  };

  /** นำผลของ DAR ที่อนุมัติแล้วไปใช้กับทะเบียน (ประกาศใช้ / ยกเลิก) */
  function applyDAR(ctx, d) {
    var db = ctx.db;
    var eff = d.effectiveDate && d.effectiveDate > ctx.today ? d.effectiveDate : ctx.today;
    var depts = splitList(d.distributeTo);
    var doc, rev, newDocId = d.docId, newDocNo = d.docNo;
    var approvedBy = d.approver || ctx.user.username;

    if (d.reqType === 'NEW') {
      var prefix = d.type + '-' + d.dept + '-', max = 0;
      db.all('Documents').forEach(function (x) {
        if (String(x.docNo).indexOf(prefix) === 0) { var n = parseInt(String(x.docNo).slice(prefix.length), 10); if (n > max) max = n; }
      });
      var dt = docTypeOf(db, d.type) || {};
      var rm = cycle('', dt.reviewMonths || 0);
      doc = {
        id: db.uuid(), docNo: prefix + pad(max + 1, 2), title: d.title, type: d.type, dept: d.dept, owner: d.requester,
        currentRev: '00', status: 'ACTIVE', effectiveDate: eff, reviewMonths: String(rm), nextReviewDate: nextReview(eff, rm),
        retentionYears: String(dt.retentionYears || 3), obsoleteDate: '', confidentiality: d.confidentiality || 'B', source: '',
        fileUrl: d.fileUrl, fileId: d.fileId, createdAt: nowIso(db), updatedAt: nowIso(db)
      };
      db.insert('Documents', doc);
      rev = '00';
      db.insert('Revisions', {
        id: db.uuid(), docId: doc.id, docNo: doc.docNo, rev: rev, effectiveDate: eff, changeDesc: d.changeDesc || 'ออกเอกสารใหม่',
        darNo: d.darNo, fileUrl: d.fileUrl, fileId: d.fileId, status: 'CURRENT', approvedBy: approvedBy, obsoleteDate: '', createdAt: nowIso(db)
      });
      if (!depts.length) depts = [d.dept];
      issueCopies(ctx, doc, depts);
      newDocId = doc.id; newDocNo = doc.docNo;
    } else {
      doc = find(db, 'Documents', 'id', d.docId);
      if (!doc || doc.status !== 'ACTIVE') throw UserError('เอกสารต้นทางไม่อยู่ในสถานะใช้งาน');
      obsoleteRevisions(ctx, doc.id, eff);
      var recalled = flagRecall(ctx, doc.id);
      if (d.reqType === 'REVISE') {
        rev = nextRev(doc.currentRev);
        db.update('Documents', 'id', doc.id, {
          currentRev: rev, effectiveDate: eff, nextReviewDate: nextReview(eff, doc.reviewMonths),
          confidentiality: d.confidentiality || doc.confidentiality || 'B',
          fileUrl: d.fileUrl || doc.fileUrl, fileId: d.fileId || doc.fileId, updatedAt: nowIso(db)
        });
        db.insert('Revisions', {
          id: db.uuid(), docId: doc.id, docNo: doc.docNo, rev: rev, effectiveDate: eff, changeDesc: d.changeDesc,
          darNo: d.darNo, fileUrl: d.fileUrl, fileId: d.fileId, status: 'CURRENT', approvedBy: approvedBy, obsoleteDate: '', createdAt: nowIso(db)
        });
        var all = unique(recalled.concat(depts));
        if (!all.length) all = [doc.dept];
        issueCopies(ctx, find(db, 'Documents', 'id', doc.id), all);
      } else {
        rev = doc.currentRev;
        db.update('Documents', 'id', doc.id, { status: 'OBSOLETE', obsoleteDate: eff, nextReviewDate: '', updatedAt: nowIso(db) });
      }
    }
    db.update('DARs', 'id', d.id, {
      status: 'APPROVED', docId: newDocId, docNo: newDocNo, resultRev: rev, effectiveDate: eff, releasedDate: ctx.today, updatedAt: nowIso(db)
    });
    var msg = d.reqType === 'CANCEL' ? 'ยกเลิกเอกสาร ' + newDocNo + ' แล้ว — โปรดเรียกคืนสำเนาควบคุมทั้งหมด'
      : 'ประกาศใช้ ' + newDocNo + ' Rev.' + rev + ' วันที่มีผล ' + eff;
    var requester = usersBy(db, function (x) { return x.username === d.requester; });
    notify(ctx, requester.concat(admins(db)), 'คำขอ ' + d.darNo + ' — ' + (d.reqType === 'CANCEL' ? 'ยกเลิกเอกสารแล้ว' : 'ประกาศใช้แล้ว'),
      [msg, 'เอกสาร: ' + d.title], '#/doc/' + newDocId);
    return { docId: newDocId, docNo: newDocNo, rev: rev, eff: eff };
  }

  A.approveDAR = function (ctx, p) {
    var db = ctx.db, u = ctx.user;
    var d = find(db, 'DARs', 'id', p.id);
    if (!d || d.status !== 'PENDING_APPROVAL') throw UserError('คำขอนี้ไม่อยู่ในขั้นตอนอนุมัติ');
    var st = stepsOf(db, d.type);
    if (!canStep(db, u, st.approve, d.dept)) throw UserError('การอนุมัติเอกสารประเภท ' + d.type + ' ต้องเป็น' + STEP_ROLES[st.approve]);
    var comment = str(p.comment);
    var requester = usersBy(db, function (x) { return x.username === d.requester; });
    if (p.decision === 'reject') {
      if (!comment) throw UserError('กรุณาระบุเหตุผลที่ไม่อนุมัติ');
      db.update('DARs', 'id', d.id, { status: 'REJECTED', approver: u.username, approveDate: ctx.today, approveComment: comment, updatedAt: nowIso(db) });
      log(ctx, 'DAR_REJECT', d.darNo, comment);
      notify(ctx, requester, 'คำขอ ' + d.darNo + ' ไม่ได้รับการอนุมัติ', ['เหตุผล: ' + comment], '#/dar/' + d.id);
      return A.getDAR(ctx, { id: d.id });
    }
    var training = d.reqType !== 'CANCEL' && (p.trainingRequired ? str(p.trainingRequired) !== 'N' : d.trainingRequired !== 'N');
    db.update('DARs', 'id', d.id, { approver: u.username, approveDate: ctx.today, approveComment: comment, trainingRequired: training ? 'Y' : 'N', updatedAt: nowIso(db) });
    d = find(db, 'DARs', 'id', d.id);

    if (training) {
      // ขั้นอบรมก่อนประกาศใช้ — ยังไม่เปลี่ยนทะเบียนจนกว่าทุกแผนกจะอบรมครบ
      var depts = splitList(d.distributeTo);
      if (d.reqType === 'REVISE') {
        var holdersNow = where(db, 'Distribution', function (x) { return x.docId === d.docId && x.status === 'ISSUED' && x.copyType !== 'UNCONTROLLED'; }).map(function (x) { return x.dept; });
        depts = unique(holdersNow.concat(depts));
      }
      if (!depts.length) depts = [d.dept];
      var docRow = d.docId ? find(db, 'Documents', 'id', d.docId) : null;
      var newRev = d.reqType === 'REVISE' && docRow ? nextRev(docRow.currentRev) : '00';
      depts.forEach(function (dept) {
        db.insert('TrainingTasks', {
          id: db.uuid(), darId: d.id, darNo: d.darNo, docNo: d.docNo || ('(ใหม่) ' + d.title), rev: newRev, dept: dept,
          status: 'OPEN', completedDate: '', completedBy: '', ref: '', note: '', createdAt: nowIso(db)
        });
      });
      db.update('DARs', 'id', d.id, { status: 'PENDING_TRAINING', updatedAt: nowIso(db) });
      log(ctx, 'DAR_APPROVE', d.darNo, 'อนุมัติแล้ว รออบรม ' + depts.join(', ') + ' ก่อนประกาศใช้');
      depts.forEach(function (dept) {
        notify(ctx, usersBy(db, function (x) { return isDeptHead(x, dept); }).concat(admins(db)),
          'อบรมก่อนประกาศใช้ — ' + (d.docNo || d.title),
          ['คำขอ ' + d.darNo + ' อนุมัติแล้ว', 'แผนก ' + dept + ' ต้องอบรมผู้เกี่ยวข้องให้ครบ แล้วบันทึกในระบบ เอกสารจึงจะประกาศใช้'], '#/dar/' + d.id);
      });
      return A.getDAR(ctx, { id: d.id });
    }
    var r = applyDAR(ctx, d);
    log(ctx, 'DAR_APPROVE', d.darNo, r.docNo + ' Rev.' + r.rev + ' (' + d.reqType + ')');
    return A.getDAR(ctx, { id: d.id });
  };

  A.listTraining = function (ctx) {
    var u = ctx.user;
    return ctx.db.all('TrainingTasks').map(function (t) {
      var c = copy(t); c.canComplete = t.status === 'OPEN' && (isAdmin(u) || isDeptHead(u, t.dept)); return c;
    }).reverse();
  };

  A.completeTraining = function (ctx, p) {
    var db = ctx.db, u = ctx.user;
    var t = find(db, 'TrainingTasks', 'id', p.id);
    if (!t || t.status !== 'OPEN') throw UserError('งานอบรมนี้บันทึกแล้ว');
    if (!(isAdmin(u) || isDeptHead(u, t.dept))) throw UserError('เฉพาะหัวหน้าแผนก ' + t.dept + ' หรือ DCC');
    var ref = str(p.ref), note = str(p.note);
    if (!ref && !note) throw UserError('กรุณาระบุเลขที่บันทึกการอบรม หรือหมายเหตุ');
    db.update('TrainingTasks', 'id', t.id, { status: 'DONE', completedDate: str(p.date) || ctx.today, completedBy: u.username, ref: ref, note: note });
    log(ctx, 'TRAINING_DONE', t.darNo, t.dept + (ref ? ' · ' + ref : ''));
    var d = find(db, 'DARs', 'id', t.darId);
    var released = null;
    if (d && d.status === 'PENDING_TRAINING') {
      var left = where(db, 'TrainingTasks', function (x) { return x.darId === d.id && x.status === 'OPEN'; });
      if (!left.length) {
        released = applyDAR(ctx, d);
        log(ctx, 'DAR_RELEASE', d.darNo, released.docNo + ' Rev.' + released.rev + ' — อบรมครบทุกแผนก');
      }
    }
    return { released: released, dar: d ? A.getDAR(ctx, { id: d.id }) : null };
  };

  A.listDistribution = function (ctx) {
    var docs = {};
    ctx.db.all('Documents').forEach(function (d) { docs[d.id] = d; });
    return ctx.db.all('Distribution').map(function (x) {
      var c = copy(x), d = docs[x.docId]; c.title = d ? d.title : ''; c.docStatus = d ? d.status : ''; return c;
    }).reverse();
  };

  A.issueCopy = function (ctx, p) {
    needAdmin(ctx);
    var doc = find(ctx.db, 'Documents', 'id', p.docId);
    if (!doc || doc.status !== 'ACTIVE') throw UserError('แจกจ่ายได้เฉพาะเอกสารที่ใช้งานอยู่');
    var dept = required(p.dept, 'แผนกที่รับสำเนา');
    var sym = str(p.symbol) || '●';
    if (SYMBOLS.indexOf(sym) < 0) throw UserError('สัญลักษณ์ผู้ถือไม่ถูกต้อง');
    var type = str(p.copyType) === 'UNCONTROLLED' ? 'UNCONTROLLED' : 'CONTROLLED';
    var rows = issueCopies(ctx, doc, [dept], str(p.holder), str(p.note), sym, type);
    log(ctx, 'COPY_ISSUE', doc.docNo, 'Rev.' + doc.currentRev + ' ' + rows[0].copyNo + ' ' + sym + ' → ' + dept + (type === 'UNCONTROLLED' ? ' (Uncontrolled)' : ''));
    return rows[0];
  };

  A.updateCopy = function (ctx, p) {
    needAdmin(ctx);
    var x = find(ctx.db, 'Distribution', 'id', p.id);
    if (!x) throw UserError('ไม่พบสำเนา');
    var sym = str(p.symbol) || x.symbol;
    if (SYMBOLS.indexOf(sym) < 0) throw UserError('สัญลักษณ์ผู้ถือไม่ถูกต้อง');
    ctx.db.update('Distribution', 'id', x.id, { symbol: sym, holder: str(p.holder), note: str(p.note) });
    log(ctx, 'COPY_UPDATE', x.docNo, x.copyNo + ' ' + sym + ' ' + x.dept);
    return true;
  };

  A.recallCopy = function (ctx, p) {
    needAdmin(ctx);
    var x = find(ctx.db, 'Distribution', 'id', p.id);
    if (!x || x.status === 'RECALLED') throw UserError('สำเนานี้ถูกเรียกคืนแล้ว');
    ctx.db.update('Distribution', 'id', x.id, { status: 'RECALLED', recalledDate: ctx.today, recalledBy: ctx.user.username, note: str(p.note) || x.note });
    log(ctx, 'COPY_RECALL', x.docNo, 'Rev.' + x.rev + ' ' + x.copyNo + ' ← ' + x.dept);
    return true;
  };

  /** บันทึกผลการทบทวน (แทน FM-MG-42) — กรณีไม่ต้องแก้ไข; ถ้าต้องแก้ให้ยื่น DAR */
  A.markReviewed = function (ctx, p) {
    var db = ctx.db, u = ctx.user;
    var doc = find(db, 'Documents', 'id', p.docId);
    if (!doc || doc.status !== 'ACTIVE') throw UserError('ไม่พบเอกสารที่ใช้งานอยู่');
    if (!(isAdmin(u) || doc.owner === u.username || canReview(u, doc.dept))) throw UserError('คุณไม่มีสิทธิ์ยืนยันการทบทวนเอกสารนี้');
    var next = nextReview(ctx.today, doc.reviewMonths);
    db.update('Documents', 'id', doc.id, { nextReviewDate: next, updatedAt: nowIso(db) });
    db.insert('DocReviews', {
      id: db.uuid(), docId: doc.id, docNo: doc.docNo, rev: doc.currentRev, reviewDate: ctx.today, result: 'NO_CHANGE',
      note: str(p.note), reviewer: u.username, nextReviewDate: next, createdAt: nowIso(db)
    });
    log(ctx, 'DOC_REVIEWED', doc.docNo, 'ทบทวนแล้ว ไม่มีการเปลี่ยนแปลง' + (str(p.note) ? ' — ' + str(p.note) : '') + (next ? ' | รอบถัดไป ' + next : ''));
    return { nextReviewDate: next };
  };

  A.registerExisting = function (ctx, p) {
    needAdmin(ctx);
    var db = ctx.db;
    var docNo = required(p.docNo, 'รหัสเอกสาร').toUpperCase();
    if (find(db, 'Documents', 'docNo', docNo)) throw UserError('มีรหัสเอกสาร ' + docNo + ' ในระบบแล้ว');
    var type = required(p.type, 'ประเภทเอกสาร'), dept = required(p.dept, 'แผนก');
    if (!docTypeOf(db, type)) throw UserError('ไม่พบประเภทเอกสาร ' + type);
    if (!find(db, 'Departments', 'code', dept)) throw UserError('ไม่พบแผนก ' + dept);
    var dt = docTypeOf(db, type) || {};
    var eff = isoDate(required(p.effectiveDate, 'วันที่มีผลบังคับใช้'), 'วันที่มีผลบังคับใช้');
    var rm = cycle(p.reviewMonths, dt.reviewMonths || 0);
    var rev = pad(parseInt(p.currentRev || '0', 10) || 0, 2);
    var f = saveUpload(ctx, p.file, docNo + '_Rev' + rev);
    var doc = {
      id: db.uuid(), docNo: docNo, title: required(p.title, 'ชื่อเอกสาร'), type: type, dept: dept,
      owner: str(p.owner) || ctx.user.username, currentRev: rev, status: 'ACTIVE', effectiveDate: eff,
      reviewMonths: String(rm), nextReviewDate: rm ? (str(p.nextReviewDate) ? isoDate(p.nextReviewDate, 'วันทบทวนครั้งถัดไป') : nextReview(eff, rm)) : '',
      retentionYears: String(p.retentionYears || dt.retentionYears || 3), obsoleteDate: '',
      confidentiality: conf(p.confidentiality, 'B'), source: str(p.source),
      fileUrl: f.url, fileId: f.id, createdAt: nowIso(db), updatedAt: nowIso(db)
    };
    db.insert('Documents', doc);
    db.insert('Revisions', {
      id: db.uuid(), docId: doc.id, docNo: docNo, rev: rev, effectiveDate: eff, changeDesc: 'ลงทะเบียนเอกสารเดิมเข้าระบบ DCC',
      darNo: '', fileUrl: f.url, fileId: f.id, status: 'CURRENT', approvedBy: ctx.user.username, obsoleteDate: '', createdAt: nowIso(db)
    });
    var depts = listParam(p.distributeTo);
    if (depts.length) issueCopies(ctx, doc, depts, '', '', SYMBOLS.indexOf(str(p.symbol)) >= 0 ? str(p.symbol) : '●');
    log(ctx, 'DOC_REGISTER', docNo, 'Rev.' + rev + ' ' + doc.title);
    return copy(doc);
  };

  A.updateDocument = function (ctx, p) {
    needAdmin(ctx);
    var doc = find(ctx.db, 'Documents', 'id', p.id);
    if (!doc) throw UserError('ไม่พบเอกสาร');
    var rm = cycle(p.reviewMonths, doc.reviewMonths || 0);
    var next = '';
    if (rm) {
      next = str(p.nextReviewDate) ? isoDate(p.nextReviewDate, 'วันทบทวนครั้งถัดไป') : '';
      // เปลี่ยนรอบทบทวนแต่ไม่ได้แก้วันที่ → คำนวณใหม่จากวันทบทวนล่าสุด (หรือวันที่มีผล)
      if (!next || (String(rm) !== String(doc.reviewMonths) && next === doc.nextReviewDate)) {
        var last = where(ctx.db, 'DocReviews', function (r) { return r.docId === doc.id; }).map(function (r) { return r.reviewDate; }).sort().pop();
        var base = last && last > doc.effectiveDate ? last : doc.effectiveDate;
        next = nextReview(base, rm);
      }
    }
    var patch = {
      title: required(p.title, 'ชื่อเอกสาร'), owner: str(p.owner) || doc.owner,
      reviewMonths: String(rm), nextReviewDate: doc.status === 'ACTIVE' ? next : doc.nextReviewDate,
      retentionYears: String(Number(p.retentionYears || doc.retentionYears || 3)),
      confidentiality: conf(p.confidentiality, doc.confidentiality || 'B'), source: str(p.source), updatedAt: nowIso(ctx.db)
    };
    if (p.file && p.file.data) {
      var f = saveUpload(ctx, p.file, doc.docNo + '_Rev' + doc.currentRev);
      patch.fileUrl = f.url; patch.fileId = f.id;
      var cur = where(ctx.db, 'Revisions', function (r) { return r.docId === doc.id && r.status === 'CURRENT'; })[0];
      if (cur) ctx.db.update('Revisions', 'id', cur.id, { fileUrl: f.url, fileId: f.id });
    }
    ctx.db.update('Documents', 'id', doc.id, patch);
    log(ctx, 'DOC_UPDATE', doc.docNo, 'แก้ไขข้อมูลทะเบียน');
    return true;
  };

  A.disposeDocument = function (ctx, p) {
    needAdmin(ctx);
    var doc = find(ctx.db, 'Documents', 'id', p.docId);
    if (!doc || doc.status !== 'OBSOLETE') throw UserError('ทำลายได้เฉพาะเอกสารที่ยกเลิกแล้ว');
    var due = addMonths(doc.obsoleteDate, 12 * Number(doc.retentionYears || 0));
    if (due > ctx.today) throw UserError('ยังไม่ครบระยะเวลาจัดเก็บ (ครบ ' + due + ')');
    ctx.db.update('Documents', 'id', doc.id, { status: 'DESTROYED', updatedAt: nowIso(ctx.db) });
    log(ctx, 'DOC_DESTROY', doc.docNo, str(p.note) || 'ครบระยะเวลาจัดเก็บ');
    return true;
  };

  A.listLogs = function (ctx) { needAdmin(ctx); return ctx.db.all('Logs').slice(-300).reverse().map(copy); };

  function activeAdmins(db, exceptId) {
    return db.all('Users').filter(function (x) { return x.id !== exceptId && x.active !== 'N' && roleOf(x) === 'admin'; }).length;
  }
  A.saveUser = function (ctx, p) {
    needAdmin(ctx);
    var db = ctx.db;
    var username = str(p.username);
    if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) throw UserError('ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษหรือตัวเลข 3–30 ตัว');
    var role = str(p.role) || 'user';
    if (!ROLES[role]) throw UserError('บทบาทไม่ถูกต้อง');
    var dup = findByUsername(db, username);
    var data = {
      username: username, name: required(p.name, 'ชื่อ-สกุล'), email: str(p.email), dept: required(p.dept, 'แผนก'),
      role: role, empCode: str(p.empCode), active: p.active === 'N' ? 'N' : 'Y'
    };
    if (p.id) {
      var u = find(db, 'Users', 'id', p.id);
      if (!u) throw UserError('ไม่พบผู้ใช้');
      if (dup && dup.id !== u.id) throw UserError('ชื่อผู้ใช้ ' + username + ' มีอยู่แล้ว');
      if (u.id === ctx.user.id && (data.active === 'N' || data.role !== 'admin')) throw UserError('ไม่สามารถลดสิทธิ์หรือปิดบัญชีของตัวเองได้');
      if ((data.active === 'N' || data.role !== 'admin') && roleOf(u) === 'admin' && !activeAdmins(db, u.id)) throw UserError('ต้องมีผู้ดูแลระบบ (DCC) ที่ใช้งานได้อย่างน้อย 1 คน');
      if (u.username !== username && db.all('Logs').some(function (l) { return l.user === u.username && l.action !== 'LOGIN'; })) throw UserError('ผู้ใช้นี้มีประวัติการทำงานในระบบแล้ว เปลี่ยนชื่อผู้ใช้ไม่ได้');
      db.update('Users', 'id', u.id, data);
      log(ctx, 'USER_UPDATE', username, data.role + (data.active === 'N' ? ' (ปิดใช้งาน)' : ''));
      return { message: 'บันทึกผู้ใช้ ' + username + ' แล้ว' };
    }
    if (dup) throw UserError('ชื่อผู้ใช้ ' + username + ' มีอยู่แล้ว');
    var err = checkPassword(p.tempPassword);
    if (err) throw UserError(err);
    var salt = db.uuid();
    data.id = db.uuid(); data.passwordHash = hashPw(db, p.tempPassword, salt); data.salt = salt; data.forceChange = 'Y'; data.createdAt = nowIso(db);
    db.insert('Users', data);
    log(ctx, 'USER_CREATE', username, data.role);
    return { message: 'เพิ่มผู้ใช้ ' + username + ' แล้ว (ต้องเปลี่ยนรหัสผ่านเมื่อเข้าครั้งแรก)' };
  };

  A.resetPassword = function (ctx, p) {
    needAdmin(ctx);
    var u = find(ctx.db, 'Users', 'id', p.userId);
    if (!u) throw UserError('ไม่พบผู้ใช้');
    var err = checkPassword(p.tempPassword);
    if (err) throw UserError(err);
    var salt = ctx.db.uuid();
    ctx.db.update('Users', 'id', u.id, { passwordHash: hashPw(ctx.db, p.tempPassword, salt), salt: salt, forceChange: 'Y' });
    log(ctx, 'PASSWORD_RESET', u.username, '');
    return { message: 'รีเซ็ตรหัสผ่านของ ' + u.username + ' แล้ว (ต้องเปลี่ยนเมื่อเข้าครั้งถัดไป)' };
  };

  A.changePassword = function (ctx, p) {
    var u = ctx.user, db = ctx.db;
    if (hashPw(db, p.oldPassword, u.salt) !== u.passwordHash) throw UserError('รหัสผ่านเดิมไม่ถูกต้อง');
    var err = checkPassword(p.newPassword);
    if (err) throw UserError(err);
    if (String(p.newPassword) === String(p.oldPassword)) throw UserError('รหัสผ่านใหม่ต้องไม่ซ้ำรหัสเดิม');
    var salt = db.uuid();
    db.update('Users', 'id', u.id, { passwordHash: hashPw(db, p.newPassword, salt), salt: salt, forceChange: 'N' });
    log(ctx, 'PASSWORD_CHANGE', u.username, '');
    return true;
  };

  /** รายชื่อพนักงานจากทะเบียน HR (HR_Employees ของระบบ HR Data Management) — ใช้ตอนเพิ่มผู้ใช้ */
  A.listEmployees = function (ctx) {
    needAdmin(ctx);
    return ctx.db.hrEmployees ? ctx.db.hrEmployees() : [];
  };

  function upsert(ctx, table, key, data, label) {
    needAdmin(ctx);
    var code = required(data[key], 'รหัส').toUpperCase();
    if (!/^[A-Z0-9]{1,6}$/.test(code)) throw UserError('รหัสใช้ตัวอักษรอังกฤษ/ตัวเลข ไม่เกิน 6 ตัว');
    data[key] = code;
    if (find(ctx.db, table, key, code)) ctx.db.update(table, key, code, data);
    else ctx.db.insert(table, data);
    log(ctx, label, code, data.nameTh || '');
    return true;
  }
  A.saveDepartment = function (ctx, p) {
    return upsert(ctx, 'Departments', 'code', { code: str(p.code), nameTh: required(p.nameTh, 'ชื่อแผนก'), nameEn: str(p.nameEn) }, 'DEPT_SAVE');
  };
  A.saveDocType = function (ctx, p) {
    var rr = str(p.reviewerRole) || 'reviewer', ar = str(p.approverRole) || 'qmr';
    if (!STEP_ROLES[rr] || !STEP_ROLES[ar]) throw UserError('ผู้ตรวจสอบ/ผู้อนุมัติไม่ถูกต้อง');
    return upsert(ctx, 'DocTypes', 'code', {
      code: str(p.code), nameTh: required(p.nameTh, 'ชื่อประเภท'), nameEn: str(p.nameEn),
      reviewMonths: String(cycle(p.reviewMonths, 0)), retentionYears: String(Number(p.retentionYears || 3)),
      reviewerRole: rr, approverRole: ar
    }, 'DOCTYPE_SAVE');
  };

  // ---------------------------------------------------------------- daily reminder (trigger)
  function runReminders(db) {
    var today = db.today();
    var ctx = { db: db, user: { username: 'SYSTEM' }, today: today };
    var s = computeSummary(db, today);
    var users = db.all('Users');
    var byOwner = {};
    s.overdue.concat(s.soon).forEach(function (d) { (byOwner[d.owner] = byOwner[d.owner] || []).push(d); });
    Object.keys(byOwner).forEach(function (code) {
      var owner = users.filter(function (u) { return u.username === code && u.active !== 'N'; });
      var lines = byOwner[code].map(function (d) {
        return d.docNo + ' Rev.' + d.currentRev + ' ' + d.title + ' — ' + (d.daysLeft < 0 ? '<b style="color:#c00">เลยกำหนด ' + (-d.daysLeft) + ' วัน</b>' : 'อีก ' + d.daysLeft + ' วัน');
      });
      notify(ctx, owner, 'เอกสารถึงรอบทบทวน (' + lines.length + ' รายการ)', ['เอกสารที่คุณเป็นเจ้าของถึงรอบทบทวน:'].concat(lines), '#/reviews');
    });
    var stale = s.openDars.filter(function (d) { return daysBetween(d.requestDate, today) >= 3; });
    var openTasks = where(db, 'TrainingTasks', function (t) { return t.status === 'OPEN'; });
    var staleTasks = openTasks.filter(function (t) { return daysBetween(String(t.createdAt).slice(0, 10), today) >= 7; });
    var total = s.overdue.length + s.soon.length + s.pendingRecall.length + s.retentionDue.length + stale.length + staleTasks.length;
    if (total) {
      notify(ctx, users.filter(function (u) { return isAdmin(u) && u.active !== 'N'; }), 'สรุปงานควบคุมเอกสารประจำวัน', [
        'เลยกำหนดทบทวน: <b>' + s.overdue.length + '</b> ฉบับ',
        'ถึงรอบทบทวนภายใน ' + remindDays(db) + ' วัน: <b>' + s.soon.length + '</b> ฉบับ',
        'สำเนาที่รอเรียกคืน: <b>' + s.pendingRecall.length + '</b> ชุด',
        'คำขอ (DAR) ค้างเกิน 3 วัน: <b>' + stale.length + '</b> รายการ',
        'งานอบรมก่อนประกาศใช้ค้างเกิน 7 วัน: <b>' + staleTasks.length + '</b> แผนก',
        'เอกสารครบอายุจัดเก็บ รอทำลาย: <b>' + s.retentionDue.length + '</b> ฉบับ'
      ], '#/');
    }
    return { overdue: s.overdue.length, soon: s.soon.length, pendingRecall: s.pendingRecall.length, staleDars: stale.length, staleTraining: staleTasks.length, retentionDue: s.retentionDue.length };
  }

  // ---------------------------------------------------------------- bulk import (FM-MG-03 → ทะเบียน) — เรียกจาก Setup.gs
  function importDocuments(db, rows, actorEmpCode) {
    var actor = find(db, 'Users', 'username', actorEmpCode) || { username: actorEmpCode || 'SYSTEM', role: 'admin', id: '' };
    actor = copy(actor); actor.role = 'admin';
    var ctx = { db: db, user: actor, today: db.today() };
    var ok = 0, errors = [];
    rows.forEach(function (r, i) {
      try { A.registerExisting(ctx, r); ok++; } catch (e) { errors.push('แถว ' + (i + 2) + ' (' + (r.docNo || '-') + '): ' + e.message); }
    });
    return { imported: ok, errors: errors };
  }

  // ---------------------------------------------------------------- entry point
  function handle(req, db) {
    try {
      req = req || {};
      var action = req.action, p = req.payload || {};
      if (action === 'ping') return { ok: true, data: { pong: true, version: VERSION, time: nowIso(db) } };
      if (action === 'login') return { ok: true, data: login(db, p) };
      var user = auth(db, req.token);
      if (user.forceChange === 'Y' && ['me', 'changePassword', 'logout'].indexOf(action) < 0) throw UserError('กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน');
      var fn = A[action];
      if (!fn) throw UserError('ไม่รู้จักคำสั่ง: ' + action);
      var ctx = { db: db, user: user, today: db.today() };
      return { ok: true, data: fn(ctx, p, req.token) };
    } catch (e) {
      return { ok: false, error: e && e.userError ? e.message : 'ระบบขัดข้อง: ' + (e && e.message ? e.message : e), loginFailed: !!(e && e.loginFailed) };
    }
  }

  return {
    VERSION: VERSION, TABLES: TABLES, checkPassword: checkPassword, ROLES: ROLES, STEP_ROLES: STEP_ROLES, CONF: CONF, SYMBOLS: SYMBOLS,
    handle: handle, runReminders: runReminders, importDocuments: importDocuments,
    isRead: function (a) { return READ_ACTIONS.indexOf(a) >= 0; },
    util: { addMonths: addMonths, daysBetween: daysBetween, pad: pad, isoDate: isoDate }
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = DCC;
