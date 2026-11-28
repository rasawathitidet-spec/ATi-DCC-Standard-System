/* เซิร์ฟเวอร์ทดลองบนเครื่อง — ใช้ Google Sheets/Drive จำลองในหน่วยความจำ (ไม่ต้องมีบัญชี Google Cloud)
   run: npm run dev  แล้วเปิด http://localhost:8080  (admin / PIN 123456) */
'use strict';
const { fakeGoogle } = require('./fake-google');
const { Store } = require('../server/store');
const { createApp } = require('../server/app');
const store = new Store(fakeGoogle(), { coreSheetId: 'CORE', logSheetId: 'LOG', filesFolderId: 'FILES', obsoleteFolderId: 'OBS', backupFolderId: 'BAK', appUrl: 'http://localhost:8080', adminPin: '123456' },
  { send: async (m) => console.log('[mail]', m.to.join(','), m.subject) });
const port = Number(process.env.PORT || 8080);
createApp(store.ensureSchema().then(() => store), { taskKey: 'dev' }).listen(port, () => console.log('dev server http://localhost:' + port + '  (admin / 123456)'));
