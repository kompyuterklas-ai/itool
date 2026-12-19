const fs = require('fs');
fs.mkdirSync('www/lib', { recursive: true });
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  fs.copyFileSync('node_modules/pdfjs-dist/build/' + f, 'www/lib/' + f);
}
console.log('PDF.js kopyalandi');
