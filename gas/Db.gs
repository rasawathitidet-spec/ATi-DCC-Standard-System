/**
 * ATi-DCC & Standard System — Google Sheets adapter (db) สำหรับ Core.gs
 *
 * - 1 แท็บ = 1 ตาราง แถวแรกเป็นหัวคอลัมน์ (ชื่อฟิลด์ภาษาอังกฤษ ห้ามแก้)
 * - ทุกค่าเก็บเป็นข้อความ (กัน Rev. 00 กลายเป็น 0 และกันสูตรที่ผู้ใช้พิมพ์มา)
 * - อ่านทั้งแท็บครั้งเดียวต่อคำขอ, ตารางเล็ก (ผู้ใช้/แผนก/ประเภท) เก็บ cache ข้ามคำขอ
 * - การเขียนทั้งหมดถูกครอบด้วย LockService ใน Code.gs
 */
var SheetDb = (function () {
  'use strict';

  var LOG_TABLES = { Logs: true };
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
    if (!p.DB_CORE_ID) throw new Error('ยังไม่ได้ติดตั้งระบบ — เปิดโปรเจกต์ Apps Script แล้วรันฟังก์ชัน setup ก่อน');
    var books = {}, sheets = {}, loaded = {};
    var scriptCache = CacheService.getScriptCache();

    function book(table) {
      var key = LOG_TABLES[table] ? 'LOG' : 'CORE';
      if (!books[key]) books[key] = SpreadsheetApp.openById(key === 'LOG' ? p.DB_LOG_ID : p.DB_CORE_ID);
      return books[key];
    }
    function sheet(table) {
      if (!sheets[table]) {
        var sh = book(table).getSheetByName(table);
        if (!sh) throw new Error('ไม่พบแท็บ ' + table + ' ในฐานข้อมูล — รันฟังก์ชัน setup อีกครั้งเพื่อซ่อม');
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
      linkTo: function (path) {
        return p.APP_URL ? String(p.APP_URL).replace(/\/$/, '') + '/' + String(path) : '';
      }
    };
  }

  return { open: open, cell: cell, readCell: readCell };
})();
