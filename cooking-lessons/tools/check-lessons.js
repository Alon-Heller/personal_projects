// Validate lesson files with the app's own validator, without a browser.
//   node cooking-lessons/tools/check-lessons.js                 -> every file in lessons/index.json
//   node cooking-lessons/tools/check-lessons.js lessons/x.json  -> those files (plus the bank, for id/requires checks)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

global.window = {};
global.localStorage = { getItem: () => null, setItem: () => {} };
eval(fs.readFileSync(path.join(root, 'js/util.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'js/lessons.js'), 'utf8'));
const CL = window.CL;

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'lessons/index.json'), 'utf8'));
const unitIds = manifest.units.map((u) => u.id);
const extra = process.argv.slice(2).map((f) => path.resolve(process.cwd(), f));
const files = [...new Set([...manifest.files.map((f) => path.join(root, 'lessons', f)), ...extra])];

const all = [];
let problems = 0;
for (const file of files) {
  let list;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    list = Array.isArray(data) ? data : data.lessons;
    if (!Array.isArray(list)) throw new Error('expected { "lessons": [ ... ] }');
  } catch (e) {
    console.log(`✗ ${file}: ${e.message}`);
    problems++;
    continue;
  }
  list.forEach((raw) => all.push({ raw, file: path.relative(root, file) }));
}

const ids = new Map();
for (const { raw, file } of all) {
  const { lesson, errors, warnings } = CL.lessons.validate(raw, { unitIds, where: `${file} ${raw && raw.id}` });
  [...errors, ...warnings].forEach((m) => { console.log('✗ ' + m); problems++; });
  if (!lesson) continue;
  if (ids.has(lesson.id)) { console.log(`✗ duplicate id ${lesson.id} (${file} and ${ids.get(lesson.id)})`); problems++; }
  ids.set(lesson.id, file);
}
for (const { raw, file } of all) {
  (raw.requires || []).forEach((r) => {
    if (!ids.has(r)) { console.log(`✗ ${file} ${raw.id}: requires unknown lesson "${r}"`); problems++; }
  });
  const main = (raw.body || []).filter((b) => typeof b === 'string');
  const deep = (raw.body || []).filter((b) => b && b.deeper).flatMap((b) => b.body);
  const words = [...main, raw.tryIt || ''].join(' ').split(/\s+/).length + (deep.length ? '+' + deep.join(' ').split(/\s+/).length : '');
  console.log(`  ${String(raw.order ?? '-').padStart(2)} ${String(raw.unit).padEnd(15)} ${String(words).padStart(4)}w ${(raw.cards || []).length}c ${raw.stretch ? '★' : ' '}${raw.gathering ? 'G' : ' '} ${raw.id}`);
}
console.log(problems ? `${problems} problem(s)` : `OK: ${all.length} lessons`);
process.exit(problems ? 1 : 0);
