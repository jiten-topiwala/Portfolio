#!/usr/bin/env node
/**
 * build-home.js — bake the homepage HTML from content/*.json.
 *
 * Why: a browser-rendered page ships an empty shell, so it flashes before it
 * fills and needs a separate crawler-only copy. Google's guidance is to
 * pre-render instead. shared/render.js is the one renderer; this runs it in
 * Node and writes the result between the <!--C:id:S--> markers in index.html.
 *
 * Run: node scripts/build-home.js   (seo-build.js runs it automatically)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'content', f), 'utf8'));

const FILES = ['profile', 'projects', 'experience', 'skills', 'publications',
  'awards', 'services', 'contact', 'site', 'patents', 'certifications', 'education',
  'leadership', 'memberships'];

(async () => {
  // a malformed file must stop the build: it used to be caught here and published as an empty section
  const REQUIRED = ['profile', 'projects', 'experience', 'skills', 'publications', 'awards', 'services', 'contact', 'site'];
  const data = {};
  for (const name of FILES) {
    try {
      data[name] = read(name + '.json');
    } catch (err) {
      if (err.code === 'ENOENT' && !REQUIRED.includes(name)) continue;   // genuinely optional file
      console.error(`ERROR: content/${name}.json — ${err.message}`);
      process.exit(1);
    }
  }

  // same content hashes the rest of the build uses, so a changed image busts its cache
  const av = {};
  const imgDir = path.join(ROOT, 'Images');
  for (const file of fs.readdirSync(imgDir)) {
    if (!/\.(webp|png|jpe?g|gif|svg)$/i.test(file)) continue;
    av['Images/' + file] = crypto.createHash('md5').update(fs.readFileSync(path.join(imgDir, file))).digest('hex').slice(0, 8);
  }

  const { renderAll, interactiveData } = await import('../shared/render.js');
  const parts = renderAll(data, { base: './', av });

  const indexPath = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');

  let filled = 0;
  const missing = [];
  for (const [id, markup] of Object.entries(parts)) {
    const re = new RegExp(`(<!--C:${id}:S-->)[\\s\\S]*?(<!--C:${id}:E-->)`);
    if (!re.test(html)) { missing.push(id); continue; }
    html = html.replace(re, (_m, a, b) => a + markup + b);
    filled++;
  }
  if (missing.length) {
    console.error('ERROR: index.html has no marker for: ' + missing.join(', '));
    process.exit(1);
  }

  // the only data the browser still needs: typewriter roles, skills panels, form strings
  const island = `<script type="application/json" id="site-data">${JSON.stringify(interactiveData(data)).replace(/</g, '\\u003c')}</script>`;
  const islandRe = /<!--DATA:START-->[\s\S]*?<!--DATA:END-->/;
  if (!islandRe.test(html)) {
    console.error('ERROR: index.html is missing its <!--DATA:START--> / <!--DATA:END--> markers.');
    process.exit(1);
  }
  html = html.replace(islandRe, () => `<!--DATA:START-->${island}<!--DATA:END-->`);

  fs.writeFileSync(indexPath, html);
  console.log(`home baked: ${filled} regions, data island ${(island.length / 1024).toFixed(1)} KB`);
})();
