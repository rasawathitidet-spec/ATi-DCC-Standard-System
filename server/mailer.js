/**
 * ส่งอีเมลแจ้งเตือนผ่าน SMTP ของ Gmail (Google Workspace)
 * ตั้ง SMTP_USER = อีเมลบัญชีที่ใช้ส่ง (เช่น dcc@บริษัท) และ SMTP_PASS = App Password ของบัญชีนั้น
 * ถ้าไม่ตั้ง ระบบทำงานได้ตามปกติแต่จะไม่ส่งอีเมล
 */
'use strict';
const nodemailer = require('nodemailer');

function createMailer(env) {
  const user = env.SMTP_USER, pass = env.SMTP_PASS;
  if (!user || !pass) {
    return { enabled: false, send: async (m) => { console.log('[ati-dcc] (ไม่ได้ตั้งค่าอีเมล) ข้าม: ' + m.subject); } };
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST || 'smtp.gmail.com', port: Number(env.SMTP_PORT || 465), secure: Number(env.SMTP_PORT || 465) === 465,
    auth: { user, pass }
  });
  return {
    enabled: true,
    send: async (m) => {
      const to = (Array.isArray(m.to) ? m.to : [m.to]).filter((e) => /@/.test(e));
      if (!to.length) return;
      await transport.sendMail({ from: { name: 'ATi-DCC', address: user }, to: to.join(','), subject: m.subject, html: m.html });
    }
  };
}

module.exports = { createMailer };
