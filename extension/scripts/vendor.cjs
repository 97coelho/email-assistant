const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const copy = (source, target) => {
  const dest = path.join(root, 'vendor', target);
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  fs.cpSync(path.join(root, 'node_modules', source), dest, {recursive: true});
};
copy('pdfjs-dist/build/pdf.mjs', 'pdf.mjs');
copy('pdfjs-dist/build/pdf.worker.mjs', 'pdf.worker.mjs');
copy('pdfjs-dist/cmaps', 'cmaps');
copy('pdfjs-dist/standard_fonts', 'standard_fonts');
copy('pdfjs-dist/LICENSE', 'PDFJS-LICENSE');
copy('mammoth/mammoth.browser.js', 'mammoth.browser.js');
copy('mammoth/LICENSE', 'MAMMOTH-LICENSE');

const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const notices = [];
for (const [relative, metadata] of Object.entries(lock.packages)) {
  if (!relative) continue;
  const folder = path.join(root, relative);
  if (!fs.existsSync(folder)) continue;
  notices.push(`${relative} — ${metadata.version} — ${metadata.license || 'See license below'}`);
  for (const file of fs.readdirSync(folder)) {
    if (/^(license|licence|copying|notice)(\.|$)/i.test(file) && fs.statSync(path.join(folder, file)).isFile()) {
      notices.push(fs.readFileSync(path.join(folder, file), 'utf8'));
    }
  }
}
fs.writeFileSync(path.join(root, 'vendor/THIRD-PARTY-NOTICES.txt'), notices.join('\n\n'));
