/** ATi-DCC — Express app (หน้าเว็บ + /api + /tasks) */
'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');

const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 15 * 60000;

/**
 * @param store   Store ที่พร้อมใช้งาน หรือ Promise ของ Store (ระหว่างเริ่มระบบ)
 * @param opts    { taskKey, pagePath }
 */
function createApp(storeOrPromise, opts) {
  opts = opts || {};
  const ready = Promise.resolve(storeOrPromise);
  const app = express();
  const page = opts.pagePath || path.join(__dirname, '..', 'dist', 'web', 'index.html');
  const fails = new Map(); // empCode -> { n, until }

  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
        "font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    });
    next();
  });

  app.get('/healthz', (req, res) => res.type('text').send('ok'));
  app.get('/favicon.ico', (req, res) => res.status(204).end());
  app.get(['/', '/index.html'], (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(fs.readFileSync(page, 'utf8'));
  });

  app.post('/api', express.json({ limit: '30mb' }), async (req, res) => {
    const body = req.body || {};
    try {
      const store = await ready;
      if (body.action === 'login') {
        const key = String((body.payload || {}).empCode || '').toLowerCase();
        const f = fails.get(key);
        if (f && f.n >= LOGIN_MAX_FAILS && f.until > Date.now()) {
          return res.json({ ok: false, error: 'ใส่ PIN ผิดเกิน ' + LOGIN_MAX_FAILS + ' ครั้ง กรุณารอ 15 นาที หรือติดต่อ DCC' });
        }
        const r = await store.handle(body);
        if (r.ok) fails.delete(key);
        else { const n = (f && f.until > Date.now() ? f.n : 0) + 1; fails.set(key, { n, until: Date.now() + LOGIN_LOCK_MS }); }
        return res.json(r);
      }
      if (body.action === 'importMasterList') {
        const u = store.whoami(body.token);
        if (!u) return res.json({ ok: false, error: 'SESSION_EXPIRED' });
        if (u.role !== 'admin') return res.json({ ok: false, error: 'เฉพาะผู้ควบคุมเอกสาร (DCC) เท่านั้น' });
        return res.json({ ok: true, data: await store.importMasterList(u.empCode) });
      }
      res.json(await store.handle(body));
    } catch (e) {
      console.error('[ati-dcc] api error', e);
      res.json({ ok: false, error: 'ระบบขัดข้อง: ' + (e && e.message ? e.message : e) });
    }
  });

  /** เรียกโดย Cloud Scheduler — ต้องส่ง header X-Task-Key ให้ตรงกับ TASK_KEY */
  app.post('/tasks/:name', async (req, res) => {
    if (!opts.taskKey || req.get('X-Task-Key') !== opts.taskKey) return res.status(403).json({ ok: false, error: 'forbidden' });
    try {
      const store = await ready;
      const fn = { daily: 'runDaily', nightly: 'runNightly' }[req.params.name];
      if (!fn) return res.status(404).json({ ok: false, error: 'unknown task' });
      const out = await store[fn]();
      console.log('[ati-dcc] task ' + req.params.name + ' ' + JSON.stringify(out));
      res.json({ ok: true, data: out });
    } catch (e) {
      console.error('[ati-dcc] task error', e);
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  app.use((req, res) => res.status(404).type('text').send('Not found'));
  return app;
}

module.exports = { createApp };
