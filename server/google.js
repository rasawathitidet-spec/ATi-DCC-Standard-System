/**
 * ตัวเชื่อม Google Sheets / Drive (ใช้ service account ของ Cloud Run ผ่าน Application Default Credentials)
 * ไฟล์นี้เป็นจุดเดียวที่คุยกับ Google — ชุดทดสอบใช้ตัวจำลองที่มีฟังก์ชันเหมือนกัน
 */
'use strict';
const { Readable } = require('stream');
const { sheets: sheetsApi } = require('@googleapis/sheets');
const { drive: driveApi } = require('@googleapis/drive');
const { GoogleAuth } = require('google-auth-library');

function createGoogle() {
  const auth = new GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive']
  });
  const sheets = sheetsApi({ version: 'v4', auth });
  const drive = driveApi({ version: 'v3', auth });
  const ALL = { supportsAllDrives: true };

  return {
    /** ชื่อแท็บทั้งหมดในไฟล์ */
    async listSheets(spreadsheetId) {
      const r = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
      return (r.data.sheets || []).map((s) => s.properties.title);
    },
    async addSheets(spreadsheetId, titles) {
      if (!titles.length) return;
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: titles.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) }
      });
    },
    /** อ่านหลายแท็บในครั้งเดียว → { ชื่อแท็บ: [[...], ...] } (ค่าเป็นข้อความตามที่แสดงในชีต) */
    async readSheets(spreadsheetId, titles) {
      if (!titles.length) return {};
      const r = await sheets.spreadsheets.values.batchGet({
        spreadsheetId, ranges: titles.map((t) => `'${t}'`), valueRenderOption: 'FORMATTED_VALUE', majorDimension: 'ROWS'
      });
      const out = {};
      (r.data.valueRanges || []).forEach((vr, i) => { out[titles[i]] = vr.values || []; });
      return out;
    },
    /** เขียนหลายช่วงในครั้งเดียว — RAW = เก็บข้อความตรงตัว ไม่แปลงเป็นตัวเลข/วันที่/สูตร */
    async writeRanges(spreadsheetId, data) {
      if (!data.length) return;
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId, requestBody: { valueInputOption: 'RAW', data }
      });
    },
    async clearRange(spreadsheetId, range) {
      await sheets.spreadsheets.values.clear({ spreadsheetId, range });
    },

    async uploadFile(folderId, name, mimeType, buffer) {
      const r = await drive.files.create({
        ...ALL, fields: 'id, webViewLink',
        requestBody: { name, parents: [folderId] },
        media: { mimeType, body: Readable.from(buffer) }
      });
      return { id: r.data.id, url: r.data.webViewLink || '' };
    },
    async renameFile(fileId, name) {
      await drive.files.update({ ...ALL, fileId, requestBody: { name } });
    },
    async downloadFile(fileId) {
      const meta = await drive.files.get({ ...ALL, fileId, fields: 'name, mimeType' });
      const r = await drive.files.get({ ...ALL, fileId, alt: 'media' }, { responseType: 'arraybuffer' });
      return { name: meta.data.name, mime: meta.data.mimeType, buffer: Buffer.from(r.data) };
    },
    async moveFile(fileId, toFolderId) {
      const meta = await drive.files.get({ ...ALL, fileId, fields: 'parents' });
      await drive.files.update({ ...ALL, fileId, addParents: toFolderId, removeParents: (meta.data.parents || []).join(',') });
    },
    async trashFile(fileId) {
      await drive.files.update({ ...ALL, fileId, requestBody: { trashed: true } });
    },
    async copyFile(fileId, folderId, name) {
      const r = await drive.files.copy({ ...ALL, fileId, fields: 'id', requestBody: { name, parents: [folderId] } });
      return r.data.id;
    },
    /** ไฟล์ในโฟลเดอร์ (ใช้ลบไฟล์สำรองเก่า) */
    async listFiles(folderId) {
      const out = [];
      let pageToken;
      do {
        const r = await drive.files.list({
          ...ALL, includeItemsFromAllDrives: true, corpora: 'allDrives', pageToken,
          q: `'${folderId}' in parents and trashed = false`, fields: 'nextPageToken, files(id, name, createdTime)', pageSize: 200
        });
        out.push(...(r.data.files || []));
        pageToken = r.data.nextPageToken;
      } while (pageToken);
      return out;
    }
  };
}

module.exports = { createGoogle };
