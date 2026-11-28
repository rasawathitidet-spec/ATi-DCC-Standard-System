/**
 * ATi-DCC & Standard System — Google Sheets adapter (db) สำหรับ Core.gs
 *
 * โครงสร้างเดียวกับระบบ ATi Training: Sheet ฐานข้อมูลไฟล์เดียว "ATi DCC DB"
 *   System_Users / System_AuditLog / DCC_<ตาราง>   · session เก็บใน CacheService (6 ชั่วโมง)
 *   พนักงานอ่านจาก HR_Employees ของระบบ HR Data Management (อ่านอย่างเดียว)
 *
 * - 1 แท็บ = 1 ตาราง แถวแรกเป็นหัวคอลัมน์ (ชื่อฟิลด์ภาษาอังกฤษ ห้ามแก้)
 * - ทุกค่าเก็บเป็นข้อความ (กัน Rev. 00 กลายเป็น 0 และกันสูตรที่ผู้ใช้พิมพ์มา)
 * - อ่านทั้งแท็บครั้งเดียวต่อคำขอ, ตารางเล็ก (ผู้ใช้/แผนก/ประเภท) เก็บ cache ข้ามคำขอ
 * - การเขียนทั้งหมดถูกครอบด้วย LockService ใน Code.gs
 */
var SheetDb = (function () {
  'use strict';

  var SHEET_NAMES = { Users: 'System_Users', Logs: 'System_AuditLog' };
  var NOT_IN_SHEETS = { Sessions: true }; // session อยู่ใน CacheService
  var HR_SHEET = 'HR_Employees';
  var DEFAULT_HR_SPREADSHEET_ID = '1PUPJ9w-Dp-NZsoJHQqcO2PnmPU6bUXTUIWTJVIe3NOg'; // Sheet ของระบบ HR Data Management (เปลี่ยนได้ที่ Script property HR_SPREADSHEET_ID)
  function sheetName(t) { return SHEET_NAMES[t] || ('DCC_' + t); }
  var CACHED_TABLES = { Users: true, Departments: true, DocTypes: true };
  var CACHE_SECONDS = 600;

  function props() { return PropertiesService.getScriptProperties().getProperties(); }
  function tz() { return Session.getScriptTimeZone() || 'Asia/Bangkok'; }

  function cell(v) {
    if (v === null || v === undefined || v === '') return '';
    return "'" + String(v); // บังคับเป็นข้อความ — เครื่องหมาย ' จะไม่ถูกเก็บในค่า
  }
  function readCell(v) {
    if (v instanceof Date) return isNaN(v) ? '' : Utilities.formatDate(v, tz(), 'yyyy-MM-dd');
    return v === null || v === undefined ? '' : String(v);
  }

  function open() {
    var p = props();
    if (!p.DCC_SPREADSHEET_ID) throw new Error('ยังไม่ได้ติดตั้งระบบ — เปิดโปรเจกต์ Apps Script แล้วรันฟังก์ชัน setupSystem ก่อน');
    var bookObj = null, sheets = {}, loaded = {};
    var scriptCache = CacheService.getScriptCache();

    function book() {
      if (!bookObj) bookObj = SpreadsheetApp.openById(p.DCC_SPREADSHEET_ID);
      return bookObj;
    }
    function sheet(table) {
      if (NOT_IN_SHEETS[table]) throw new Error('ตาราง ' + table + ' ไม่ได้เก็บใน Sheets');
      if (!sheets[table]) {
        var sh = book().getSheetByName(sheetName(table));
        if (!sh) throw new Error('ไม่พบแท็บ ' + sheetName(table) + ' ในฐานข้อมูล — รันฟังก์ชัน setupSystem อีกครั้งเพื่อซ่อม');
        sheets[table] = sh;
      }
      return sheets[table];
    }
    function load(table) {
      if (loaded[table]) return loaded[table];
      if (CACHED_TABLES[table]) {
        var hit = scriptCache.get('t:' + table);
        if (hit) { loaded[table] = JSON.parse(hit); return loaded[table]; }
      }
      var values = sheet(table).getDataRange().getValues();
      var head = (values[0] || []).map(String);
      var rows = [], rowNums = [];
      for (var i = 1; i < values.length; i++) {
        var r = values[i], empty = true, o = {};
        for (var c = 0; c < head.length; c++) {
          if (!head[c]) continue;
          var v = readCell(r[c]);
          if (v !== '') empty = false;
          o[head[c]] = v;
        }
        if (empty) continue;
        rows.push(o); rowNums.push(i + 1);
      }
      loaded[table] = { head: head, rows: rows, rowNums: rowNums };
      if (CACHED_TABLES[table]) {
        try { scriptCache.put('t:' + table, JSON.stringify(loaded[table]), CACHE_SECONDS); } catch (e) { /* เกิน 100KB ก็ไม่ cache */ }
      }
      return loaded[table];
    }
    function dirty(table) { if (CACHED_TABLES[table]) scriptCache.remove('t:' + table); }
    function rowOf(head, obj) { return head.map(function (h) { return h ? cell(obj[h]) : ''; }); }

    return {
      remindDays: Number(p.REMIND_DAYS || 30),
      sessionHours: Number(p.SESSION_HOURS || 12),

      all: function (table) {
        return load(table).rows.map(function (r) { var o = {}; for (var k in r) o[k] = r[k]; return o; });
      },
      insert: function (table, obj) {
        var L = load(table), sh = sheet(table);
        sh.appendRow(rowOf(L.head, obj));
        var o = {}; L.head.forEach(function (h) { if (h) o[h] = obj[h] == null ? '' : String(obj[h]); });
        L.rows.push(o); L.rowNums.push(sh.getLastRow());
        dirty(table);
      },
      update: function (table, key, val, patch) {
        var L = load(table);
        for (var i = 0; i < L.rows.length; i++) {
          if (String(L.rows[i][key]) !== String(val)) continue;
          var r = L.rows[i];
          for (var k in patch) if (L.head.indexOf(k) >= 0) r[k] = patch[k] == null ? '' : String(patch[k]);
          sheet(table).getRange(L.rowNums[i], 1, 1, L.head.length).setValues([rowOf(L.head, r)]);
          dirty(table);
          return;
        }
      },

      hash: function (s) {
        var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
        return bytes.map(function (b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
      },
      uuid: function () { return Utilities.getUuid(); },
      now: function () { return new Date(); },
      today: function () { return Utilities.formatDate(new Date(), tz(), 'yyyy-MM-dd'); },

      saveFile: function (name, mime, base64) {
        var blob = Utilities.newBlob(Utilities.base64Decode(base64), mime, name);
        var f = DriveApp.getFolderById(p.FILES_FOLDER_ID).createFile(blob);
        return { id: f.getId(), url: f.getUrl() };
      },
      readFile: function (id) {
        var blob = DriveApp.getFileById(id).getBlob();
        return { name: blob.getName(), mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
      },
      archiveFile: function (id) {
        if (p.OBSOLETE_FOLDER_ID) DriveApp.getFileById(id).moveTo(DriveApp.getFolderById(p.OBSOLETE_FOLDER_ID));
      },
      notify: function (emails, subject, html) {
        emails = emails.filter(function (e) { return /@/.test(e); });
        if (!emails.length || MailApp.getRemainingDailyQuota() < 1) return;
        MailApp.sendEmail({ to: emails.join(','), subject: subject, htmlBody: html, name: 'ATi-DCC' });
      },
      /** ลิงก์ในอีเมล → หน้าเว็บบน Vercel (Script Property APP_URL) เช่น https://ati-dcc.vercel.app/#/dar/xxx */
      sessions: {
        put: function (token, userId, seconds) { scriptCache.put('TOKEN_' + token, String(userId), Math.min(seconds, 21600)); },
        get: function (token) { return scriptCache.get('TOKEN_' + token) || ''; },
        remove: function (token) { scriptCache.remove('TOKEN_' + token); }
      },
      /** พนักงานจากระบบ HR (ชีต HR_Employees: คอลัมน์ id, data(JSON)) — ไม่รวมผู้ลาออก ส่งเฉพาะข้อมูลที่ต้องใช้ */
      hrEmployees: function () {
        var id = p.HR_SPREADSHEET_ID || DEFAULT_HR_SPREADSHEET_ID;
        var sh = SpreadsheetApp.openById(id).getSheetByName(HR_SHEET);
        if (!sh || sh.getLastRow() < 2) return [];
        var out = [];
        sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
          if (!r[0] || !r[1]) return;
          var e; try { e = JSON.parse(r[1]); } catch (x) { return; }
          if (!e || e.status === 'Resigned') return;
          out.push({
            empCode: String(e.empCode || ''), name: [e.prefix, e.firstName, e.lastName].filter(Boolean).join(' ').trim(),
            nickname: String(e.nickname || ''), department: String(e.department || ''), position: String(e.position || ''), email: String(e.email || '')
          });
        });
        return out;
      },
      linkTo: function (path) {
        return p.APP_URL ? String(p.APP_URL).replace(/\/$/, '') + '/' + String(path) : '';
      }
    };
  }

  return { open: open, cell: cell, readCell: readCell, sheetName: sheetName, NOT_IN_SHEETS: NOT_IN_SHEETS };
})();
