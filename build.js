/**
 * Builds two self-contained HTML files by inlining CSS and JS into template.html:
 *   index.html — clean, empty app (no seeded data) — this is what you share
 *   demo.html  — optional preview with anonymized sample Nov/Dec 2026 data
 *
 * Run: node build.js
 */
const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const template = read('template.html');
const css = read('style.css');
const app = read('app.js');
const dataFiles = ['november-data.js', 'december-data.js'];

const cssTag = '<link rel="stylesheet" href="style.css" />';
const scriptTags = [
  '<script src="november-data.js"></script>',
  '<script src="december-data.js"></script>',
  '<script src="app.js"></script>'
].join('\n  ');

if (!template.includes(cssTag) || !template.includes(scriptTags)) {
  throw new Error('template.html is missing the expected CSS/script tags.');
}

function build(outName, scripts) {
  const html = template
    .replace(cssTag, `<style>\n${css}\n  </style>`)
    .replace(scriptTags, `<script>\n${scripts.join('\n\n')}\n  </script>`);
  fs.writeFileSync(path.join(root, outName), html, 'utf8');
  console.log(`Built ${outName} (${Math.round(Buffer.byteLength(html) / 1024)} KB)`);
}

build('index.html', [app]);
build('demo.html', [...dataFiles.map(read), app]);
