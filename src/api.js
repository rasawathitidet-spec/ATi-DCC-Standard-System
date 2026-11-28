/** ATi-DCC — API client: เรียก Google Apps Script (cfg.API_URL) หรือ adapter เดโม */
var API = (function () {
  'use strict';
  var cfg = window.DCC_CONFIG || {};
  var mode = cfg.MODE === 'http' ? 'http' : 'demo';
  var demo = mode === 'demo';
  var mockDb = null;
  var TOKEN_KEY = 'ati-dcc-token';
  var memToken = '';

  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || memToken; } catch (e) { return memToken; } }
  function setToken(t) { memToken = t || ''; try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (e) { } }

  function call(action, payload) {
    var req = { action: action, payload: payload || {}, token: getToken() };
    if (demo) {
      if (!mockDb) mockDb = DCCMock.createDb();
      if (action === 'importMasterList') return Promise.resolve({ ok: false, error: 'โหมดเดโมนำเข้าจาก Google Sheets ไม่ได้' });
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(JSON.parse(JSON.stringify(DCC.handle(req, mockDb)))); }, 80);
      });
    }
    if (!cfg.API_URL) return Promise.resolve({ ok: false, error: 'ยังไม่ได้ตั้ง GAS_URL (URL ของ Apps Script) ใน Vercel — ดู docs/DEPLOY.md' });
    return fetch(cfg.API_URL, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // text/plain = ไม่มี CORS preflight กับ Apps Script
      body: JSON.stringify(req)
    }).then(function (r) {
      if (!r.ok) throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ (' + r.status + ')');
      return r.json();
    }).catch(function (e) {
      return { ok: false, error: /^เชื่อมต่อ/.test(e.message || '') ? e.message : 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต' };
    });
  }

  return {
    call: call, demo: demo, mode: mode, getToken: getToken, setToken: setToken,
    resetDemo: function () { if (window.DCCMock) DCCMock.reset(); mockDb = null; setToken(''); }
  };
})();
