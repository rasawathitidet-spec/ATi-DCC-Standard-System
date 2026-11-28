/* In-memory fake of server/google.js — used by tests and `npm run dev` */
'use strict';
function fakeGoogle() {
  const books = { CORE: {}, LOG: {} };
  const files = {}; let n = 0;
  const g = {
    books, files, calls: [], failNextWrite: false,
    async listSheets(id) { return Object.keys(books[id]); },
    async addSheets(id, titles) { titles.forEach((t) => { books[id][t] = []; }); },
    async readSheets(id, titles) {
      const out = {};
      titles.forEach((t) => {
        const v = (books[id][t] || []).map((r) => (r || []).map((c) => (c === undefined || c === null ? '' : String(c))));
        while (v.length && v[v.length - 1].every((c) => c === '')) v.pop(); // Sheets ตัดแถวว่างท้ายตาราง
        out[t] = v;
      });
      return out;
    },
    async writeRanges(id, data) {
      g.calls.push({ id, n: data.length });
      if (g.failNextWrite) { g.failNextWrite = false; throw new Error('quota exceeded'); }
      data.forEach((d) => {
        const m = /^'([^']+)'!([A-Z]+)(\d+)/.exec(d.range);
        const sheet = books[id][m[1]];
        let col = 0; for (const ch of m[2]) col = col * 26 + (ch.charCodeAt(0) - 64);
        d.values.forEach((row, ri) => {
          const r = Number(m[3]) - 1 + ri;
          while (sheet.length <= r) sheet.push([]);
          row.forEach((v, ci) => {
            if (typeof v !== 'string') throw new Error('non-string value written: ' + v);
            sheet[r][col - 1 + ci] = v;
          });
        });
      });
    },
    async clearRange(id, range) {
      const m = /^'([^']+)'!A(\d+)/.exec(range);
      const sheet = books[id][m[1]];
      for (let r = Number(m[2]) - 1; r < sheet.length; r++) sheet[r] = [];
    },
    async uploadFile(folder, name, mime, buffer) { const id = 'file' + (++n); files[id] = { name, mime, buffer, folder, created: new Date().toISOString() }; return { id, url: 'https://drive/' + id }; },
    async renameFile(id, name) { files[id].name = name; },
    async downloadFile(id) { const f = files[id]; return { name: f.name, mime: f.mime, buffer: f.buffer }; },
    async moveFile(id, folder) { files[id].folder = folder; },
    async trashFile(id) { if (files[id]) files[id].trashed = true; },
    async copyFile(id, folder, name) { const cid = 'copy' + (++n); files[cid] = { name, folder, created: new Date().toISOString() }; return cid; },
    async listFiles(folder) { return Object.keys(files).filter((k) => files[k].folder === folder && !files[k].trashed).map((k) => ({ id: k, name: files[k].name, createdTime: files[k].created })); }
  };
  return g;
}
module.exports = { fakeGoogle };
