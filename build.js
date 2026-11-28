/* Build
 *   dist/web/index.html     หน้าเว็บจริง (Vercel) — เรียก Apps Script ที่ GAS_URL
 *   dist/demo/index.html    เดโม (ข้อมูลตัวอย่างในเบราว์เซอร์)
 *   dist/apps-script/       ไฟล์สำหรับวางใน Google Apps Script (Core.gs สร้างจาก src/core.js)
 * run: GAS_URL=https://script.google.com/macros/s/.../exec node build.js
 */
var fs = require('fs'), path = require('path');
var R = function (f) { return fs.readFileSync(path.join(__dirname, f), 'utf8'); };
var W = function (f, s) { fs.mkdirSync(path.dirname(path.join(__dirname, f)), { recursive: true }); fs.writeFileSync(path.join(__dirname, f), s); };

var css = R('src/style.css'), core = R('src/core.js'), mock = R('src/demo-db.js'), api = R('src/api.js'), app = R('src/app.js');
[['style.css', css], ['core.js', core], ['demo-db.js', mock], ['api.js', api], ['app.js', app]].forEach(function (x) {
  if (/<\/script/i.test(x[1])) throw new Error(x[0] + ' contains </script');
});

var GAS_URL = String(process.env.GAS_URL || process.env.VITE_GAS_API_URL || process.env.GAS_API_URL || '').trim(); // รับชื่อเดียวกับระบบ Training (VITE_GAS_API_URL) ได้ด้วย
if (GAS_URL && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(GAS_URL)) {
  throw new Error('GAS_URL ต้องเป็น URL ของ Apps Script Web App ที่ลงท้ายด้วย /exec — ได้รับ: ' + GAS_URL);
}

function config(mode) {
  return [
    '/** ตั้งค่าระบบ ATi-DCC & Standard System (สร้างโดย build.js) */',
    'window.DCC_CONFIG = {',
    "  MODE: '" + mode + "',          // demo = ข้อมูลตัวอย่างในเบราว์เซอร์ · http = Apps Script + Google Sheets",
    '  API_URL: ' + JSON.stringify(mode === 'http' ? GAS_URL : '') + ',',
    "  APP_NAME: 'ATi-DCC & Standard System',",
    "  COMPANY_TH: 'บริษัท อุตสาหกรรม หลอด อลูมิเนียม จำกัด',",
    "  COMPANY_EN: 'Aluminium Tube Industrial Co., Ltd.',",
    '  MAX_FILE_MB: 15',
    '};'
  ].join('\n');
}

function page(mode) {
  var scripts = mode === 'demo' ? [config('demo'), core, mock, api, app] : [config('http'), core, api, app];
  return [
    '<!doctype html>', '<html lang="th">', '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <title>ATi-DCC &amp; Standard System' + (mode === 'demo' ? ' (เดโม)' : '') + '</title>',
    '  <link rel="preconnect" href="https://fonts.googleapis.com">',
    '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    '  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Prompt:wght@300;400;500;600&display=swap" rel="stylesheet">',
    '  <style>', css, '</style>', '</head>', '<body>',
    '  <div id="app"></div>', '  <div id="modal-root"></div>', '  <div id="toast-root"></div>',
    scripts.map(function (s) { return '  <script>\n' + s + '\n</script>'; }).join('\n'),
    '</body>', '</html>', ''
  ].join('\n');
}

W('dist/web/index.html', page('http'));
W('dist/demo/index.html', page('demo'));
W('dist/apps-script/Core.gs', core);
['Db.gs', 'Code.gs', 'Setup.gs', 'Triggers.gs', 'appsscript.json'].forEach(function (f) { W('dist/apps-script/' + f, R('gas/' + f)); });
console.log('built dist/web (GAS_URL ' + (GAS_URL ? 'set' : 'NOT set') + '), dist/demo, dist/apps-script');
