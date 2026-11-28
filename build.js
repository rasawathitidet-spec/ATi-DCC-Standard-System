/* Build: src/ → dist/web/index.html (หน้าเว็บจริง ให้บริการโดย server/) และ dist/demo/index.html (เดโมในเบราว์เซอร์)
   run: node build.js */
var fs = require('fs'), path = require('path');
var R = function (f) { return fs.readFileSync(path.join(__dirname, f), 'utf8'); };
var W = function (f, s) { fs.mkdirSync(path.dirname(path.join(__dirname, f)), { recursive: true }); fs.writeFileSync(path.join(__dirname, f), s); };

var css = R('src/style.css'), core = R('src/core.js'), mock = R('src/demo-db.js'), api = R('src/api.js'), app = R('src/app.js');
[['style.css', css], ['core.js', core], ['demo-db.js', mock], ['api.js', api], ['app.js', app]].forEach(function (x) {
  if (/<\/script/i.test(x[1])) throw new Error(x[0] + ' contains </script');
});

function config(mode) {
  return [
    '/** ตั้งค่าระบบ ATi-DCC & Standard System */',
    'window.DCC_CONFIG = {',
    "  MODE: '" + mode + "',          // demo = ข้อมูลตัวอย่างในเบราว์เซอร์ · http = เซิร์ฟเวอร์ Cloud Run + Google Sheets",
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
    '<!doctype html>',
    '<html lang="th">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <title>ATi-DCC &amp; Standard System' + (mode === 'demo' ? ' (เดโม)' : '') + '</title>',
    '  <link rel="preconnect" href="https://fonts.googleapis.com">',
    '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    '  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Prompt:wght@300;400;500;600&display=swap" rel="stylesheet">',
    '  <style>', css, '</style>',
    '</head>',
    '<body>',
    '  <div id="app"></div>',
    '  <div id="modal-root"></div>',
    '  <div id="toast-root"></div>',
    scripts.map(function (s) { return '  <script>\n' + s + '\n</script>'; }).join('\n'),
    '</body>',
    '</html>',
    ''
  ].join('\n');
}

W('dist/demo/index.html', page('demo'));
W('dist/web/index.html', page('http'));
console.log('built dist/web/index.html and dist/demo/index.html');
