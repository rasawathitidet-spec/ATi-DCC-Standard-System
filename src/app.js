/** ATi-DCC & Standard System — หน้าเว็บ (Single Page App) */
(function () {
  'use strict';
  var CFG = window.DCC_CONFIG || {};
  var S = { boot: null, docs: null, docFilter: { q: '', dept: '', type: '', status: 'ACTIVE' }, darTab: 'mine-action', distFilter: 'PENDING_RECALL', adminTab: 'users', counts: null };
  var app = document.getElementById('app');

  // ------------------------------------------------------------ utils
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function p2(n) { return ('0' + n).slice(-2); }
  function localIso(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function today() { return localIso(new Date()); }
  function fd(s) { if (!s) return '-'; var p = String(s).slice(0, 10).split('-'); if (p.length < 3) return h(s); return p[2] + '/' + p[1] + '/' + (Number(p[0]) + 543); }
  function fdt(s) { if (!s) return '-'; var d = new Date(s); if (isNaN(d)) return h(s); return fd(localIso(d)) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function days(s) { if (!s) return null; return DCC.util.daysBetween(today(), s); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function deptName(c) { var d = (S.boot.departments || []).filter(function (x) { return x.code === c; })[0]; return d ? d.nameTh : c; }
  function typeName(c) { var d = (S.boot.docTypes || []).filter(function (x) { return x.code === c; })[0]; return d ? d.nameTh : c; }
  function userName(code) { var u = (S.boot.users || []).filter(function (x) { return x.username === code; })[0]; return u ? u.name : (code || '-'); }
  function me() { return S.boot.user; }
  function isAdmin() { return me().role === 'admin'; }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  var L = {
    docStatus: { ACTIVE: ['ใช้งาน', 'ok'], OBSOLETE: ['ยกเลิกแล้ว', 'muted'], DESTROYED: ['ทำลายแล้ว', 'muted'] },
    revStatus: { CURRENT: ['ฉบับปัจจุบัน', 'ok'], OBSOLETE: ['ล้าสมัย (Obsolete)', 'muted'] },
    darStatus: { PENDING_REVIEW: ['รอตรวจสอบ', 'warn'], PENDING_APPROVAL: ['รออนุมัติ', 'info'], PENDING_TRAINING: ['รออบรมก่อนประกาศใช้', 'warn'], APPROVED: ['ประกาศใช้แล้ว', 'ok'], REJECTED: ['ไม่อนุมัติ', 'bad'] },
    taskStatus: { OPEN: ['รออบรม', 'warn'], DONE: ['อบรมแล้ว', 'ok'] },
    distStatus: { ISSUED: ['แจกจ่ายแล้ว', 'ok'], PENDING_RECALL: ['รอเรียกคืน', 'bad'], RECALLED: ['เรียกคืนแล้ว', 'muted'] },
    reqType: { NEW: 'ขอออกเอกสารใหม่', REVISE: 'ขอแก้ไขเอกสาร', CANCEL: 'ขอยกเลิกเอกสาร' },
    action: {
      LOGIN: 'เข้าสู่ระบบ', DAR_CREATE: 'ยื่นคำขอ DAR', DAR_REVIEW_PASS: 'หัวหน้าแผนกตรวจผ่าน', DAR_REVIEW_REJECT: 'หัวหน้าแผนกส่งกลับ',
      DAR_APPROVE: 'อนุมัติ/ประกาศใช้', DAR_REJECT: 'ไม่อนุมัติ', COPY_ISSUE: 'แจกจ่ายสำเนา', COPY_RECALL: 'เรียกคืนสำเนา',
      DOC_REVIEWED: 'ทบทวนเอกสาร', DOC_REGISTER: 'ลงทะเบียนเอกสารเดิม', DOC_UPDATE: 'แก้ไขข้อมูลทะเบียน', DOC_DESTROY: 'ทำลายเอกสาร',
      TRAINING_DONE: 'บันทึกการอบรม', DAR_RELEASE: 'ประกาศใช้ (อบรมครบ)', COPY_UPDATE: 'แก้ไขข้อมูลสำเนา',
      USER_CREATE: 'เพิ่มผู้ใช้', USER_UPDATE: 'แก้ไขผู้ใช้', DEPT_SAVE: 'บันทึกแผนก', DOCTYPE_SAVE: 'บันทึกประเภทเอกสาร', PASSWORD_CHANGE: 'เปลี่ยนรหัสผ่าน', PASSWORD_RESET: 'รีเซ็ตรหัสผ่าน', LOGIN: 'เข้าสู่ระบบ'
    }
  };
  function badge(map, k) { var v = map[k] || [k, 'muted']; return '<span class="badge b-' + v[1] + '">' + h(v[0]) + '</span>'; }
  function rev(r) { return '<span class="rev">Rev.' + h(r) + '</span>'; }
  function dueBadge(dateStr, status) {
    if (status && status !== 'ACTIVE') return '<span class="muted">-</span>';
    var d = days(dateStr); if (d === null) return '<span class="muted small">ตามความจำเป็น</span>';
    var cls = d < 0 ? 'bad' : d <= (S.boot.remindDays || 30) ? 'warn' : '';
    var txt = d < 0 ? 'เลย ' + (-d) + ' วัน' : d <= (S.boot.remindDays || 30) ? 'อีก ' + d + ' วัน' : '';
    return fd(dateStr) + (cls ? ' <span class="badge b-' + cls + '">' + txt + '</span>' : '');
  }
  function fileLink(o, label) {
    if (o && o.fileLocked) return '<span class="muted small" title="ตามชั้นความลับของเอกสาร">🔒 ไม่มีสิทธิ์เปิดไฟล์</span>';
    return o && o.fileId ? '<a href="javascript:void 0" data-file="' + h(o.fileId) + '">' + (label || 'เปิดไฟล์') + ' ↗</a>' : '<span class="muted small">ไม่มีไฟล์</span>';
  }
  function openFile(id) {
    if (API.demo) {
      return call('getFile', { fileId: id }).then(function (f) {
        modal('เปิดไฟล์', '<p>ผ่านการตรวจสิทธิ์ตามชั้นความลับแล้ว ✓</p><p class="muted">ไฟล์: <b>' + h(f.name) + '</b> (' + Math.max(1, Math.round(f.data.length * 0.75 / 1024)) + ' KB)</p>' +
          '<div class="alert alert-info">โหมดเดโมเปิดไฟล์ในกรอบนี้ไม่ได้ — ระบบจริงบน Google Apps Script จะเปิดเอกสาร PDF ในแท็บใหม่</div>', '<button class="btn btn-primary" data-c>ปิด</button>', function (m) { $('[data-c]', m).onclick = closeModal; });
      }).catch(function (e) { toast(e.message, 'err'); });
    }
    var w = null;
    try { w = window.open('', '_blank'); if (w) w.document.write('<p style="font-family:sans-serif">กำลังเปิดไฟล์…</p>'); } catch (e) { w = null; }
    call('getFile', { fileId: id }).then(function (f) {
      var bin = atob(f.data), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([arr], { type: f.mime || 'application/octet-stream' }));
      if (w && /pdf|image|text/.test(f.mime || '')) { w.location.href = url; return; }
      if (w) w.close();
      var a = document.createElement('a'); a.href = url; a.download = f.name || 'document'; document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (e) { if (w) w.close(); toast(e.message, 'err'); });
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-file]');
    if (el) { e.preventDefault(); e.stopPropagation(); openFile(el.dataset.file); }
  }, true);
  function confBadge(c) {
    c = c || 'B';
    var m = { A: ['A ลับมาก', 'bad'], B: ['B ภายใน', 'info'], C: ['C เปิดเผย', 'ok'] }[c] || [c, 'muted'];
    return '<span class="badge b-' + m[1] + '" title="ชั้นความลับ">' + m[0] + '</span>';
  }
  function confOpts(val) { var C = S.boot.conf; return Object.keys(C).map(function (k) { return '<option value="' + k + '"' + (k === (val || 'B') ? ' selected' : '') + '>' + h(C[k]) + '</option>'; }).join(''); }
  function cycleText(m) { m = Number(m || 0); return m > 0 ? 'ทุก ' + (m / 12) + ' ปี' : 'ไม่กำหนดรอบ (ทบทวนเมื่อจำเป็น)'; }
  function cycleOpts(val, blank) {
    var list = [[0, 'ไม่กำหนดรอบ (ทบทวนเมื่อจำเป็น)'], [12, '1 ปี'], [24, '2 ปี'], [36, '3 ปี'], [48, '4 ปี'], [60, '5 ปี']];
    return (blank ? '<option value="">' + h(blank) + '</option>' : '') + list.map(function (x) {
      return '<option value="' + x[0] + '"' + (val !== '' && val != null && Number(val) === x[0] ? ' selected' : '') + '>' + x[1] + '</option>';
    }).join('');
  }
  function stepName(k) { return (S.boot.stepRoles || {})[k] || k; }

  function toast(msg, type) {
    var el = document.createElement('div'); el.className = 'toast ' + (type || ''); el.textContent = msg;
    $('#toast-root').appendChild(el); setTimeout(function () { el.remove(); }, type === 'err' ? 6000 : 3500);
  }
  function call(action, payload) {
    return API.call(action, payload).then(function (r) {
      if (r.ok) return r.data;
      if (r.error === 'SESSION_EXPIRED') { API.setToken(''); S.boot = null; render(); throw new Error('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่'); }
      throw new Error(r.error);
    });
  }
  function busy(btn, on) { if (!btn) return; btn.disabled = on; if (on) { btn.dataset.t = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>กำลังบันทึก…'; } else if (btn.dataset.t) btn.innerHTML = btn.dataset.t; }
  function readFile(input) {
    var f = input && input.files && input.files[0];
    if (!f) return Promise.resolve(null);
    var max = (CFG.MAX_FILE_MB || 15) * 1048576;
    if (f.size > max) return Promise.reject(new Error('ไฟล์ใหญ่เกิน ' + (CFG.MAX_FILE_MB || 15) + ' MB'));
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res({ name: f.name, mime: f.type || 'application/octet-stream', data: String(r.result).split(',')[1] }); };
      r.onerror = function () { rej(new Error('อ่านไฟล์ไม่สำเร็จ')); };
      r.readAsDataURL(f);
    });
  }
  function formData(form) {
    var o = {};
    $$('input,select,textarea', form).forEach(function (el) {
      if (!el.name || el.type === 'file') return;
      if (el.type === 'checkbox') { (o[el.name] = o[el.name] || []); if (el.checked) o[el.name].push(el.value); }
      else o[el.name] = el.value;
    });
    return o;
  }
  function opts(list, val, keyF, labelF, blank) {
    return (blank !== undefined ? '<option value="">' + h(blank) + '</option>' : '') + list.map(function (x) {
      var k = keyF(x); return '<option value="' + h(k) + '"' + (String(k) === String(val) ? ' selected' : '') + '>' + h(labelF(x)) + '</option>';
    }).join('');
  }
  function deptOpts(val, blank) { return opts(S.boot.departments, val, function (d) { return d.code; }, function (d) { return d.code + ' — ' + d.nameTh; }, blank); }
  function typeOpts(val, blank) { return opts(S.boot.docTypes, val, function (d) { return d.code; }, function (d) { return d.code + ' — ' + d.nameTh; }, blank); }
  function symOpts(val) { return (S.boot.symbols || ['●', '◐', '-']).map(function (x) { return '<option' + (x === val ? ' selected' : '') + '>' + x + '</option>'; }).join(''); }
  function deptChecks(name, selected) {
    selected = selected || [];
    return '<div class="checks">' + S.boot.departments.map(function (d) {
      return '<label><input type="checkbox" name="' + name + '" value="' + h(d.code) + '"' + (selected.indexOf(d.code) >= 0 ? ' checked' : '') + '> ' + h(d.code) + ' ' + h(d.nameTh) + '</label>';
    }).join('') + '</div>';
  }

  // ------------------------------------------------------------ modal
  function modal(title, body, foot, onMount, wide) {
    var root = $('#modal-root');
    root.innerHTML = '<div class="modal-bg"><div class="modal"' + (wide ? ' style="max-width:820px"' : '') + '><div class="modal-head"><h2>' + h(title) + '</h2><button data-x aria-label="ปิด">×</button></div>' +
      '<div class="modal-body">' + body + '</div>' + (foot ? '<div class="modal-foot">' + foot + '</div>' : '') + '</div></div>';
    var bg = $('.modal-bg', root);
    bg.addEventListener('mousedown', function (e) { if (e.target === bg) closeModal(); });
    $('[data-x]', root).onclick = closeModal;
    if (onMount) onMount($('.modal', root));
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }
  function confirmBox(title, msg, okLabel, fn) {
    modal(title, '<p>' + msg + '</p>', '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>' + h(okLabel) + '</button>', function (m) {
      $('[data-c]', m).onclick = closeModal;
      $('[data-ok]', m).onclick = function () { var b = this; busy(b, true); fn().then(closeModal).catch(function (e) { busy(b, false); toast(e.message, 'err'); }); };
    });
  }

  // ------------------------------------------------------------ icons
  var I = {
    home: 'M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
    docs: 'M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zm7 0v5h5M9 13h6M9 17h6',
    dar: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
    dist: 'M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01',
    review: 'M12 8v4l3 3M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    todo: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2h9',
    chart: 'M11 3.05A9 9 0 1020.95 13H11V3.05zM15 3.5A9 9 0 0120.5 9H15V3.5z',
    plus: 'M12 5v14M5 12h14',
    menu: 'M4 6h16M4 12h16M4 18h16',
    key: 'M15 7a3 3 0 11-3 3M15 7a3 3 0 00-3 3M12 10l-8 8v2h3l1-1v-2h2v-2h2l1.5-1.5',
    out: 'M15 17l5-5-5-5M20 12H9M12 21H5a2 2 0 01-2-2V5a2 2 0 012-2h7',
    admin: 'M10.3 4.3a1.7 1.7 0 013.4 0 1.7 1.7 0 002.6 1.1 1.7 1.7 0 012.4 2.4 1.7 1.7 0 001 2.5 1.7 1.7 0 010 3.4 1.7 1.7 0 00-1 2.6 1.7 1.7 0 01-2.4 2.4 1.7 1.7 0 00-2.6 1 1.7 1.7 0 01-3.4 0 1.7 1.7 0 00-2.5-1 1.7 1.7 0 01-2.4-2.4 1.7 1.7 0 00-1.1-2.6 1.7 1.7 0 010-3.4 1.7 1.7 0 001.1-2.5 1.7 1.7 0 012.4-2.4 1.7 1.7 0 002.5-1.1zM15 12a3 3 0 11-6 0 3 3 0 016 0z'
  };
  function icon(n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + I[n] + '"/></svg>'; }

  // ------------------------------------------------------------ shell (แถบเมนูด้านบน + แถบล่างบนมือถือ)
  function shell(active, inner) {
    var u = me(), c = S.counts || {};
    var todoCount = S.todoCount || 0;
    var nav = [
      ['#/', 'todo', 'งานของฉัน', todoCount],
      ['#/documents', 'docs', 'ทะเบียนเอกสาร'],
      ['#/dars', 'dar', 'คำขอ (DAR)'],
      ['#/distribution', 'dist', 'ควบคุมสำเนา'],
      ['#/reviews', 'review', 'ทบทวน / จัดเก็บ', c.overdue],
      ['#/dashboard', 'chart', 'Dashboard']
    ];
    if (isAdmin()) nav.push(['#/admin', 'admin', 'ตั้งค่า']);
    var tabs = [['#/', 'todo', 'งานของฉัน', todoCount], ['#/documents', 'docs', 'เอกสาร'], ['#/dar-new', 'plus', 'ยื่นคำขอ'], ['#/dars', 'dar', 'คำขอ'], ['', 'menu', 'เมนู']];
    var initials = String(u.name || u.username || '?').replace(/^(นาย|นางสาว|นาง)\s*/, '').trim().charAt(0);
    return '<div class="app-shell"><header class="topnav"><div class="topnav-in">' +
      '<a class="brand" href="#/"><span class="ati-badge"><b>ATi</b></span><span class="brand-t"><b>DCC SYSTEM</b><small>&amp; Standard System</small></span></a>' +
      '<nav class="nav">' + nav.map(function (n) {
        return '<a href="' + n[0] + '" class="' + (active === n[0] ? 'active' : '') + '">' + icon(n[1]) + '<span>' + n[2] + '</span>' + (n[3] ? '<span class="count">' + n[3] + '</span>' : '') + '</a>';
      }).join('') + '</nav>' +
      '<div class="who-wrap"><button class="who-btn" data-act="usermenu" aria-label="บัญชีของฉัน"><span class="avatar">' + h(initials) + '</span><span class="who-t"><b>' + h(u.name) + '</b><small>' + h(S.boot.roles[u.role] || u.role) + ' · ' + h(u.dept) + '</small></span></button>' +
      '<div class="user-menu" id="umenu" hidden><div class="um-head"><b>' + h(u.name) + '</b><div class="small muted">' + h(u.username) + (u.empCode ? ' · ' + h(u.empCode) : '') + '</div></div>' +
      '<a data-act="pw">เปลี่ยนรหัสผ่าน</a><a data-act="logout">ออกจากระบบ</a></div></div>' +
      '</div></header>' +
      (API.demo ? '<div class="demo-banner"><b>โหมดเดโม</b> ข้อมูลตัวอย่างเก็บในเบราว์เซอร์นี้เท่านั้น · ไฟล์แนบจะหายเมื่อรีเฟรช <a data-act="reset">รีเซ็ตข้อมูลตัวอย่าง</a></div>' : '') +
      '<main class="content" id="main">' + inner + '</main>' +
      '<nav class="tabbar">' + tabs.map(function (t) {
        var attr = t[0] ? 'href="' + t[0] + '"' : 'data-act="more" role="button"';
        var on = t[0] ? active === t[0] : ['#/', '#/documents', '#/dars'].indexOf(active) < 0;
        return '<a ' + attr + ' class="' + (on ? 'active' : '') + (t[1] === 'plus' ? ' tab-plus' : '') + '">' + icon(t[1]) + '<span>' + t[2] + '</span>' + (t[3] ? '<i class="dot">' + t[3] + '</i>' : '') + '</a>';
      }).join('') + '</nav>' +
      '<div class="more-sheet" id="more" hidden><div class="ms-panel"><div class="ms-head"><b>' + h(u.name) + '</b><span class="small muted">' + h(S.boot.roles[u.role] || u.role) + ' · ' + h(u.dept) + '</span></div>' +
      nav.map(function (n) { return '<a href="' + n[0] + '" class="' + (active === n[0] ? 'active' : '') + '">' + icon(n[1]) + '<span>' + n[2] + '</span>' + (n[3] ? '<span class="count">' + n[3] + '</span>' : '') + '</a>'; }).join('') +
      '<a data-act="pw">' + icon('key') + '<span>เปลี่ยนรหัสผ่าน</span></a><a data-act="logout">' + icon('out') + '<span>ออกจากระบบ</span></a></div></div></div>';
  }
  function bindShell() {
    $$('[data-act]').forEach(function (el) {
      var a = el.dataset.act;
      if (a === 'logout') el.onclick = function () { call('logout').catch(function () { }); API.setToken(''); S.boot = null; S.todoTab = S.todoQ = null; S.todoCount = 0; location.hash = '#/'; render(); };
      if (a === 'pw') el.onclick = function () { $('#umenu').hidden = true; $('#more').hidden = true; passwordModal(); };
      if (a === 'more') el.onclick = function (e) { e.stopPropagation(); var m = $('#more'); m.hidden = !m.hidden; };
      if (a === 'usermenu') el.onclick = function (e) { e.stopPropagation(); var m = $('#umenu'); m.hidden = !m.hidden; };
      if (a === 'reset') el.onclick = function () { confirmBox('รีเซ็ตข้อมูลตัวอย่าง', 'ข้อมูลเดโมทั้งหมดจะกลับเป็นค่าเริ่มต้น', 'รีเซ็ต', function () { API.resetDemo(); S.boot = null; location.hash = '#/'; render(); return Promise.resolve(); }); };
    });
    document.onclick = function (e) { var m = $('#umenu'); if (m) m.hidden = true; var s = $('#more'); if (s && !s.hidden && (e.target === s || e.target.closest('.ms-panel a'))) s.hidden = true; };
  }
  function loading() { return '<div class="loading"><span class="spin"></span>กำลังโหลด…</div>'; }
  function refreshCounts() { return call('dashboard').then(function (d) { S.counts = d.counts; S.todoCount = todoItems(d).filter(function (i) { return !i.wait; }).length; return d; }); }

  // ------------------------------------------------------------ login (แบบเดียวกับระบบ ATi Training)
  function loginCard(body) {
    return '<div class="login-wrap"><div class="login">' +
      '<div class="brand-row"><span class="ati-badge" aria-hidden="true"><b>ATi</b></span><div><div class="sys">DCC SYSTEM</div><div class="co">' + h(CFG.COMPANY_TH || 'บริษัท อุตสาหกรรม หลอด อลูมิเนียม จำกัด') + '</div></div></div>' +
      '<div class="tag">ระบบควบคุมเอกสาร &amp; Standard System</div><div class="tag-sub">ข้อมูลจัดเก็บใน Google Sheets</div>' +
      body + '<div class="foot">ลืมรหัสผ่าน ติดต่อผู้ดูแลระบบ DCC เพื่อรีเซ็ต</div></div></div>';
  }
  function pwValid(pw) { pw = String(pw || ''); return pw.length >= 8 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw); }
  function renderLogin(notice) {
    app.innerHTML = loginCard(
      (!API.demo && !CFG.API_URL ? '<div class="alert alert-bad" style="margin:14px 0 0"><b>ระบบยังไม่ได้เชื่อมฐานข้อมูล</b><br>ยังไม่ได้ตั้งค่า GAS_URL (URL ของ Google Apps Script) ใน Vercel จึงเข้าสู่ระบบไม่ได้ — ผู้ดูแลระบบทำตาม docs/DEPLOY.md</div>' : '') +
      '<form id="lf" autocomplete="on"><div class="field"><label>ชื่อผู้ใช้</label><input name="username" autocomplete="username" autofocus></div>' +
      '<div class="field"><label>รหัสผ่าน</label><input name="password" type="password" autocomplete="current-password"></div>' +
      '<div class="login-err" id="lerr"' + (notice ? '' : ' hidden') + '>' + h(notice || '') + '</div>' +
      '<button class="btn btn-primary btn-block">เข้าสู่ระบบ</button></form>' +
      (API.demo ? '<div class="demo-users"><b>บัญชีทดลอง</b> (รหัสผ่าน ' + h(DCCMock.DEMO_PASSWORD) + ' ทุกบัญชี) — คลิกเพื่อเข้าระบบ<br>' +
        [['dcc', 'DCC ผู้ควบคุมเอกสาร'], ['qmr', 'QMR'], ['md', 'ผู้บริหาร (MD)'], ['prmgr', 'ผจก.ผลิต'], ['pr01', 'หัวหน้าส่วนผลิต'], ['enmgr', 'ผจก.วิศวกรรม'], ['en01', 'หัวหน้าส่วนวิศวกรรม'], ['qa01', 'หัวหน้า QA'], ['op01', 'พนักงานผลิต']]
          .map(function (x) { return '<button type="button" data-u="' + x[0] + '">' + x[0] + ' · ' + x[1] + '</button>'; }).join('') + '</div>' : ''));
    var f = $('#lf'), err = $('#lerr');
    function showErr(m) { err.textContent = m; err.hidden = !m; }
    function doLogin(user, pw) {
      if (!String(user).trim() || !pw) return showErr('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
      var btn = $('button.btn', f); busy(btn, true); showErr('');
      call('login', { username: String(user).trim(), password: pw }).then(function (r) {
        API.setToken(r.token);
        if (r.forcePasswordChange) return renderForceChange(r.user, pw);
        return loadBoot().then(render);
      }).catch(function (e) { busy(btn, false); btn.innerHTML = 'เข้าสู่ระบบ'; showErr(e.message || 'เข้าสู่ระบบไม่สำเร็จ'); });
    }
    f.onsubmit = function (e) { e.preventDefault(); doLogin(f.username.value, f.password.value); };
    $$('[data-u]').forEach(function (b) { b.onclick = function () { doLogin(b.dataset.u, DCCMock.DEMO_PASSWORD); }; });
  }
  /** บังคับเปลี่ยนรหัสผ่านเมื่อเข้าครั้งแรก / หลังผู้ดูแลรีเซ็ต */
  function renderForceChange(user, oldPw) {
    app.innerHTML = loginCard('<form id="cf"><div class="alert alert-warn" style="margin:0">เข้าสู่ระบบครั้งแรก — กรุณาตั้งรหัสผ่านใหม่ก่อนใช้งาน<div class="small">บัญชี <b>' + h(user.username) + '</b> · ' + h(user.name) + '</div></div>' +
      (oldPw ? '' : '<div class="field"><label>รหัสผ่านปัจจุบัน (ที่ได้รับจากผู้ดูแล)</label><input name="oldPassword" type="password" autocomplete="current-password"></div>') +
      '<div class="field"><label>รหัสผ่านใหม่</label><input name="newPassword" type="password" autocomplete="new-password" autofocus></div>' +
      '<div class="field"><label>ยืนยันรหัสผ่านใหม่</label><input name="confirm" type="password" autocomplete="new-password"></div>' +
      '<div class="small muted">อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข</div><div class="login-err" id="cerr" hidden></div>' +
      '<div class="row2"><button type="button" class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึกรหัสผ่าน</button></div></form>');
    var f = $('#cf'), err = $('#cerr');
    function showErr(m) { err.textContent = m; err.hidden = !m; }
    $('[data-c]', f).onclick = function () { call('logout').catch(function () { }); API.setToken(''); renderLogin(); };
    f.onsubmit = function (e) {
      e.preventDefault();
      var np = f.newPassword.value, op = oldPw || f.oldPassword.value;
      if (!pwValid(np)) return showErr('รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว และมีทั้งตัวอักษรและตัวเลข');
      if (np !== f.confirm.value) return showErr('ยืนยันรหัสผ่านไม่ตรงกัน');
      var btn = $('[data-ok]', f); busy(btn, true); showErr('');
      call('changePassword', { oldPassword: op, newPassword: np }).then(function () { toast('ตั้งรหัสผ่านใหม่เรียบร้อย', 'ok'); return loadBoot().then(render); })
        .catch(function (e2) { busy(btn, false); btn.innerHTML = 'บันทึกรหัสผ่าน'; showErr(e2.message); });
    };
  }
  function loadBoot() { return call('bootstrap').then(function (b) { S.boot = b; return refreshCounts(); }); }
  function passwordModal() {
    modal('เปลี่ยนรหัสผ่าน', '<form id="pf" class="form"><div class="field full"><label>รหัสผ่านเดิม</label><input name="oldPassword" type="password" autocomplete="current-password"></div>' +
      '<div class="field"><label>รหัสผ่านใหม่</label><input name="newPassword" type="password" autocomplete="new-password"></div><div class="field"><label>ยืนยันรหัสผ่านใหม่</label><input name="confirm" type="password" autocomplete="new-password"></div>' +
      '<div class="field full small muted">อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข</div></form>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึก</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var d = formData($('#pf')), b = this;
          if (!pwValid(d.newPassword)) return toast('รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว และมีทั้งตัวอักษรและตัวเลข', 'err');
          if (d.newPassword !== d.confirm) return toast('ยืนยันรหัสผ่านไม่ตรงกัน', 'err');
          busy(b, true);
          call('changePassword', { oldPassword: d.oldPassword, newPassword: d.newPassword }).then(function () { closeModal(); toast('เปลี่ยนรหัสผ่านเรียบร้อย', 'ok'); }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }

  // ------------------------------------------------------------ dashboard
  // ------------------------------------------------------------ งานของฉัน (Worklist / To-Do List) — หน้าแรก
  function todoItems(d) {
    var u = me(), out = [];
    d.myActions.forEach(function (x) {
      out.push({ kind: 'approve', no: x.darNo, date: x.requestDate, ref: x.docNo, title: x.title, who: x.requesterName, status: badge(L.darStatus, x.status),
        sub: L.reqType[x.reqType] + ' · ' + (x.type || ''), btn: x.status === 'PENDING_REVIEW' ? 'ตรวจสอบ' : 'อนุมัติ', href: '#/dar/' + x.id });
    });
    d.myTraining.forEach(function (t) {
      out.push({ kind: 'training', no: t.darNo, date: t.createdAt, ref: t.docNo, title: 'บันทึกการอบรมก่อนประกาศใช้ — แผนก ' + t.dept, who: '', status: badge(L.taskStatus, t.status),
        sub: 'Rev. ' + t.rev, btn: 'บันทึกอบรม', href: '#/dar/' + t.darId });
    });
    d.overdue.concat(d.soon).filter(function (x) { return isAdmin() || x.owner === u.username; }).forEach(function (x) {
      out.push({ kind: 'review', no: x.docNo, date: '', ref: '', title: x.title, who: userName(x.owner), status: dueBadge(x.nextReviewDate),
        sub: 'Rev. ' + x.currentRev + ' · ครบรอบทบทวน', btn: 'ทบทวน', href: '#/doc/' + x.id });
    });
    if (isAdmin()) d.pendingRecall.forEach(function (x) {
      out.push({ kind: 'recall', no: x.docNo + ' / ' + x.copyNo, date: x.issuedDate, ref: '', title: 'เรียกคืนสำเนา Rev. ' + x.rev + ' จากแผนก ' + x.dept, who: x.holder || '', status: '<span class="badge b-bad">รอเรียกคืน</span>',
        sub: 'ควบคุมสำเนา', btn: 'เรียกคืน', href: '#/distribution' });
    });
    d.myOpen.forEach(function (x) {
      out.push({ kind: 'mine', no: x.darNo, date: x.requestDate, ref: x.docNo, title: x.title, who: x.requesterName, status: badge(L.darStatus, x.status),
        sub: L.reqType[x.reqType] + ' · รอผู้อื่นดำเนินการ', btn: 'ติดตาม', href: '#/dar/' + x.id, wait: true });
    });
    return out;
  }
  var TODO_TABS = [['all', 'ทั้งหมด'], ['approve', 'รอตรวจสอบ/อนุมัติ'], ['training', 'รออบรม'], ['review', 'ถึงรอบทบทวน'], ['recall', 'รอเรียกคืน'], ['mine', 'คำขอของฉัน']];
  function pageTodo(main) {
    refreshCounts().then(function (d) {
      var items = todoItems(d), tab = S.todoTab || 'all';
      var cnt = function (k) { return k === 'all' ? items.filter(function (i) { return !i.wait; }).length : items.filter(function (i) { return i.kind === k; }).length; };
      function draw() {
        var q = (S.todoQ || '').toLowerCase();
        var list = items.filter(function (i) { return (tab === 'all' || i.kind === tab) && (!q || (i.no + ' ' + i.ref + ' ' + i.title + ' ' + i.who).toLowerCase().indexOf(q) >= 0); });
        $('#todo-list').innerHTML = list.length ? list.map(function (i) {
          return '<div class="todo-card k-' + i.kind + '" data-href="' + h(i.href) + '">' +
            '<div class="tc-top"><span class="mono tc-no">' + h(i.no) + '</span>' + (i.date ? '<span class="tc-date">' + fd(i.date) + '</span>' : '') + '<span class="tc-status">' + i.status + '</span></div>' +
            '<div class="tc-title">' + (i.ref ? '<span class="mono">' + h(i.ref) + '</span> ' : '') + h(i.title) + '</div>' +
            '<div class="tc-foot"><span class="small muted">' + h(i.sub) + (i.who ? ' · ผู้ขอ/ผู้รับผิดชอบ <b>' + h(i.who) + '</b>' : '') + '</span>' +
            '<button class="btn ' + (i.wait ? '' : 'btn-go') + ' btn-sm">' + h(i.btn) + '</button></div></div>';
        }).join('') : '<div class="todo-empty"><div class="big">✓</div>ไม่มีงานค้างในหมวดนี้</div>';
        $$('#todo-list [data-href]').forEach(function (el) { el.onclick = function () { go(el.dataset.href); }; });
      }
      main.innerHTML = '<div class="page-head"><div><div class="crumbs">สวัสดี ' + h(me().name) + '</div><h1>Worklist / งานของฉัน <span class="count-pill">' + cnt('all') + '</span></h1></div>' +
        '<div class="actions"><a class="btn btn-go" href="#/dar-new">+ ยื่นคำขอ (DAR)</a></div></div>' +
        '<div class="mini-kpis">' +
        [['เอกสารที่ใช้งาน', d.counts.active, '#/documents', ''], ['รอฉันดำเนินการ', cnt('all'), '#/', 'info'], ['เลยกำหนดทบทวน', d.counts.overdue, '#/reviews', d.counts.overdue ? 'bad' : ''], ['คำขอที่เปิดอยู่', d.counts.openDars, '#/dars', '']]
          .map(function (k) { return '<a class="mk ' + k[3] + '" href="' + k[2] + '"><b>' + k[1] + '</b><span>' + k[0] + '</span></a>'; }).join('') + '</div>' +
        '<div class="card todo-wrap"><div class="todo-tools"><div class="chips">' + TODO_TABS.filter(function (t) { return t[0] !== 'recall' || isAdmin(); }).map(function (t) {
          var n = cnt(t[0]);
          return '<button class="chip' + (tab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + (n ? ' <i>' + n + '</i>' : '') + '</button>';
        }).join('') + '</div><input id="todo-q" placeholder="ค้นหาเลขที่ / ชื่อเอกสาร…" value="' + h(S.todoQ || '') + '"></div><div id="todo-list"></div></div>';
      $$('.chip', main).forEach(function (b) { b.onclick = function () { S.todoTab = tab = b.dataset.t; $$('.chip', main).forEach(function (x) { x.classList.toggle('on', x === b); }); draw(); }; });
      $('#todo-q').oninput = function () { S.todoQ = this.value; draw(); };
      draw();
      updateNavCounts();
    }).catch(fail(main));
  }

  // ------------------------------------------------------------ Analytic Dashboard
  var PALETTE = ['#1e3a6e', '#1bbb11', '#f39c12', '#2e86de', '#e74c3c', '#8e44ad', '#16a085', '#7f8c8d'];
  function donut(data, total, label) {
    var keys = Object.keys(data).filter(function (k) { return data[k]; }), sum = keys.reduce(function (a, k) { return a + data[k]; }, 0) || 1, acc = 0, r = 52, C = 2 * Math.PI * r;
    var segs = keys.map(function (k, i) {
      var len = data[k] / sum * C, s = '<circle r="' + r + '" cx="70" cy="70" fill="none" stroke="' + PALETTE[i % PALETTE.length] + '" stroke-width="22" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + h(k) + ': ' + data[k] + '</title></circle>';
      acc += len; return s;
    }).join('');
    return '<div class="donut"><svg viewBox="0 0 140 140" width="150" height="150"><circle r="' + r + '" cx="70" cy="70" fill="none" stroke="#eef1f6" stroke-width="22"/>' + segs +
      '<text x="70" y="68" text-anchor="middle" class="dn-v">' + (total == null ? sum : total) + '</text><text x="70" y="86" text-anchor="middle" class="dn-l">' + h(label) + '</text></svg>' +
      '<ul class="legend">' + keys.map(function (k, i) { return '<li><i style="background:' + PALETTE[i % PALETTE.length] + '"></i>' + h(k) + '<b>' + data[k] + '</b></li>'; }).join('') + '</ul></div>';
  }
  function pageDashboard(main) {
    Promise.all([refreshCounts(), call('listDARs')]).then(function (r) {
      var d = r[0], dars = r[1] || [], c = d.counts;
      var byType = {}; Object.keys(d.byType).forEach(function (k) { byType[k + ' ' + (typeName(k) || '')] = d.byType[k]; });
      var byStatus = {}; dars.forEach(function (x) { var l = (L.darStatus[x.status] || [x.status])[0]; byStatus[l] = (byStatus[l] || 0) + 1; });
      var review = { 'เลยกำหนด': c.overdue }; review['ภายใน ' + S.boot.remindDays + ' วัน'] = c.soon; review['ปกติ'] = Math.max(0, c.active - c.overdue - c.soon);
      var maxDept = Math.max.apply(null, [1].concat(Object.keys(d.byDept).map(function (k) { return d.byDept[k]; })));
      var kpi = function (v, l, cls, href) { return '<div class="kpi ' + cls + '" data-href="' + href + '"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>'; };
      main.innerHTML = '<div class="page-head"><div><div class="crumbs">Analytic Dashboard</div><h1>สรุปภาพรวมระบบเอกสาร</h1></div><div class="actions"><button class="btn" onclick="window.print()">พิมพ์</button></div></div>' +
        '<div class="kpis">' + kpi(c.active, 'เอกสารที่ใช้งาน', 'k-ok', '#/documents') + kpi(c.openDars, 'คำขอที่เปิดอยู่', c.openDars ? 'k-info' : '', '#/dars') +
        kpi(c.pendingTraining, 'รออบรมก่อนประกาศใช้', c.pendingTraining ? 'k-warn' : '', '#/dars') + kpi(c.overdue, 'เลยกำหนดทบทวน', c.overdue ? 'k-bad' : '', '#/reviews') +
        kpi(c.pendingRecall, 'สำเนารอเรียกคืน', c.pendingRecall ? 'k-bad' : '', '#/distribution') + kpi(c.retentionDue, 'ครบอายุจัดเก็บ', c.retentionDue ? 'k-warn' : '', '#/reviews') + '</div>' +
        '<div class="dash-grid">' +
        '<div class="card"><div class="card-head"><h2>เอกสารตามประเภท</h2></div><div class="card-body">' + donut(byType, c.active, 'ฉบับ') + '</div></div>' +
        '<div class="card"><div class="card-head"><h2>สถานะคำขอ (DAR)</h2></div><div class="card-body">' + (dars.length ? donut(byStatus, dars.length, 'คำขอ') : '<div class="empty">ยังไม่มีคำขอ</div>') + '</div></div>' +
        '<div class="card"><div class="card-head"><h2>รอบทบทวนเอกสาร</h2></div><div class="card-body">' + donut(review, c.active, 'ฉบับ') + '</div></div>' +
        '</div><div class="grid g3" style="margin-top:16px"><div class="card"><div class="card-head"><h2>เอกสารแยกตามแผนก</h2></div><div class="card-body">' +
        Object.keys(d.byDept).sort().map(function (k) {
          return '<div class="bar-row"><span>' + h(k) + ' <span class="muted small">' + h(deptName(k)) + '</span></span><div class="bar"><i style="width:' + (d.byDept[k] / maxDept * 100) + '%"></i></div><span class="right mono">' + d.byDept[k] + '</span></div>';
        }).join('') + '</div></div>' +
        '<div class="card"><div class="card-head"><h2>ความเคลื่อนไหวล่าสุด</h2></div>' +
        (d.recent.map(function (l) {
          return '<div class="list-item" style="cursor:default"><div><div>' + h(L.action[l.action] || l.action) + ' <span class="mono small">' + h(l.ref) + '</span></div><div class="small muted">' + h(userName(l.user)) + ' · ' + fdt(l.ts) + '</div></div></div>';
        }).join('') || '<div class="empty">ยังไม่มีข้อมูล</div>') + '</div></div>';
      $$('[data-href]', main).forEach(function (el) { el.onclick = function () { go(el.dataset.href); }; });
      updateNavCounts();
    }).catch(fail(main));
  }
  function darItem(x) {
    return '<div class="list-item" data-href="#/dar/' + h(x.id) + '"><div><span class="mono">' + h(x.darNo) + '</span> · ' + h(L.reqType[x.reqType]) +
      '<div class="small muted">' + (x.docNo ? '<span class="mono">' + h(x.docNo) + '</span> ' : '') + h(x.title) + ' · ' + h(x.requesterName) + '</div></div><div>' + badge(L.darStatus, x.status) + '</div></div>';
  }
  function updateNavCounts() {
    var c = S.counts || {};
    var map = { '#/': S.todoCount || 0, '#/reviews': c.overdue };
    $$('.nav a').forEach(function (a) {
      var v = map[a.getAttribute('href')], el = $('.count', a);
      if (v === undefined) return;
      if (v && !el) { el = document.createElement('span'); el.className = 'count'; a.appendChild(el); }
      if (el) { if (v) el.textContent = v; else el.remove(); }
    });
  }
  function fail(main) { return function (e) { main.innerHTML = '<div class="alert alert-bad">' + h(e.message) + '</div>'; }; }

  // ------------------------------------------------------------ documents
  function pageDocuments(main) {
    main.innerHTML = '<div class="page-head"><div><div class="crumbs">Master List</div><h1>ทะเบียนเอกสาร</h1></div><div class="actions">' +
      '<button class="btn" data-a="csv">ส่งออก CSV</button><button class="btn" data-a="print">พิมพ์</button>' +
      (isAdmin() ? '<button class="btn" data-a="reg">+ ลงทะเบียนเอกสารเดิม</button>' : '') +
      '<a class="btn btn-go" href="#/dar-new">+ ขอออกเอกสารใหม่</a></div></div>' +
      '<div class="print-only"><h2>' + h(CFG.COMPANY_TH) + '</h2><p>ทะเบียนเอกสาร (Master List) — พิมพ์วันที่ ' + fd(today()) + '</p></div>' +
      '<div class="card"><div class="filters"><input type="search" id="fq" placeholder="ค้นหารหัส / ชื่อเอกสาร…" value="' + h(S.docFilter.q) + '">' +
      '<select id="fd">' + deptOpts(S.docFilter.dept, 'ทุกแผนก') + '</select><select id="ft">' + typeOpts(S.docFilter.type, 'ทุกประเภท') + '</select>' +
      '<select id="fs"><option value="">ทุกสถานะ</option>' + ['ACTIVE', 'OBSOLETE', 'DESTROYED'].map(function (k) { return '<option value="' + k + '"' + (S.docFilter.status === k ? ' selected' : '') + '>' + L.docStatus[k][0] + '</option>'; }).join('') + '</select></div>' +
      '<div class="table-wrap" id="dt">' + loading() + '</div></div>';
    var draw = function () {
      var f = S.docFilter, q = f.q.toLowerCase();
      var rows = (S.docs || []).filter(function (d) {
        return (!f.dept || d.dept === f.dept) && (!f.type || d.type === f.type) && (!f.status || d.status === f.status) &&
          (!q || (d.docNo + ' ' + d.title).toLowerCase().indexOf(q) >= 0);
      });
      S.docRows = rows;
      $('#dt').innerHTML = rows.length ? '<table><thead><tr><th>รหัสเอกสาร</th><th>ชื่อเอกสาร</th><th>ประเภท</th><th>แผนก</th><th>Rev.</th><th>ชั้น</th><th>วันที่มีผล</th><th>ทบทวนครั้งถัดไป</th><th>สถานะ</th></tr></thead><tbody>' +
        rows.map(function (d) {
          return '<tr class="click" data-id="' + h(d.id) + '"><td class="mono nowrap">' + h(d.docNo) + '</td><td>' + h(d.title) + '</td><td class="nowrap">' + h(typeName(d.type)) + '</td><td>' + h(d.dept) + '</td><td>' + rev(d.currentRev) + '</td><td>' + confBadge(d.confidentiality) +
            '</td><td class="nowrap">' + fd(d.effectiveDate) + '</td><td class="nowrap">' + dueBadge(d.nextReviewDate, d.status) + '</td><td>' + badge(L.docStatus, d.status) + '</td></tr>';
        }).join('') + '</tbody></table><div class="small muted" style="padding:10px 18px">ทั้งหมด ' + rows.length + ' รายการ</div>' : '<div class="empty">ไม่พบเอกสาร</div>';
      $$('tr[data-id]', main).forEach(function (tr) { tr.onclick = function () { go('#/doc/' + tr.dataset.id); }; });
    };
    $('#fq').oninput = function () { S.docFilter.q = this.value; draw(); };
    $('#fd').onchange = function () { S.docFilter.dept = this.value; draw(); };
    $('#ft').onchange = function () { S.docFilter.type = this.value; draw(); };
    $('#fs').onchange = function () { S.docFilter.status = this.value; draw(); };
    $('[data-a=print]', main).onclick = function () { window.print(); };
    $('[data-a=csv]', main).onclick = function () { exportCsv(S.docRows || []); };
    if (isAdmin()) $('[data-a=reg]', main).onclick = registerModal;
    call('listDocuments').then(function (docs) { S.docs = docs; draw(); }).catch(fail($('#dt')));
  }
  function exportCsv(rows) {
    var head = ['รหัสเอกสาร', 'ชื่อเอกสาร', 'ประเภท', 'แผนก', 'Rev.', 'ชั้นความลับ', 'วันที่มีผล', 'รอบทบทวน', 'ทบทวนครั้งถัดไป', 'ผู้รับผิดชอบ', 'สถานะ'];
    var lines = [head].concat(rows.map(function (d) {
      return [d.docNo, d.title, typeName(d.type), d.dept, "'" + d.currentRev, d.confidentiality || 'B', d.effectiveDate, cycleText(d.reviewMonths), d.nextReviewDate, userName(d.owner), (L.docStatus[d.status] || [d.status])[0]];
    })).map(function (r) { return r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(','); });
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ATi-DCC-MasterList-' + today() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }
  function registerModal() {
    modal('ลงทะเบียนเอกสารเดิมเข้าระบบ', '<div class="alert alert-info" style="margin-bottom:14px">ใช้สำหรับนำเอกสารที่ประกาศใช้อยู่แล้วเข้าระบบครั้งแรก (ไม่ต้องผ่าน DAR)</div>' +
      '<form id="rf" class="form"><div class="field"><label>รหัสเอกสาร <span class="req">*</span></label><input name="docNo" placeholder="เช่น FM-EN-07"></div>' +
      '<div class="field"><label>Rev. ปัจจุบัน <span class="req">*</span></label><input name="currentRev" value="00"></div>' +
      '<div class="field full"><label>ชื่อเอกสาร <span class="req">*</span></label><input name="title"></div>' +
      '<div class="field"><label>ประเภท <span class="req">*</span></label><select name="type">' + typeOpts('', '— เลือก —') + '</select></div>' +
      '<div class="field"><label>แผนกเจ้าของ <span class="req">*</span></label><select name="dept">' + deptOpts('', '— เลือก —') + '</select></div>' +
      '<div class="field"><label>วันที่มีผลบังคับใช้ <span class="req">*</span></label><input type="date" name="effectiveDate"></div>' +
      '<div class="field"><label>ผู้รับผิดชอบ (เจ้าของเอกสาร)</label><select name="owner">' + opts(S.boot.users, me().username, function (u) { return u.username; }, function (u) { return u.name + ' (' + u.username + ')'; }) + '</select></div>' +
      '<div class="field"><label>รอบทบทวน</label><select name="reviewMonths">' + cycleOpts('', 'ตามประเภทเอกสาร') + '</select></div>' +
      '<div class="field"><label>ทบทวนครั้งถัดไป</label><input type="date" name="nextReviewDate"><div class="hint">เว้นว่าง = วันที่มีผล + รอบทบทวน</div></div>' +
      '<div class="field"><label>ชั้นความลับ</label><select name="confidentiality">' + confOpts('B') + '</select></div>' +
      '<div class="field"><label>แหล่งที่มา (เฉพาะเอกสารภายนอก EX)</label><input name="source" placeholder="เช่น สมอ., ลูกค้า, ผู้ผลิตเครื่องจักร"></div>' +
      '<div class="field full"><label>ไฟล์ต้นฉบับ (PDF แนะนำ)</label><input type="file" name="file"></div>' +
      '<div class="field full"><label>แผนกที่ถือสำเนาควบคุมอยู่</label>' + deptChecks('distributeTo') + '</div>' +
      '<div class="field"><label>สัญลักษณ์ผู้ถือ (ตาม FM-MG-03)</label><select name="symbol">' + symOpts('●') + '</select></div></form>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึก</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var b = this, form = $('#rf', m), d = formData(form);
          busy(b, true);
          readFile($('input[type=file]', form)).then(function (file) { d.file = file; return call('registerExisting', d); })
            .then(function (doc) { closeModal(); toast('ลงทะเบียน ' + doc.docNo + ' แล้ว', 'ok'); go('#/doc/' + doc.id); })
            .catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      }, true);
  }

  // ------------------------------------------------------------ document detail
  function pageDoc(main, id) {
    call('getDocument', { id: id }).then(function (r) {
      var d = r.doc, p = r.perms;
      main.innerHTML = '<div class="page-head"><div><div class="crumbs"><a href="#/documents">ทะเบียนเอกสาร</a> / ' + h(d.docNo) + '</div>' +
        '<h1><span class="mono">' + h(d.docNo) + '</span> ' + rev(d.currentRev) + ' ' + badge(L.docStatus, d.status) + '</h1><div style="margin-top:4px;font-size:16px">' + h(d.title) + '</div></div>' +
        '<div class="actions">' +
        (p.canMarkReviewed ? '<button class="btn" data-a="reviewed">✓ ยืนยันทบทวนแล้ว</button>' : '') +
        (p.canRequest ? '<a class="btn" href="#/dar-new?type=CANCEL&doc=' + h(d.id) + '">ขอยกเลิก</a><a class="btn btn-go" href="#/dar-new?type=REVISE&doc=' + h(d.id) + '">ขอแก้ไขเอกสาร</a>' : '') +
        '</div></div>' +
        '<div class="grid g3"><div class="card"><div class="card-head"><h2>ข้อมูลเอกสาร</h2>' + (p.isAdmin ? '<button class="btn btn-sm" data-a="edit">แก้ไขข้อมูล</button>' : '') + '</div><div class="card-body"><dl class="kv">' +
        '<dt>ประเภท</dt><dd>' + h(d.type) + ' — ' + h(typeName(d.type)) + '</dd><dt>แผนกเจ้าของ</dt><dd>' + h(d.dept) + ' — ' + h(deptName(d.dept)) + '</dd>' +
        '<dt>ผู้รับผิดชอบ</dt><dd>' + h(userName(d.owner)) + '</dd><dt>วันที่มีผล</dt><dd>' + fd(d.effectiveDate) + '</dd>' +
        '<dt>ชั้นความลับ</dt><dd>' + confBadge(d.confidentiality) + '</dd>' + (d.source ? '<dt>แหล่งที่มา</dt><dd>' + h(d.source) + '</dd>' : '') +
        '<dt>รอบทบทวน</dt><dd>' + cycleText(d.reviewMonths) + '</dd><dt>ทบทวนครั้งถัดไป</dt><dd>' + dueBadge(d.nextReviewDate, d.status) + '</dd>' +
        '<dt>ระยะเวลาจัดเก็บ</dt><dd>' + h(d.retentionYears) + ' ปี หลังยกเลิก' + (d.obsoleteDate ? ' (ยกเลิก ' + fd(d.obsoleteDate) + ')' : '') + '</dd>' +
        '<dt>ไฟล์ฉบับปัจจุบัน</dt><dd>' + fileLink(d, 'เปิดเอกสาร Rev.' + h(d.currentRev)) + '</dd></dl></div></div>' +
        '<div class="card"><div class="card-head"><h2>สำเนาควบคุมที่แจกจ่าย</h2>' + (p.isAdmin && d.status === 'ACTIVE' ? '<button class="btn btn-sm" data-a="issue">+ แจกจ่าย</button>' : '') + '</div>' +
        (r.distribution.length ? '<table><thead><tr><th>สำเนา</th><th></th><th>แผนก</th><th>สถานะ</th>' + (p.isAdmin ? '<th></th>' : '') + '</tr></thead><tbody>' + r.distribution.map(function (x) {
          return '<tr><td class="nowrap">' + rev(x.rev) + ' <span class="mono">' + h(x.copyNo) + '</span>' + (x.copyType === 'UNCONTROLLED' ? '<div><span class="badge b-muted">Uncontrolled</span></div>' : '') + '</td><td class="sym">' + h(x.symbol || '') + '</td><td>' + h(x.dept) + (x.holder ? '<div class="small muted">' + h(x.holder) + '</div>' : '') + '</td><td>' + badge(L.distStatus, x.status) +
            (x.status === 'RECALLED' ? '<div class="small muted">' + fd(x.recalledDate) + '</div>' : '') + '</td>' +
            (p.isAdmin ? '<td class="nowrap"><button class="btn btn-sm" data-copy="' + h(x.id) + '" title="แก้ไขสัญลักษณ์/ผู้ถือ">✎</button> ' + (x.status !== 'RECALLED' ? '<button class="btn btn-sm" data-recall="' + h(x.id) + '">เรียกคืน</button>' : '') + '</td>' : '') + '</tr>';
        }).join('') + '</tbody></table>' : '<div class="empty">ยังไม่มีการแจกจ่าย</div>') + '</div></div>' +
        '<div class="card"><div class="card-head"><h2>ประวัติการแก้ไข (Revision History)</h2></div><div class="table-wrap"><table><thead><tr><th>Rev.</th><th>วันที่มีผล</th><th>รายละเอียดการเปลี่ยนแปลง</th><th>DAR</th><th>อนุมัติโดย</th><th>ไฟล์</th><th>สถานะ</th></tr></thead><tbody>' +
        r.revisions.map(function (x) {
          return '<tr><td>' + rev(x.rev) + '</td><td class="nowrap">' + fd(x.effectiveDate) + '</td><td>' + h(x.changeDesc) + '</td><td class="mono small nowrap">' + h(x.darNo || '-') + '</td><td>' + h(userName(x.approvedBy)) +
            '</td><td>' + fileLink(x) + '</td><td>' + badge(L.revStatus, x.status) + (x.obsoleteDate ? '<div class="small muted">' + fd(x.obsoleteDate) + '</div>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div></div>' +
        '<div class="card"><div class="card-head"><h2>บันทึกการทบทวนเอกสาร</h2><span class="small muted">แทนแบบฟอร์ม FM-MG-42</span></div>' +
        (r.reviews.length ? '<div class="table-wrap"><table><thead><tr><th>วันที่ทบทวน</th><th>Rev.</th><th>ผล</th><th>ผู้ทบทวน</th><th>บันทึก</th><th>รอบถัดไป</th></tr></thead><tbody>' + r.reviews.map(function (x) {
          return '<tr><td class="nowrap">' + fd(x.reviewDate) + '</td><td>' + rev(x.rev) + '</td><td>' + (x.result === 'NO_CHANGE' ? '<span class="badge b-ok">คงเดิม ไม่ต้องแก้ไข</span>' : h(x.result)) + '</td><td class="nowrap">' + h(userName(x.reviewer)) + '</td><td>' + h(x.note || '-') + '</td><td class="nowrap">' + (x.nextReviewDate ? fd(x.nextReviewDate) : '<span class="muted small">ตามความจำเป็น</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty">ยังไม่มีบันทึกการทบทวน</div>') + '</div>' +
        (r.dars.length ? '<div class="card"><div class="card-head"><h2>คำขอที่เกี่ยวข้อง</h2></div>' + r.dars.map(darItem).join('') + '</div>' : '');
      $$('[data-href]', main).forEach(function (el) { el.onclick = function () { go(el.dataset.href); }; });
      var a = function (k) { return $('[data-a=' + k + ']', main); };
      if (a('reviewed')) a('reviewed').onclick = function () { reviewedModal(d); };
      if (a('edit')) a('edit').onclick = function () { editDocModal(d); };
      if (a('issue')) a('issue').onclick = function () { issueModal(d); };
      $$('[data-recall]', main).forEach(function (b) { b.onclick = function () { recallBox(b.dataset.recall); }; });
      $$('[data-copy]', main).forEach(function (b) { b.onclick = function () { copyModal(r.distribution.filter(function (x) { return x.id === b.dataset.copy; })[0]); }; });
    }).catch(fail(main));
  }
  function copyModal(x) {
    modal('สำเนา ' + x.docNo + ' Rev.' + x.rev + ' ' + x.copyNo, '<form id="cf" class="form"><div class="field"><label>สัญลักษณ์ผู้ถือ</label><select name="symbol">' + symOpts(x.symbol) + '</select></div>' +
      '<div class="field"><label>แผนก</label><input value="' + h(x.dept + ' ' + deptName(x.dept)) + '" readonly></div>' +
      '<div class="field full"><label>ผู้ถือ / จุดติดตั้ง</label><input name="holder" value="' + h(x.holder) + '"></div><div class="field full"><label>หมายเหตุ</label><input name="note" value="' + h(x.note) + '"></div></form>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึก</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var b = this, v = formData($('#cf', m)); v.id = x.id; busy(b, true);
          call('updateCopy', v).then(function () { closeModal(); toast('บันทึกแล้ว', 'ok'); render(); }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }
  function reviewedModal(d) {
    modal('ยืนยันการทบทวนเอกสาร', '<p><b class="mono">' + h(d.docNo) + '</b> ' + h(d.title) + '</p><p class="muted">ยืนยันว่าทบทวนเนื้อหาแล้ว <b>ยังเหมาะสม ไม่ต้องแก้ไข</b> — ระบบจะบันทึกผลแทน FM-MG-42' + (Number(d.reviewMonths) > 0 ? ' และเลื่อนรอบทบทวนถัดไป ' + cycleText(d.reviewMonths) : '') + ' (ถ้าต้องแก้ไข ให้ยื่น DAR แทน)</p>' +
      '<div class="field"><label>บันทึกผลการทบทวน</label><textarea id="rn" placeholder="เช่น ทบทวนร่วมกับทีมผลิต เนื้อหายังถูกต้อง"></textarea></div>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-ok" data-ok>ยืนยันทบทวนแล้ว</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var b = this; busy(b, true);
          call('markReviewed', { docId: d.id, note: $('#rn', m).value }).then(function (r) { closeModal(); toast(r.nextReviewDate ? 'บันทึกแล้ว รอบถัดไป ' + fd(r.nextReviewDate) : 'บันทึกผลการทบทวนแล้ว', 'ok'); refreshCounts().then(updateNavCounts); render(); })
            .catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }
  function editDocModal(d) {
    modal('แก้ไขข้อมูลทะเบียน ' + d.docNo, '<form id="ef" class="form"><div class="field full"><label>ชื่อเอกสาร</label><input name="title" value="' + h(d.title) + '"></div>' +
      '<div class="field"><label>ผู้รับผิดชอบ</label><select name="owner">' + opts(S.boot.users, d.owner, function (u) { return u.username; }, function (u) { return u.name + ' (' + u.username + ')'; }) + '</select></div>' +
      '<div class="field"><label>รอบทบทวน (ตั้งเฉพาะเอกสารนี้ได้)</label><select name="reviewMonths">' + cycleOpts(d.reviewMonths) + '</select></div>' +
      '<div class="field"><label>ทบทวนครั้งถัดไป</label><input type="date" name="nextReviewDate" value="' + h(d.nextReviewDate) + '"><div class="hint">เปลี่ยนรอบแล้วเว้นวันที่เดิมไว้ = คำนวณใหม่ให้</div></div>' +
      '<div class="field"><label>ชั้นความลับ</label><select name="confidentiality">' + confOpts(d.confidentiality) + '</select></div>' +
      '<div class="field"><label>แหล่งที่มา (เอกสารภายนอก)</label><input name="source" value="' + h(d.source || '') + '"></div>' +
      '<div class="field"><label>ระยะเวลาจัดเก็บหลังยกเลิก (ปี)</label><input type="number" name="retentionYears" value="' + h(d.retentionYears) + '"></div>' +
      '<div class="field full"><label>แทนที่ไฟล์ฉบับปัจจุบัน (Rev.' + h(d.currentRev) + ')</label><input type="file" name="file"><div class="hint">ใช้กรณีแนบไฟล์ผิด/สแกนใหม่เท่านั้น — การแก้ไขเนื้อหาต้องผ่าน DAR</div></div></form>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึก</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var b = this, form = $('#ef', m), x = formData(form); x.id = d.id; busy(b, true);
          readFile($('input[type=file]', form)).then(function (f) { x.file = f; return call('updateDocument', x); })
            .then(function () { closeModal(); toast('บันทึกแล้ว', 'ok'); render(); }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }
  function issueModal(d) {
    modal('แจกจ่ายสำเนา ' + d.docNo + ' Rev.' + d.currentRev, '<form id="if" class="form"><div class="field"><label>แผนกที่รับ <span class="req">*</span></label><select name="dept">' + deptOpts('', '— เลือก —') + '</select></div>' +
      '<div class="field"><label>สัญลักษณ์ผู้ถือ</label><select name="symbol">' + symOpts('●') + '</select></div>' +
      '<div class="field"><label>ชนิดสำเนา</label><select name="copyType"><option value="CONTROLLED">Controlled — ต้องเรียกคืนเมื่อแก้ไข</option><option value="UNCONTROLLED">Uncontrolled — อ้างอิง/อบรม/ภายนอก</option></select></div>' +
      '<div class="field"><label>ผู้ถือ / จุดติดตั้ง</label><input name="holder" placeholder="เช่น ไลน์ผลิต 3, บอร์ดหน้าเครื่อง"></div><div class="field full"><label>หมายเหตุ</label><input name="note"></div></form>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>แจกจ่าย</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var b = this, x = formData($('#if', m)); x.docId = d.id; busy(b, true);
          call('issueCopy', x).then(function (r) { closeModal(); toast('ออกสำเนา ' + r.copyNo + ' ให้ ' + r.dept + ' แล้ว', 'ok'); render(); }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }
  function recallBox(id) {
    confirmBox('เรียกคืนสำเนา', 'ยืนยันว่าได้รับสำเนาคืนและทำเครื่องหมาย "ยกเลิก/OBSOLETE" หรือทำลายแล้ว', 'ยืนยันเรียกคืน', function () {
      return call('recallCopy', { id: id }).then(function () { toast('บันทึกการเรียกคืนแล้ว', 'ok'); refreshCounts().then(updateNavCounts); render(); });
    });
  }

  // ------------------------------------------------------------ DAR list
  function pageDars(main) {
    var tabs = [['mine-action', 'รอฉันดำเนินการ'], ['open', 'กำลังดำเนินการ'], ['mine', 'คำขอของฉัน'], ['all', 'ทั้งหมด']];
    main.innerHTML = '<div class="page-head"><div><div class="crumbs">Document Action Request</div><h1>คำขอดำเนินการเอกสาร (DAR)</h1></div><div class="actions"><a class="btn btn-go" href="#/dar-new">+ ยื่นคำขอ</a></div></div>' +
      '<div class="card"><div class="filters"><div class="seg">' + tabs.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (S.darTab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div></div><div class="table-wrap" id="dl">' + loading() + '</div></div>';
    var list = [];
    var draw = function () {
      var u = me(), rows = list.filter(function (d) {
        if (S.darTab === 'mine-action') return d.canAct;
        if (S.darTab === 'open') return d.status === 'PENDING_REVIEW' || d.status === 'PENDING_APPROVAL' || d.status === 'PENDING_TRAINING';
        if (S.darTab === 'mine') return d.requester === u.username;
        return true;
      });
      $('#dl').innerHTML = rows.length ? '<table><thead><tr><th>เลขที่ DAR</th><th>ประเภทคำขอ</th><th>เอกสาร</th><th>แผนก</th><th>ผู้ขอ</th><th>วันที่ขอ</th><th>สถานะ</th></tr></thead><tbody>' + rows.map(function (d) {
        return '<tr class="click" data-id="' + h(d.id) + '"><td class="mono nowrap">' + h(d.darNo) + '</td><td class="nowrap">' + h(L.reqType[d.reqType]) + '</td><td>' + (d.docNo ? '<span class="mono">' + h(d.docNo) + '</span> ' : '') + h(d.title) +
          '</td><td>' + h(d.dept) + '</td><td class="nowrap">' + h(d.requesterName) + '</td><td class="nowrap">' + fd(d.requestDate) + '</td><td>' + badge(L.darStatus, d.status) + '</td></tr>';
      }).join('') + '</tbody></table>' : '<div class="empty">ไม่มีรายการ</div>';
      $$('tr[data-id]', main).forEach(function (tr) { tr.onclick = function () { go('#/dar/' + tr.dataset.id); }; });
    };
    $$('[data-t]', main).forEach(function (b) { b.onclick = function () { S.darTab = b.dataset.t; $$('[data-t]', main).forEach(function (x) { x.classList.toggle('on', x === b); }); draw(); }; });
    call('listDARs').then(function (r) { list = r; if (S.darTab === 'mine-action' && !r.some(function (d) { return d.canAct; })) { S.darTab = 'open'; $$('[data-t]', main).forEach(function (x) { x.classList.toggle('on', x.dataset.t === 'open'); }); } draw(); }).catch(fail($('#dl')));
  }

  // ------------------------------------------------------------ DAR new
  function pageDarNew(main, query) {
    var q = {}; String(query || '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) q[p[0]] = decodeURIComponent(p[1] || ''); });
    call('listDocuments').then(function (docs) {
      var active = docs.filter(function (d) { return d.status === 'ACTIVE'; });
      var type = q.type || 'NEW';
      main.innerHTML = '<div class="page-head"><div><div class="crumbs"><a href="#/dars">คำขอ (DAR)</a> / ยื่นคำขอใหม่</div><h1>ยื่นคำขอดำเนินการเอกสาร</h1></div></div>' +
        '<div class="card"><div class="card-body"><form id="nf" class="form">' +
        '<div class="field full"><label>ประเภทคำขอ</label><div class="seg" id="rt">' + ['NEW', 'REVISE', 'CANCEL'].map(function (k) { return '<button type="button" data-k="' + k + '" class="' + (type === k ? 'on' : '') + '">' + L.reqType[k] + '</button>'; }).join('') + '</div></div>' +
        '<div class="field full x-doc"><label>เอกสารที่ต้องการ<span class="x-verb">แก้ไข</span> <span class="req">*</span></label><select name="docId">' +
        opts(active, q.doc, function (d) { return d.id; }, function (d) { return d.docNo + ' Rev.' + d.currentRev + ' — ' + d.title; }, '— เลือกเอกสาร —') + '</select></div>' +
        '<div class="field full x-new"><label>ชื่อเอกสาร <span class="req">*</span></label><input name="title" placeholder="เช่น วิธีปฏิบัติงานการตั้งค่าเครื่องพิมพ์"></div>' +
        '<div class="field x-new"><label>ประเภทเอกสาร <span class="req">*</span></label><select name="type">' + typeOpts('', '— เลือก —') + '</select></div>' +
        '<div class="field x-new"><label>แผนกเจ้าของเอกสาร <span class="req">*</span></label><select name="dept">' + deptOpts(me().dept, '— เลือก —') + '</select><div class="hint">ระบบจะออกเลขที่เอกสารให้อัตโนมัติเมื่ออนุมัติ (เช่น WI-PD-03)</div></div>' +
        '<div class="field full"><label>เหตุผลของคำขอ <span class="req">*</span></label><textarea name="reason" placeholder="เหตุผล/ที่มา เช่น เปลี่ยนวิธีการทำงาน, ข้อพบจาก Audit, ลูกค้าร้องขอ"></textarea></div>' +
        '<div class="field full x-chg"><label>รายละเอียดการแก้ไข <span class="req x-reqchg">*</span></label><textarea name="changeDesc" placeholder="ระบุข้อ/หน้าที่แก้ไข เดิม → ใหม่"></textarea></div>' +
        '<div class="field x-file"><label>ไฟล์ร่างเอกสาร <span class="req">*</span></label><input type="file" name="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.png"><div class="hint">PDF, Word, Excel ไม่เกิน ' + (CFG.MAX_FILE_MB || 15) + ' MB</div></div>' +
        '<div class="field"><label>วันที่ต้องการให้มีผล</label><input type="date" name="effectiveDate"><div class="hint">เว้นว่าง = มีผลวันที่อนุมัติ (หรือวันที่อบรมครบ)</div></div>' +
        '<div class="field x-file"><label>ชั้นความลับ</label><select name="confidentiality" id="cfs">' + confOpts('B') + '</select></div>' +
        '<div class="field x-file"><label>ต้องอบรมผู้เกี่ยวข้องก่อนประกาศใช้?</label><select name="trainingRequired"><option value="Y">ใช่ — ประกาศใช้เมื่อทุกแผนกอบรมครบ</option><option value="N">ไม่ต้อง</option></select></div>' +
        '<div class="field full x-dist"><label>แผนกที่ต้องได้รับสำเนาควบคุม</label>' + deptChecks('distributeTo', q.doc ? [] : [me().dept]) + '<div class="hint x-dist-hint">กรณีแก้ไข ระบบจะแจกจ่ายให้แผนกที่ถือ Rev. เดิมอยู่โดยอัตโนมัติ</div></div>' +
        '</form></div><div class="modal-foot"><a class="btn" href="#/dars">ยกเลิก</a><button class="btn btn-primary" id="sub">ส่งคำขอ</button></div></div>';
      var form = $('#nf');
      var apply = function () {
        $$('.x-new', form).forEach(function (el) { el.style.display = type === 'NEW' ? '' : 'none'; });
        $$('.x-doc', form).forEach(function (el) { el.style.display = type === 'NEW' ? 'none' : ''; });
        $$('.x-file,.x-dist', form).forEach(function (el) { el.style.display = type === 'CANCEL' ? 'none' : ''; });
        $('.x-chg', form).style.display = type === 'CANCEL' ? 'none' : '';
        $('.x-reqchg', form).style.display = type === 'REVISE' ? '' : 'none';
        $('.x-verb', form).textContent = type === 'CANCEL' ? 'ยกเลิก' : 'แก้ไข';
        $('.x-dist-hint', form).style.display = type === 'REVISE' ? '' : 'none';
      };
      $$('#rt button').forEach(function (b) { b.onclick = function () { type = b.dataset.k; $$('#rt button').forEach(function (x) { x.classList.toggle('on', x === b); }); apply(); }; });
      var syncConf = function () { var doc = active.filter(function (x) { return x.id === form.docId.value; })[0]; if (doc && type !== 'NEW') $('#cfs').value = doc.confidentiality || 'B'; };
      form.docId.onchange = syncConf; syncConf();
      apply();
      $('#sub').onclick = function () {
        var b = this, d = formData(form); d.reqType = type;
        if (type !== 'CANCEL' && !$('input[type=file]', form).files.length) return toast('กรุณาแนบไฟล์ร่างเอกสาร', 'err');
        busy(b, true);
        readFile($('input[type=file]', form)).then(function (f) { d.file = f; return call('createDAR', d); })
          .then(function (r) { toast('ส่งคำขอ ' + r.darNo + ' แล้ว', 'ok'); refreshCounts().then(updateNavCounts); go('#/dar/' + r.id); })
          .catch(function (e) { busy(b, false); toast(e.message, 'err'); });
      };
    }).catch(fail(main));
  }

  // ------------------------------------------------------------ DAR detail
  function pageDar(main, id) {
    call('getDAR', { id: id }).then(function (d) {
      var st = d.status, rej = st === 'REJECTED';
      var rejAt = rej ? (d.approveComment || d.approver ? 3 : 2) : 0;
      var needTr = d.trainingRequired === 'Y' && d.reqType !== 'CANCEL';
      var trDone = (d.training || []).filter(function (t) { return t.status === 'DONE'; }).length;
      var step = function (n, title, who, when, done, cur) {
        var cls = rejAt === n ? 'rej' : done ? 'done' : cur ? 'cur' : '';
        return '<div class="step ' + cls + '"><div class="dot">' + (rejAt === n ? '✕' : done ? '✓' : n) + '</div><b>' + title + '</b>' + (who ? h(who) + '<br>' : '') + (when ? fd(when) : '') + '</div>';
      };
      var actionBox = '';
      if (d.canReview || d.canApprove) {
        var isRev = d.canReview;
        actionBox = '<div class="card"><div class="card-head"><h2>' + (isRev ? 'ตรวจสอบคำขอ (' + h(stepName(d.reviewStep)) + ')' : 'พิจารณาอนุมัติ (' + h(stepName(d.approveStep)) + ')') + '</h2></div><div class="card-body">' +
          (isRev ? '' : '<div class="alert alert-info" style="margin-bottom:12px">เมื่ออนุมัติ ระบบจะ' + ({ NEW: 'ออกเลขที่เอกสารและประกาศใช้ Rev.00', REVISE: 'ประกาศใช้ Rev. ใหม่ เปลี่ยน Rev. เดิมเป็น Obsolete และสั่งเรียกคืนสำเนาเดิม', CANCEL: 'ยกเลิกเอกสารและสั่งเรียกคืนสำเนาควบคุมทั้งหมด' })[d.reqType] + ' โดยอัตโนมัติ' + (d.reqType !== 'CANCEL' ? ' — ถ้าเลือกให้อบรมก่อน ระบบจะรอจนทุกแผนกบันทึกการอบรมครบ' : '') + '</div>') +
          (!isRev && d.reqType !== 'CANCEL' ? '<div class="field" style="margin-bottom:10px"><label>อบรมก่อนประกาศใช้</label><select id="trq"><option value="Y"' + (d.trainingRequired !== 'N' ? ' selected' : '') + '>ต้องอบรมทุกแผนกที่ได้รับสำเนาก่อน</option><option value="N"' + (d.trainingRequired === 'N' ? ' selected' : '') + '>ไม่ต้องอบรม — ประกาศใช้ทันที</option></select></div>' : '') +
          '<div class="field"><label>ความเห็น</label><textarea id="cm" placeholder="' + (isRev ? 'ความเห็นการตรวจสอบ' : 'ความเห็นผู้อนุมัติ') + ' (จำเป็นเมื่อไม่อนุมัติ)"></textarea></div>' +
          '<div class="actions" style="margin-top:12px;justify-content:flex-end"><button class="btn btn-bad" data-d="reject">' + (isRev ? 'ส่งกลับ / ไม่ผ่าน' : 'ไม่อนุมัติ') + '</button>' +
          '<button class="btn btn-go" data-d="approve">' + (isRev ? 'ตรวจสอบผ่าน ส่งอนุมัติ' : 'อนุมัติและประกาศใช้') + '</button></div></div></div>';
      }
      main.innerHTML = '<div class="page-head"><div><div class="crumbs"><a href="#/dars">คำขอ (DAR)</a> / ' + h(d.darNo) + '</div><h1><span class="mono">' + h(d.darNo) + '</span> ' + badge(L.darStatus, st) + '</h1>' +
        '<div style="margin-top:4px">' + h(L.reqType[d.reqType]) + '</div></div>' + (d.docId ? '<div class="actions"><a class="btn" href="#/doc/' + h(d.docId) + '">ดูเอกสาร ' + h(d.docNo) + '</a></div>' : '') + '</div>' +
        '<div class="card"><div class="card-body"><div class="steps">' +
        step(1, 'ยื่นคำขอ', d.requesterName, d.requestDate, true, false) +
        step(2, 'ตรวจสอบ: ' + stepName(d.reviewStep), d.reviewer ? userName(d.reviewer) : '', d.reviewDate, !!d.reviewDate && rejAt !== 2, st === 'PENDING_REVIEW') +
        step(3, 'อนุมัติ: ' + stepName(d.approveStep), d.approver ? userName(d.approver) : '', d.approveDate, st === 'APPROVED' || st === 'PENDING_TRAINING', st === 'PENDING_APPROVAL') +
        (needTr ? step(4, 'อบรมก่อนใช้', (d.training || []).length ? trDone + '/' + d.training.length + ' แผนก' : '', '', st === 'APPROVED', st === 'PENDING_TRAINING') : '') +
        step(needTr ? 5 : 4, 'ประกาศใช้ / แจกจ่าย', st === 'APPROVED' ? (d.reqType === 'CANCEL' ? 'ยกเลิกเอกสาร' : d.docNo + ' Rev.' + d.resultRev) : '', st === 'APPROVED' ? d.effectiveDate : '', st === 'APPROVED', false) +
        '</div></div></div>' +
        '<div class="grid g3"><div class="card"><div class="card-head"><h2>รายละเอียดคำขอ</h2></div><div class="card-body"><dl class="kv">' +
        '<dt>เอกสาร</dt><dd>' + (d.docNo ? '<b class="mono">' + h(d.docNo) + '</b> ' : '<span class="muted">(ออกเลขเมื่ออนุมัติ)</span> ') + h(d.title) + '</dd>' +
        '<dt>ประเภท / แผนก</dt><dd>' + h(typeName(d.type)) + ' · ' + h(d.dept) + ' ' + h(deptName(d.dept)) + '</dd>' +
        '<dt>ผู้ขอ</dt><dd>' + h(d.requesterName) + ' (' + h(d.requester) + ') · ' + fd(d.requestDate) + '</dd>' +
        '<dt>เหตุผล</dt><dd><div class="note">' + h(d.reason) + '</div></dd>' +
        (d.changeDesc ? '<dt>รายละเอียดการแก้ไข</dt><dd><div class="note">' + h(d.changeDesc) + '</div></dd>' : '') +
        '<dt>วันที่ต้องการให้มีผล</dt><dd>' + (d.effectiveDate ? fd(d.effectiveDate) : 'วันที่อนุมัติ') + '</dd>' +
        (d.reqType !== 'CANCEL' ? '<dt>ชั้นความลับ</dt><dd>' + confBadge(d.confidentiality) + '</dd><dt>อบรมก่อนใช้</dt><dd>' + (needTr ? 'ต้องอบรม' : 'ไม่ต้อง') + '</dd>' +
          '<dt>แจกจ่ายให้</dt><dd>' + (d.distributeTo ? h(d.distributeTo.split(',').join(', ')) : '-') + '</dd><dt>ไฟล์ร่าง</dt><dd>' + fileLink(d) + '</dd>' : '') +
        '</dl></div></div><div>' +
        (d.reviewComment || d.approveComment ? '<div class="card"><div class="card-head"><h2>ความเห็น</h2></div><div class="card-body">' +
          (d.reviewComment ? '<div class="small muted">ผู้ตรวจสอบ — ' + h(userName(d.reviewer)) + '</div><div class="note" style="margin:4px 0 12px">' + h(d.reviewComment) + '</div>' : '') +
          (d.approveComment ? '<div class="small muted">ผู้อนุมัติ — ' + h(userName(d.approver)) + '</div><div class="note" style="margin-top:4px">' + h(d.approveComment) + '</div>' : '') + '</div></div>' : '') +
        actionBox + (!actionBox && (st === 'PENDING_REVIEW' || st === 'PENDING_APPROVAL') ? '<div class="alert alert-warn">' + (st === 'PENDING_REVIEW' ? 'รอ' + h(stepName(d.reviewStep)) + ' ตรวจสอบ' : 'รอ' + h(stepName(d.approveStep)) + ' อนุมัติ') + '</div>' : '') +
        '</div></div>' +
        ((d.training || []).length ? '<div class="card"><div class="card-head"><h2>อบรมก่อนประกาศใช้</h2>' + (st === 'PENDING_TRAINING' ? '<span class="small muted">เอกสารจะประกาศใช้อัตโนมัติเมื่อทุกแผนกบันทึกครบ</span>' : '') + '</div><div class="table-wrap"><table><thead><tr><th>แผนก</th><th>สถานะ</th><th>วันที่อบรม</th><th>เลขที่บันทึก / หมายเหตุ</th><th>บันทึกโดย</th><th></th></tr></thead><tbody>' +
          d.training.map(function (t) {
            return '<tr><td>' + h(t.dept) + ' ' + h(deptName(t.dept)) + '</td><td>' + badge(L.taskStatus, t.status) + '</td><td class="nowrap">' + (t.completedDate ? fd(t.completedDate) : '-') + '</td><td>' + h([t.ref, t.note].filter(String).join(' · ') || '-') + '</td><td class="nowrap">' + (t.completedBy ? h(userName(t.completedBy)) : '-') + '</td><td>' +
              (t.canComplete ? '<button class="btn btn-sm btn-ok" data-task="' + h(t.id) + '">บันทึกอบรมแล้ว</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div></div>' : '');
      $$('[data-d]', main).forEach(function (b) {
        b.onclick = function () {
          busy(b, true);
          call(d.canReview ? 'reviewDAR' : 'approveDAR', { id: d.id, decision: b.dataset.d, comment: $('#cm').value, trainingRequired: $('#trq') ? $('#trq').value : '' })
            .then(function (r) {
              toast(r.status === 'APPROVED' ? 'อนุมัติแล้ว — ' + r.docNo + ' Rev.' + r.resultRev : r.status === 'PENDING_TRAINING' ? 'อนุมัติแล้ว — รอแผนกบันทึกการอบรมก่อนประกาศใช้' : r.status === 'REJECTED' ? 'บันทึกไม่อนุมัติแล้ว' : 'ส่งต่อให้ผู้อนุมัติแล้ว', 'ok');
              refreshCounts().then(updateNavCounts); render();
            }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
      $$('[data-task]', main).forEach(function (b) { b.onclick = function () { trainingModal(d.training.filter(function (t) { return t.id === b.dataset.task; })[0]); }; });
    }).catch(fail(main));
  }
  function trainingModal(t) {
    modal('บันทึกการอบรม — แผนก ' + t.dept, '<p><b class="mono">' + h(t.docNo) + '</b> ' + rev(t.rev) + ' · ' + h(t.darNo) + '</p>' +
      '<form id="tf" class="form"><div class="field"><label>วันที่อบรม</label><input type="date" name="date" value="' + today() + '"></div>' +
      '<div class="field"><label>เลขที่บันทึกการอบรม</label><input name="ref" placeholder="เช่น เลขที่ใบลงชื่ออบรม / รหัสในระบบ Training"></div>' +
      '<div class="field full"><label>หมายเหตุ</label><input name="note" placeholder="เช่น อบรมหัวหน้างานและพนักงานไลน์ 2 จำนวน 12 คน"></div></form>' +
      '<div class="small muted">ยืนยันว่าผู้เกี่ยวข้องในแผนกได้รับการอบรมเนื้อหาฉบับนี้แล้ว — เมื่อทุกแผนกบันทึกครบ ระบบจะประกาศใช้และแจกจ่ายทันที</div>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-ok" data-ok>บันทึก</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var b = this, v = formData($('#tf', m)); v.id = t.id; busy(b, true);
          call('completeTraining', v).then(function (r) {
            closeModal(); toast(r.released ? 'อบรมครบทุกแผนก — ประกาศใช้ ' + r.released.docNo + ' Rev.' + r.released.rev + ' แล้ว' : 'บันทึกการอบรมแล้ว', 'ok');
            refreshCounts().then(updateNavCounts); render();
          }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }

  // ------------------------------------------------------------ distribution
  function pageDist(main) {
    var tabs = [['PENDING_RECALL', 'รอเรียกคืน'], ['ISSUED', 'แจกจ่ายอยู่'], ['RECALLED', 'เรียกคืนแล้ว'], ['', 'ทั้งหมด']];
    main.innerHTML = '<div class="page-head"><div><div class="crumbs">Controlled Copies</div><h1>ควบคุมสำเนาเอกสาร</h1></div></div>' +
      '<div class="card"><div class="filters"><div class="seg">' + tabs.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (S.distFilter === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<select id="dd">' + deptOpts('', 'ทุกแผนก') + '</select></div><div class="table-wrap" id="dl">' + loading() + '</div></div>';
    var list = [], dept = '';
    var draw = function () {
      var rows = list.filter(function (x) { return (!S.distFilter || x.status === S.distFilter) && (!dept || x.dept === dept); });
      $('#dl').innerHTML = rows.length ? '<table><thead><tr><th>เอกสาร</th><th>Rev. / สำเนา</th><th>แผนก / ผู้ถือ</th><th>วันที่แจก</th><th>สถานะ</th>' + (isAdmin() ? '<th></th>' : '') + '</tr></thead><tbody>' + rows.map(function (x) {
        return '<tr><td><a href="#/doc/' + h(x.docId) + '" class="mono">' + h(x.docNo) + '</a><div class="small muted">' + h(x.title) + '</div></td><td class="nowrap">' + rev(x.rev) + ' <span class="mono">' + h(x.copyNo) + '</span> <span class="sym">' + h(x.symbol || '') + '</span>' + (x.copyType === 'UNCONTROLLED' ? ' <span class="badge b-muted">Uncontrolled</span>' : '') + '</td><td>' + h(x.dept) + ' ' + h(deptName(x.dept)) +
          (x.holder ? '<div class="small muted">' + h(x.holder) + '</div>' : '') + '</td><td class="nowrap">' + fd(x.issuedDate) + '</td><td>' + badge(L.distStatus, x.status) + (x.recalledDate ? '<div class="small muted">' + fd(x.recalledDate) + ' โดย ' + h(x.recalledBy) + '</div>' : '') + '</td>' +
          (isAdmin() ? '<td>' + (x.status !== 'RECALLED' ? '<button class="btn btn-sm" data-recall="' + h(x.id) + '">เรียกคืน</button>' : '') + '</td>' : '') + '</tr>';
      }).join('') + '</tbody></table>' : '<div class="empty">ไม่มีรายการ</div>';
      $$('[data-recall]', main).forEach(function (b) { b.onclick = function () { recallBox(b.dataset.recall); }; });
    };
    $$('[data-t]', main).forEach(function (b) { b.onclick = function () { S.distFilter = b.dataset.t; $$('[data-t]', main).forEach(function (x) { x.classList.toggle('on', x === b); }); draw(); }; });
    $('#dd').onchange = function () { dept = this.value; draw(); };
    call('listDistribution').then(function (r) { list = r; draw(); }).catch(fail($('#dl')));
  }

  // ------------------------------------------------------------ reviews & retention
  function pageReviews(main) {
    refreshCounts().then(function (d) {
      var table = function (rows, empty) {
        return rows.length ? '<table><thead><tr><th>รหัสเอกสาร</th><th>ชื่อเอกสาร</th><th>แผนก</th><th>ผู้รับผิดชอบ</th><th>ครบกำหนด</th></tr></thead><tbody>' + rows.map(function (x) {
          return '<tr class="click" data-href="#/doc/' + h(x.id) + '"><td class="mono nowrap">' + h(x.docNo) + ' ' + rev(x.currentRev) + '</td><td>' + h(x.title) + '</td><td>' + h(x.dept) + '</td><td class="nowrap">' + h(userName(x.owner)) + '</td><td class="nowrap">' + dueBadge(x.nextReviewDate) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="empty">' + empty + '</div>';
      };
      main.innerHTML = '<div class="page-head"><div><div class="crumbs">Periodic Review & Retention</div><h1>ทบทวนเอกสาร / ระยะเวลาจัดเก็บ</h1></div></div>' +
        '<div class="alert alert-info" style="margin-bottom:16px">นโยบาย ATi: QM / PD / WI / EX ทบทวนทุก 5 ปี · FM / SD ทบทวนเมื่อจำเป็น (ตั้งรอบเฉพาะเอกสารได้ 1–5 ปี) · เปิดเอกสารเพื่อ <b>ยืนยันทบทวนแล้ว</b> หรือ <b>ยื่น DAR</b> เพื่อแก้ไข · ระบบเตือนเจ้าของเอกสารทุกเช้าเมื่อเหลือไม่เกิน ' + S.boot.remindDays + ' วัน</div>' +
        '<div class="card"><div class="card-head"><h2>เลยกำหนดทบทวน <span class="badge b-bad">' + d.overdue.length + '</span></h2></div><div class="table-wrap">' + table(d.overdue, 'ไม่มีเอกสารเลยกำหนด') + '</div></div>' +
        '<div class="card"><div class="card-head"><h2>ถึงรอบทบทวนภายใน ' + S.boot.remindDays + ' วัน <span class="badge b-warn">' + d.soon.length + '</span></h2></div><div class="table-wrap">' + table(d.soon, 'ไม่มีเอกสารถึงรอบ') + '</div></div>' +
        '<div class="card"><div class="card-head"><h2>เอกสารยกเลิกที่ครบระยะเวลาจัดเก็บ <span class="badge b-muted">' + d.retentionDue.length + '</span></h2></div><div class="table-wrap">' +
        (d.retentionDue.length ? '<table><thead><tr><th>รหัสเอกสาร</th><th>ชื่อเอกสาร</th><th>ยกเลิกเมื่อ</th><th>เก็บ (ปี)</th><th>ทำลายได้ตั้งแต่</th>' + (isAdmin() ? '<th></th>' : '') + '</tr></thead><tbody>' + d.retentionDue.map(function (x) {
          return '<tr><td class="mono"><a href="#/doc/' + h(x.id) + '">' + h(x.docNo) + '</a></td><td>' + h(x.title) + '</td><td>' + fd(x.obsoleteDate) + '</td><td>' + h(x.retentionYears) + '</td><td>' + fd(x.disposeAfter) + '</td>' +
            (isAdmin() ? '<td><button class="btn btn-sm" data-dispose="' + h(x.id) + '" data-no="' + h(x.docNo) + '">บันทึกการทำลาย</button></td>' : '') + '</tr>';
        }).join('') + '</tbody></table>' : '<div class="empty">ไม่มีเอกสารครบระยะเวลาจัดเก็บ</div>') + '</div></div>';
      $$('[data-href]', main).forEach(function (el) { el.onclick = function () { go(el.dataset.href); }; });
      $$('[data-dispose]', main).forEach(function (b) {
        b.onclick = function () {
          confirmBox('บันทึกการทำลายเอกสาร', 'ยืนยันว่าได้ทำลายต้นฉบับ <b class="mono">' + h(b.dataset.no) + '</b> และสำเนาทั้งหมดแล้ว', 'ยืนยัน', function () {
            return call('disposeDocument', { docId: b.dataset.dispose }).then(function () { toast('บันทึกแล้ว', 'ok'); render(); });
          });
        };
      });
      updateNavCounts();
    }).catch(fail(main));
  }

  // ------------------------------------------------------------ admin
  function pageAdmin(main) {
    if (!isAdmin()) { main.innerHTML = '<div class="alert alert-bad">เฉพาะผู้ควบคุมเอกสาร (DCC)</div>'; return; }
    var tabs = [['users', 'ผู้ใช้งาน'], ['depts', 'แผนก'], ['types', 'ประเภทเอกสาร'], ['import', 'นำเข้าทะเบียนเดิม'], ['logs', 'ประวัติการใช้งาน (Audit Log)']];
    main.innerHTML = '<div class="page-head"><div><div class="crumbs">Administration</div><h1>ตั้งค่าระบบ</h1></div><div class="actions" id="aa"></div></div>' +
      '<div class="card"><div class="filters"><div class="seg">' + tabs.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (S.adminTab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div></div><div class="table-wrap" id="ab"></div></div>';
    $$('[data-t]', main).forEach(function (b) { b.onclick = function () { S.adminTab = b.dataset.t; $$('[data-t]', main).forEach(function (x) { x.classList.toggle('on', x === b); }); drawAdmin(); }; });
    drawAdmin();
  }
  function drawAdmin() {
    var box = $('#ab'), aa = $('#aa'), t = S.adminTab, B = S.boot;
    aa.innerHTML = '';
    var reload = function () { return call('bootstrap').then(function (b) { S.boot = b; drawAdmin(); }); };
    if (t === 'users') {
      aa.innerHTML = '<button class="btn btn-primary">+ เพิ่มผู้ใช้</button>';
      $('button', aa).onclick = function () { userModal(null, reload); };
      box.innerHTML = '<table><thead><tr><th>ชื่อผู้ใช้</th><th>ชื่อ-สกุล</th><th>รหัสพนักงาน</th><th>แผนก</th><th>บทบาท</th><th>อีเมล</th><th>สถานะ</th></tr></thead><tbody>' + B.users.map(function (u) {
        return '<tr class="click" data-u="' + h(u.id) + '"><td class="mono">' + h(u.username) + '</td><td>' + h(u.name) + (u.forcePasswordChange ? ' <span class="badge b-warn">รอเปลี่ยนรหัสผ่าน</span>' : '') + '</td><td class="mono small">' + h(u.empCode || '-') + '</td><td>' + h(u.dept) + '</td><td>' + h(B.roles[u.role] || u.role) + '</td><td class="small">' + h(u.email || '-') + '</td><td>' + (u.active === 'N' ? '<span class="badge b-muted">ปิดใช้งาน</span>' : '<span class="badge b-ok">ใช้งาน</span>') + '</td></tr>';
      }).join('') + '</tbody></table><div class="small muted" style="padding:10px 18px">บทบาท: DCC = จัดการทะเบียน/แจกจ่าย/เรียกคืน · หัวหน้าส่วน/ผจก.แผนก = ตรวจสอบ/อนุมัติตามประเภทเอกสาร และบันทึกการอบรมของแผนก · QMR / MD = ตรวจสอบ/อนุมัติตามตารางอำนาจ (แท็บ ประเภทเอกสาร) · ผู้ใช้ทั่วไป = ดูเอกสาร/ยื่น DAR</div>';
      $$('[data-u]', box).forEach(function (tr) { tr.onclick = function () { userModal(B.users.filter(function (u) { return u.id === tr.dataset.u; })[0], reload); }; });
    } else if (t === 'depts') {
      aa.innerHTML = '<button class="btn btn-primary">+ เพิ่มแผนก</button>';
      $('button', aa).onclick = function () { simpleModal('แผนก', {}, [['code', 'รหัสแผนก (ใช้ในเลขเอกสาร)'], ['nameTh', 'ชื่อแผนก (ไทย)'], ['nameEn', 'ชื่อแผนก (อังกฤษ)']], 'saveDepartment', reload); };
      box.innerHTML = '<table><thead><tr><th>รหัส</th><th>ชื่อแผนก</th><th>English</th></tr></thead><tbody>' + B.departments.map(function (d, i) {
        return '<tr class="click" data-i="' + i + '"><td class="mono">' + h(d.code) + '</td><td>' + h(d.nameTh) + '</td><td>' + h(d.nameEn) + '</td></tr>';
      }).join('') + '</tbody></table>';
      $$('[data-i]', box).forEach(function (tr) { tr.onclick = function () { simpleModal('แผนก', B.departments[tr.dataset.i], [['code', 'รหัสแผนก', 1], ['nameTh', 'ชื่อแผนก (ไทย)'], ['nameEn', 'ชื่อแผนก (อังกฤษ)']], 'saveDepartment', reload); }; });
    } else if (t === 'types') {
      aa.innerHTML = '<button class="btn btn-primary">+ เพิ่มประเภท</button>';
      $('button', aa).onclick = function () { typeModal({ reviewMonths: '60', retentionYears: '3', reviewerRole: 'reviewer', approverRole: 'qmr' }, reload); };
      box.innerHTML = '<table><thead><tr><th>รหัส</th><th>ชื่อประเภท</th><th>รอบทบทวน</th><th>ผู้ตรวจสอบ</th><th>ผู้อนุมัติ</th><th>เก็บหลังยกเลิก</th></tr></thead><tbody>' + B.docTypes.map(function (d, i) {
        return '<tr class="click" data-i="' + i + '"><td class="mono">' + h(d.code) + '</td><td>' + h(d.nameTh) + '<div class="small muted">' + h(d.nameEn) + '</div></td><td>' + h(cycleText(d.reviewMonths)) + '</td><td>' + h(stepName(d.reviewerRole)) + '</td><td>' + h(stepName(d.approverRole)) + '</td><td>' + h(d.retentionYears) + ' ปี</td></tr>';
      }).join('') + '</tbody></table><div class="small muted" style="padding:10px 18px">ตารางอำนาจอนุมัติ — ถ้ายังไม่มีผู้ใช้ถือบทบาทที่กำหนด DCC จะทำขั้นนั้นแทนได้ เพื่อไม่ให้งานค้าง</div>';
      $$('[data-i]', box).forEach(function (tr) { tr.onclick = function () { typeModal(B.docTypes[tr.dataset.i], reload, true); }; });
    } else if (t === 'import') {
      box.innerHTML = '<div class="card-body"><p>นำเข้าทะเบียนเอกสารเดิม (FM-MG-03) จากแท็บ <b class="mono">Import_MasterList</b> ในไฟล์ฐานข้อมูล <b>ATi DCC DB</b></p>' +
        '<ol class="small" style="line-height:1.9;margin:0 0 14px;padding-left:20px"><li>วางข้อมูลในแท็บ Import_MasterList ตามหัวคอลัมน์ (docNo, title, type, dept, currentRev, effectiveDate, owner, reviewYears, confidentiality, source, distributeTo, symbol)</li>' +
        '<li>วันที่ใช้ได้ทั้ง 2025-06-01 และ 01/06/2568 · reviewYears เว้นว่าง = ตามประเภทเอกสาร · distributeTo คั่นด้วยจุลภาค เช่น MG,PR</li>' +
        '<li>กดปุ่มด้านล่าง — ผลของแต่ละแถวจะเขียนในคอลัมน์ result (OK = สำเร็จ) แถวที่ OK แล้วจะข้ามเมื่อกดซ้ำ</li></ol>' +
        '<button class="btn btn-primary" id="imp">นำเข้าจาก Google Sheets</button><div id="impres" style="margin-top:14px"></div></div>';
      $('#imp').onclick = function () {
        var b = this; busy(b, true);
        call('importMasterList').then(function (r) {
          busy(b, false);
          $('#impres').innerHTML = '<div class="alert ' + (r.failed ? 'alert-warn' : 'alert-info') + '">นำเข้าสำเร็จ <b>' + r.imported + '</b> ฉบับ · ไม่สำเร็จ <b>' + r.failed + '</b> ฉบับ</div>' +
            (r.errors.length ? '<ul class="small">' + r.errors.map(function (e) { return '<li>' + h(e) + '</li>'; }).join('') + '</ul>' : '');
          return call('bootstrap').then(function (bt) { S.boot = bt; S.docs = null; });
        }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
      };
    } else {
      box.innerHTML = loading();
      call('listLogs').then(function (logs) {
        box.innerHTML = '<table><thead><tr><th>เวลา</th><th>ผู้ใช้</th><th>การกระทำ</th><th>อ้างอิง</th><th>รายละเอียด</th></tr></thead><tbody>' + logs.map(function (l) {
          return '<tr><td class="nowrap small">' + fdt(l.ts) + '</td><td class="nowrap">' + h(userName(l.user)) + '</td><td class="nowrap">' + h(L.action[l.action] || l.action) + '</td><td class="mono small nowrap">' + h(l.ref) + '</td><td class="small">' + h(l.detail) + '</td></tr>';
        }).join('') + '</tbody></table>';
      }).catch(fail(box));
    }
  }
  function userModal(u, done) {
    u = u || { role: 'user', active: 'Y' };
    var roles = S.boot.roles, isNew = !u.id;
    modal(isNew ? 'เพิ่มผู้ใช้' : 'แก้ไขผู้ใช้ ' + u.username, '<form id="uf" class="form">' +
      '<div class="field full"><label>เลือกจากทะเบียนพนักงาน (ระบบ HR)</label><div class="emp-pick"><input id="empq" placeholder="พิมพ์ชื่อ ชื่อเล่น หรือรหัสพนักงาน…" autocomplete="off"><div class="emp-list" id="empl" hidden></div></div><div class="small muted" id="emph">ไม่บังคับ — เลือกแล้วจะเติมชื่อ แผนก อีเมล และรหัสพนักงานให้</div></div>' +
      '<div class="field"><label>ชื่อผู้ใช้ (ใช้เข้าระบบ) <span class="req">*</span></label><input name="username" value="' + h(u.username || '') + '" autocomplete="off" placeholder="ภาษาอังกฤษ/ตัวเลข 3–30 ตัว"></div>' +
      '<div class="field"><label>ชื่อ-สกุล <span class="req">*</span></label><input name="name" value="' + h(u.name || '') + '"></div>' +
      '<div class="field"><label>รหัสพนักงาน</label><input name="empCode" value="' + h(u.empCode || '') + '"></div>' +
      '<div class="field"><label>แผนก <span class="req">*</span></label><select name="dept">' + deptOpts(u.dept, '— เลือก —') + '</select></div>' +
      '<div class="field"><label>บทบาท</label><select name="role">' + opts(Object.keys(roles), u.role, function (k) { return k; }, function (k) { return roles[k]; }) + '</select></div>' +
      '<div class="field"><label>อีเมล (สำหรับแจ้งเตือน)</label><input name="email" type="email" value="' + h(u.email || '') + '"></div>' +
      (isNew ? '<div class="field"><label>รหัสผ่านชั่วคราว <span class="req">*</span></label><input name="tempPassword" autocomplete="new-password" placeholder="อย่างน้อย 8 ตัว มีตัวอักษร+ตัวเลข"></div>'
        : '<div class="field"><label>สถานะ</label><select name="active"><option value="Y"' + (u.active !== 'N' ? ' selected' : '') + '>ใช้งาน</option><option value="N"' + (u.active === 'N' ? ' selected' : '') + '>ปิดใช้งาน</option></select></div>') +
      (isNew ? '<div class="field full small muted">ผู้ใช้ใหม่ต้องเปลี่ยนรหัสผ่านเมื่อเข้าระบบครั้งแรก</div>' : '') + '</form>',
      (isNew ? '' : '<button class="btn" data-reset style="margin-right:auto">รีเซ็ตรหัสผ่าน</button>') + '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึก</button>', function (m) {
        var f = $('#uf', m), q = $('#empq', m), list = $('#empl', m), emps = null;
        $('[data-c]', m).onclick = closeModal;
        function pick(e) {
          f.name.value = e.name || f.name.value; f.empCode.value = e.empCode || ''; if (e.email) f.email.value = e.email;
          var dep = (S.boot.departments || []).filter(function (d) { return d.code === e.department || d.nameTh === e.department || d.nameEn === e.department; })[0];
          if (dep) f.dept.value = dep.code;
          q.value = e.empCode + ' ' + e.name; list.hidden = true;
          $('#emph', m).textContent = 'เลือก ' + e.name + (e.position ? ' · ' + e.position : '') + (dep || !e.department ? '' : ' — แผนก "' + e.department + '" ไม่ตรงกับรหัสแผนกในระบบ กรุณาเลือกเอง');
          if (!f.username.value && isNew && /^[A-Za-z0-9._-]{3,30}$/.test(e.empCode)) f.username.value = e.empCode.toLowerCase();
        }
        function draw() {
          var k = q.value.trim().toLowerCase();
          var hit = (emps || []).filter(function (e) { return !k || (e.empCode + ' ' + e.name + ' ' + e.nickname + ' ' + e.department).toLowerCase().indexOf(k) >= 0; }).slice(0, 30);
          list.innerHTML = hit.length ? hit.map(function (e, i) { return '<div data-i="' + i + '"><b class="mono">' + h(e.empCode) + '</b> ' + h(e.name) + (e.nickname ? ' (' + h(e.nickname) + ')' : '') + '<span class="small muted"> · ' + h(e.department || '-') + '</span></div>'; }).join('') : '<div class="muted">ไม่พบพนักงาน</div>';
          $$('[data-i]', list).forEach(function (el) { el.onmousedown = function (ev) { ev.preventDefault(); pick(hit[el.dataset.i]); }; });
          list.hidden = false;
        }
        q.onfocus = q.oninput = function () {
          if (emps) return draw();
          list.hidden = false; list.innerHTML = '<div class="muted">กำลังโหลดรายชื่อพนักงาน…</div>';
          call('listEmployees').then(function (r) { emps = r || []; draw(); }).catch(function (e) { list.innerHTML = '<div class="muted">โหลดรายชื่อจากระบบ HR ไม่ได้: ' + h(e.message) + '</div>'; });
        };
        q.onblur = function () { setTimeout(function () { list.hidden = true; }, 150); };
        if (!isNew) $('[data-reset]', m).onclick = function () {
          var tp = prompt('ตั้งรหัสผ่านชั่วคราวให้ ' + u.username + ' (อย่างน้อย 8 ตัว มีตัวอักษร+ตัวเลข)\nผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าครั้งถัดไป');
          if (!tp) return;
          if (!pwValid(tp)) return toast('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว และมีทั้งตัวอักษรและตัวเลข', 'err');
          call('resetPassword', { userId: u.id, tempPassword: tp }).then(function (r) { toast(r.message, 'ok'); closeModal(); return done(); }).catch(function (e) { toast(e.message, 'err'); });
        };
        $('[data-ok]', m).onclick = function () {
          var b = this, x = formData(f); if (u.id) x.id = u.id;
          if (isNew && !pwValid(x.tempPassword)) return toast('รหัสผ่านชั่วคราวต้องยาวอย่างน้อย 8 ตัว และมีทั้งตัวอักษรและตัวเลข', 'err');
          busy(b, true);
          call('saveUser', x).then(function (r) { closeModal(); toast((r && r.message) || 'บันทึกแล้ว', 'ok'); return done(); }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }
  function typeModal(t, done, lock) {
    var roleSel = function (name, val) { return '<select name="' + name + '">' + Object.keys(S.boot.stepRoles).map(function (k) { return '<option value="' + k + '"' + (k === val ? ' selected' : '') + '>' + h(S.boot.stepRoles[k]) + '</option>'; }).join('') + '</select>'; };
    modal(lock ? 'ประเภทเอกสาร ' + t.code : 'เพิ่มประเภทเอกสาร', '<form id="tyf" class="form">' +
      '<div class="field"><label>รหัสประเภท (ใช้ในเลขเอกสาร)</label><input name="code" value="' + h(t.code || '') + '"' + (lock ? ' readonly' : '') + '></div>' +
      '<div class="field"><label>รอบทบทวน</label><select name="reviewMonths">' + cycleOpts(t.reviewMonths) + '</select></div>' +
      '<div class="field"><label>ชื่อประเภท (ไทย)</label><input name="nameTh" value="' + h(t.nameTh || '') + '"></div>' +
      '<div class="field"><label>ชื่อประเภท (อังกฤษ)</label><input name="nameEn" value="' + h(t.nameEn || '') + '"></div>' +
      '<div class="field"><label>ผู้ตรวจสอบ</label>' + roleSel('reviewerRole', t.reviewerRole) + '</div>' +
      '<div class="field"><label>ผู้อนุมัติ</label>' + roleSel('approverRole', t.approverRole) + '</div>' +
      '<div class="field"><label>ระยะเวลาจัดเก็บหลังยกเลิก (ปี)</label><input type="number" name="retentionYears" value="' + h(t.retentionYears || 3) + '"></div></form>',
      '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึก</button>', function (m) {
        $('[data-c]', m).onclick = closeModal;
        $('[data-ok]', m).onclick = function () {
          var b = this; busy(b, true);
          call('saveDocType', formData($('#tyf', m))).then(function () { closeModal(); toast('บันทึกแล้ว', 'ok'); return done(); }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
        };
      });
  }
  function simpleModal(title, obj, fields, action, done) {
    modal(title, '<form id="sf" class="form">' + fields.map(function (f) {
      return '<div class="field' + (f[0] === 'code' ? ' full' : '') + '"><label>' + h(f[1]) + '</label><input name="' + f[0] + '" type="' + (f[3] || 'text') + '" value="' + h(obj[f[0]] == null ? '' : obj[f[0]]) + '"' + (f[2] && obj[f[0]] ? ' readonly' : '') + '></div>';
    }).join('') + '</form>', '<button class="btn" data-c>ยกเลิก</button><button class="btn btn-primary" data-ok>บันทึก</button>', function (m) {
      $('[data-c]', m).onclick = closeModal;
      $('[data-ok]', m).onclick = function () {
        var b = this; busy(b, true);
        call(action, formData($('#sf', m))).then(function () { closeModal(); toast('บันทึกแล้ว', 'ok'); return done(); }).catch(function (e) { busy(b, false); toast(e.message, 'err'); });
      };
    });
  }

  // ------------------------------------------------------------ router
  var routes = [
    [/^#?\/?$/, '#/', pageTodo],
    [/^#\/dashboard$/, '#/dashboard', pageDashboard],
    [/^#\/documents$/, '#/documents', pageDocuments],
    [/^#\/doc\/(.+)$/, '#/documents', pageDoc],
    [/^#\/dars$/, '#/dars', pageDars],
    [/^#\/dar-new(?:\?(.*))?$/, '#/dars', pageDarNew],
    [/^#\/dar\/(.+)$/, '#/dars', pageDar],
    [/^#\/distribution$/, '#/distribution', pageDist],
    [/^#\/reviews$/, '#/reviews', pageReviews],
    [/^#\/admin$/, '#/admin', pageAdmin]
  ];
  function render() {
    closeModal();
    if (!S.boot) {
      if (!API.getToken()) return renderLogin();
      app.innerHTML = loading();
      return call('me').then(function (u) {
        if (u.forcePasswordChange) return renderForceChange(u, '');
        return loadBoot().then(render);
      }).catch(function (e) { API.setToken(''); renderLogin(/SESSION|หมดอายุ/.test(e.message || '') ? 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' : ''); });
    }
    var hash = location.hash || '#/';
    for (var i = 0; i < routes.length; i++) {
      var m = hash.match(routes[i][0]);
      if (m) {
        app.innerHTML = shell(routes[i][1], loading());
        bindShell();
        routes[i][2]($('#main'), m[1]);
        window.scrollTo(0, 0);
        return;
      }
    }
    location.hash = '#/';
  }
  window.addEventListener('hashchange', render);
  if (window.DCC_START && /^\/[\w\/-]*$/.test(window.DCC_START)) { try { history.replaceState(null, '', '#' + window.DCC_START); } catch (e) { location.hash = '#' + window.DCC_START; } }
  render();
})();

