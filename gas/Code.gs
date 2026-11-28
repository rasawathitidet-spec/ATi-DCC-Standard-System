/**
 * ATi-DCC & Standard System — API (Google Apps Script Web App)
 *
 * หน้าเว็บอยู่บน Vercel และเรียก API นี้ด้วย fetch POST (Content-Type: text/plain เพื่อไม่ให้เกิด CORS preflight)
 * ข้อมูลอยู่ใน Google Sheets · ไฟล์อยู่ใน Google Drive · การเขียนทั้งหมดผ่าน LockService
 */

function doGet() {
  var url = PropertiesService.getScriptProperties().getProperty('APP_URL');
  var html = '<div style="font-family:sans-serif;padding:24px"><h2>ATi-DCC &amp; Standard System — API</h2>' +
    (url ? '<p>เปิดใช้งานระบบที่ <a href="' + url + '" target="_top">' + url + '</a></p>' : '<p>API พร้อมใช้งาน — ตั้ง Script Property APP_URL เป็น URL ของหน้าเว็บบน Vercel</p>') + '</div>';
  return HtmlService.createHtmlOutput(html).setTitle('ATi-DCC API');
}

/** เรียกด้วย google.script.run (สำรอง) */
function api(reqJson) {
  return JSON.stringify(handleRequest_(typeof reqJson === 'string' ? JSON.parse(reqJson) : reqJson));
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { req = null; }
  var res = req ? handleRequest_(req) : { ok: false, error: 'คำขอไม่ถูกต้อง' };
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

var LOGIN_MAX_FAILS = 5;       // ใส่รหัสผ่านผิดได้กี่ครั้ง
var LOGIN_LOCK_SECONDS = 900;  // ล็อก 15 นาที

function handleRequest_(req) {
  req = req || {};
  var cache = CacheService.getScriptCache();
  var failKey = req.action === 'login' ? 'fail:' + String((req.payload || {}).username || '').toLowerCase() : '';
  if (failKey && Number(cache.get(failKey) || 0) >= LOGIN_MAX_FAILS) {
    return { ok: false, error: 'ใส่รหัสผ่านผิดเกิน ' + LOGIN_MAX_FAILS + ' ครั้ง กรุณารอ 15 นาที หรือติดต่อ DCC' };
  }
  var write = !DCC.isRead(req.action);
  var lock = null;
  if (write) {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) return { ok: false, error: 'ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่น กรุณาลองใหม่อีกครั้ง' };
  }
  try {
    if (req.action === 'importMasterList') return importAction_(req.token);
    var res = DCC.handle(req, SheetDb.open());
    if (failKey) {
      if (res.ok) cache.remove(failKey);
      else if (res.loginFailed) { cache.put(failKey, String(Number(cache.get(failKey) || 0) + 1), LOGIN_LOCK_SECONDS); Utilities.sleep(500); } // ชะลอการเดารหัสผ่าน
    }
    return res;
  } catch (err) {
    return { ok: false, error: 'ระบบขัดข้อง: ' + (err && err.message ? err.message : err) };
  } finally {
    if (lock) { SpreadsheetApp.flush(); lock.releaseLock(); }
  }
}

/** ปุ่ม "นำเข้าจาก Google Sheets" ในหน้า ตั้งค่าระบบ (เฉพาะ DCC) — ถูกเรียกขณะถือ lock อยู่แล้ว */
function importAction_(token) {
  var db = SheetDb.open();
  var me = DCC.handle({ action: 'me', token: token }, db);
  if (!me.ok) return me;
  if (me.data.role !== 'admin') return { ok: false, error: 'เฉพาะผู้ควบคุมเอกสาร (DCC) เท่านั้น' };
  return { ok: true, data: importMasterList_(me.data.username) };
}
