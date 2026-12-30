const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => '<style>' + fs.readFileSync(path.join(root, file), 'utf8') + '</style>');
html = html.replace(/<script src="([^"]+)"><[/]script>/g, (_, file) => {
  const source = fs.readFileSync(path.join(root, file), 'utf8').replaceAll('</script', '<' + String.fromCharCode(92) + '/script');
  return '<script data-module="' + file + '">' + String.fromCharCode(10) + source + String.fromCharCode(10) + '</script>';
});
const target = path.join(root, 'dist', 'KhoBAP.html');
fs.mkdirSync(path.dirname(target), {recursive: true});
fs.writeFileSync(target, html, 'utf8');
console.log('Đã tạo ' + target + ' (' + Buffer.byteLength(html) + ' bytes)');
