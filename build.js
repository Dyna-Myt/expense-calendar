/**
 * Builds a self-contained index.html by inlining style.css and the JS files
 * into template.html, so the app works when you download just index.html.
 *
 * Run: node build.js
 */
const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let html = read('template.html');
const css = read('style.css');
const scripts = ['november-data.js', 'december-data.js', 'app.js'].map(read).join('\n\n');

const cssTag = '<link rel="stylesheet" href="style.css" />';
const scriptTags = [
  '<script src="november-data.js"></script>',
  '<script src="december-data.js"></script>',
  '<script src="app.js"></script>'
].join('\n  ');

if (!html.includes(cssTag) || !html.includes(scriptTags)) {
  throw new Error('template.html is missing the expected CSS/script tags.');
}

html = html.replace(cssTag, `<style>\n${css}\n  </style>`);
html = html.replace(scriptTags, `<script>\n${scripts}\n  </script>`);

fs.writeFileSync(path.join(root, 'index.html'), html, 'utf8');
console.log('Built self-contained index.html (' + Math.round(Buffer.byteLength(html) / 1024) + ' KB)');
