// Style checks from CONTENT_GUIDE.md that a program can catch. Run after
// check-lessons.js passes. It flags, it doesn't fix; a person still reviews
// every lesson for the parts that need judgement.
//   node cooking-lessons/tools/lint-lessons.js lessons/draft.json [...]
const fs = require('fs');
const path = require('path');

const files = process.argv.slice(2);
if (!files.length) {
  console.log('usage: node lint-lessons.js <lesson file> [...]');
  process.exit(2);
}

// Orders of all known lessons, for checking that "requires" points backwards.
const root = path.join(__dirname, '..', 'lessons');
const order = {};
for (const f of fs.readdirSync(root).filter((f) => f.endsWith('.json') && f !== 'index.json')) {
  try { (JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).lessons || []).forEach((l) => (order[l.id] ??= l.order)); } catch (_) {}
}

const words = (s) => s.split(/\s+/).filter(Boolean).length;
let total = 0;

for (const file of files) {
  const lessons = JSON.parse(fs.readFileSync(file, 'utf8')).lessons;
  for (const l of lessons) {
    const issues = [];
    const main = l.body.filter((b) => typeof b === 'string');
    const deeper = l.body.filter((b) => b && typeof b === 'object');
    const allText = [l.title, ...main, ...deeper.flatMap((d) => [d.deeper, ...d.body]), l.tryIt || '',
      ...l.cards.flatMap((c) => [c.q, c.a, c.why, ...(c.options || [])].filter(Boolean))].join('\n');

    if (/—/.test(allText)) issues.push('contains an em dash');
    if (main.some((b) => /^## (The )?science/i.test(b))) issues.push('has a tacked-on "The science" heading; build the lesson around its mechanisms instead');
    if (/\bet al\b|\(\d{4}\)|\b(19|20)\d\d\)/.test(allText)) issues.push('looks like it contains a citation');
    if (/\b(aubergine|courgette|cornflour)s?\b/i.test(allText)) issues.push('uses aubergine/courgette/cornflour (use eggplant/zucchini/cornstarch)');
    if (/\bflavor/i.test(allText)) issues.push('US spelling "flavor"');

    const w = words([...main, l.tryIt || ''].join(' '));
    if (w > 950) issues.push(`main text is ${w} words (aim for at most ~900, about 5 minutes)`);

    // Insights: "## 1. …" headings, each followed by a "**So:**" paragraph before the next heading.
    const heads = main.map((b, i) => [b, i]).filter(([b]) => /^## \d+\./.test(b));
    if (heads.length < 2 || heads.length > 3) issues.push(`has ${heads.length} numbered insights (expected 2–3)`);
    heads.forEach(([h, i], k) => {
      const end = k + 1 < heads.length ? heads[k + 1][1] : main.findIndex((b, j) => j > i && /^## (?!\d)/.test(b));
      const section = main.slice(i + 1, end === -1 ? undefined : end);
      if (!section.some((b) => b.startsWith('**So:**'))) issues.push(`insight "${h.slice(3, 50)}…" has no **So:** paragraph`);
      if (!section.some((b) => b.startsWith('**Step'))) issues.push(`insight "${h.slice(3, 50)}…" has no **Step** chain`);
    });

    const recall = l.cards.filter((c) => c.type === 'recall').length;
    const predict = l.cards.filter((c) => c.type === 'predict').length;
    if (recall < 2 || recall > 3) issues.push(`${recall} recall cards (expected 2–3)`);
    if (predict < 1 || predict > 2) issues.push(`${predict} predict cards (expected 1–2)`);
    const answers = l.cards.filter((c) => c.type === 'predict').map((c) => c.answer);

    (l.requires || []).forEach((r) => {
      if (order[r] !== undefined && order[r] >= l.order) issues.push(`requires "${r}", which comes later or at the same point`);
    });

    total += issues.length;
    console.log(`${issues.length ? '✗' : '✓'} ${String(l.order).padStart(2)} ${l.id} (${w}w, ${deeper.length} deeper, answers ${answers.join(',') || '-'})`);
    issues.forEach((m) => console.log('     - ' + m));
  }
}
console.log(total ? `${total} style issue(s)` : 'No style issues found.');
process.exit(total ? 1 : 0);
