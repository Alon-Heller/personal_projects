// Lesson bank: loading the JSON files, validating lessons, and parsing pasted
// lessons. No DOM here.
//
// Lesson format (see README for the full description):
//   id        "salt-volume-knob"   lowercase letters, digits, hyphens; unique
//   title     string
//   unit      one of the unit ids in lessons/index.json
//   tags      [string]
//   order     number (optional): position in the bank's teaching order
//   requires  [lesson id] (optional): lessons that should come first
//   stretch   boolean (optional): outside the comfort zone
//   gathering boolean (optional): dessert or baking for friends
//   updated   "YYYY-MM-DD" (optional): last time the lesson's content changed
//   body      blocks: "## heading", "- bullet", "> callout", a paragraph, or a
//             closed-by-default { "deeper": "But how…?", "body": [strings] }
//   cards     [ recall | predict ], at least one
//     recall:  { id, type: "recall",  q, a }
//     predict: { id, type: "predict", q, options: [2–4 strings], answer: index, why }
//   tryIt     string (optional): a small experiment, no extra shopping
(function () {
  const CL = window.CL;

  const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  const isStr = (x) => typeof x === 'string' && x.trim() !== '';

  // Check one lesson. Returns { lesson, errors, warnings }. `lesson` is a
  // cleaned-up copy (defaults filled in) and is only usable if errors is empty.
  // Messages are written for a person, not a programmer.
  function validate(input, { unitIds = [], where = '' } = {}) {
    const errors = [];
    const warnings = [];
    const label = where || (input && isStr(input.title) ? `“${input.title}”` : 'This lesson');
    const err = (m) => errors.push(`${label}: ${m}`);
    const warn = (m) => warnings.push(`${label}: ${m}`);

    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { lesson: null, errors: [`${label}: expected a lesson object { ... }.`], warnings };
    }
    const l = input;

    if (!isStr(l.id)) err('it needs an "id".');
    else if (!ID_RE.test(l.id)) err(`the id "${l.id}" should use only lowercase letters, digits and hyphens (like "salt-volume-knob").`);
    if (!isStr(l.title)) err('it needs a "title".');
    if (!isStr(l.unit)) err('it needs a "unit".');
    else if (unitIds.length && !unitIds.includes(l.unit)) warn(`unit "${l.unit}" isn't one of the known units, so it will show under "Other".`);

    let tags = [];
    if (l.tags === undefined) tags = [];
    else if (!Array.isArray(l.tags) || !l.tags.every(isStr)) err('"tags" should be a list of words, like ["soups", "vegan"].');
    else tags = [...new Set(l.tags.map((t) => t.trim().toLowerCase()))];

    // Body: a list of blocks, or (leniently) one string split on blank lines.
    let body = l.body;
    if (isStr(body)) body = body.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
    // A body block is a string, or a "go deeper" section:
    // { "deeper": "But how…?", "body": [strings] } (one level, no nesting).
    const isDeeper = (b) =>
      b && typeof b === 'object' && isStr(b.deeper) && Array.isArray(b.body) && b.body.length > 0 && b.body.every((x) => typeof x === 'string');
    if (!Array.isArray(body) || body.length === 0 || !body.every((b) => typeof b === 'string' || isDeeper(b))) {
      err('"body" should be a list of paragraphs (strings), or "go deeper" sections like { "deeper": "But how…?", "body": ["…"] }.');
      body = [];
    }

    const cards = [];
    if (!Array.isArray(l.cards) || l.cards.length === 0) {
      err('it needs at least one card in "cards".');
    } else {
      const seen = new Set();
      l.cards.forEach((c, i) => {
        const n = `card ${i + 1}`;
        if (!c || typeof c !== 'object') return err(`${n} isn't a card object.`);
        const id = isStr(c.id) ? c.id : `c${i + 1}`;
        if (seen.has(id)) return err(`${n} repeats the card id "${id}".`);
        seen.add(id);
        if (c.type === 'recall') {
          if (!isStr(c.q) || !isStr(c.a)) return err(`${n} (recall) needs "q" and "a".`);
          cards.push({ id, type: 'recall', q: c.q, a: c.a });
        } else if (c.type === 'predict') {
          if (!isStr(c.q)) return err(`${n} (predict) needs a question "q".`);
          if (!Array.isArray(c.options) || c.options.length < 2 || c.options.length > 4 || !c.options.every(isStr))
            return err(`${n} (predict) needs 2–4 "options".`);
          if (!Number.isInteger(c.answer) || c.answer < 0 || c.answer >= c.options.length)
            return err(`${n} (predict): "answer" should be the position of the right option, counting from 0 (0 to ${c.options.length - 1}).`);
          if (!isStr(c.why)) return err(`${n} (predict) needs a "why" explaining the answer.`);
          cards.push({ id, type: 'predict', q: c.q, options: c.options, answer: c.answer, why: c.why });
        } else {
          err(`${n} has type "${c.type}"; it should be "recall" or "predict".`);
        }
      });
    }

    if (l.tryIt !== undefined && l.tryIt !== null && typeof l.tryIt !== 'string') err('"tryIt" should be text.');
    if (l.requires !== undefined && (!Array.isArray(l.requires) || !l.requires.every(isStr))) err('"requires" should be a list of lesson ids.');
    if (l.updated !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(l.updated))) warn('"updated" should look like "2026-11-28".');

    const lesson = {
      id: l.id,
      title: isStr(l.title) ? l.title.trim() : '',
      unit: isStr(l.unit) ? l.unit.trim() : '',
      tags,
      order: Number.isFinite(l.order) ? l.order : null,
      requires: Array.isArray(l.requires) ? l.requires.filter(isStr) : [],
      stretch: l.stretch === true,
      gathering: l.gathering === true,
      updated: isStr(l.updated) ? l.updated : null,
      body,
      cards,
      tryIt: isStr(l.tryIt) ? l.tryIt.trim() : null,
    };
    return { lesson, errors, warnings };
  }

  // Load the manifest and every lesson file, plus lessons the user imported.
  // Returns { units, lessons, problems }. Broken lessons are skipped and
  // reported in `problems` instead of breaking the app.
  async function loadBank() {
    const problems = [];
    const res = await fetch('lessons/index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Couldn't load lessons/index.json (${res.status}).`);
    const manifest = await res.json();
    const units = Array.isArray(manifest.units) ? manifest.units : [];
    const unitIds = units.map((u) => u.id);

    const lessons = [];
    const ids = new Set();
    const add = (raw, where, source) => {
      const { lesson, errors, warnings } = validate(raw, { unitIds, where });
      problems.push(...warnings.map((m) => ({ level: 'warning', message: m })));
      if (errors.length) return problems.push(...errors.map((m) => ({ level: 'error', message: m })));
      if (ids.has(lesson.id)) return problems.push({ level: 'error', message: `${where}: the id "${lesson.id}" is already used by another lesson, so this one was skipped.` });
      ids.add(lesson.id);
      lessons.push({ ...lesson, source });
    };

    for (const file of manifest.files || []) {
      try {
        const r = await fetch('lessons/' + file, { cache: 'no-cache' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        const list = Array.isArray(data) ? data : data.lessons;
        if (!Array.isArray(list)) throw new Error('expected { "lessons": [ ... ] }');
        list.forEach((raw, i) => add(raw, `${file}, lesson ${i + 1}${raw && raw.id ? ` (${raw.id})` : ''}`, 'bank'));
      } catch (e) {
        problems.push({ level: 'error', message: `${file}: couldn't be read (${e.message}).` });
      }
    }

    // Bank order first; imported lessons after, oldest first.
    lessons.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
    CL.store
      .list('userLessons')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .forEach((rec) => add(rec.lesson, `Your lesson “${rec.lesson && rec.lesson.title}”`, 'user'));

    return { units, lessons, problems };
  }

  // Parse text pasted back from the Claude app. Tolerates code fences and
  // chatter around the JSON. Returns { lesson } or { error } with a friendly
  // message.
  function parsePasted(text, { unitIds = [] } = {}) {
    const t = String(text || '').trim();
    if (!t) return { error: 'Nothing was pasted yet.' };
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start === -1 || end <= start)
      return { error: "That doesn't contain a lesson. Paste Claude's whole reply, including the part between { and }." };
    let data;
    const json = t.slice(start, end + 1);
    try {
      data = JSON.parse(json);
    } catch (e) {
      // Copying out of a chat sometimes leaves raw line breaks inside strings
      // or curly quotes; retry once with those repaired.
      try {
        data = JSON.parse(repairJson(json));
      } catch (_) {
        return { error: `The lesson text isn't valid JSON, so it may have been cut off or edited. Try copying Claude's reply again. (Details: ${e.message})` };
      }
    }
    if (data && data.lesson) data = data.lesson;
    else if (data && Array.isArray(data.lessons) && data.lessons.length === 1) data = data.lessons[0];
    const { lesson, errors, warnings } = validate(data, { unitIds, where: 'The pasted lesson' });
    if (errors.length) return { error: 'Almost: a few parts are missing or malformed.', details: errors };
    return { lesson, warnings };
  }

  // Escape raw newlines/tabs inside string literals, and turn curly quotes
  // used as JSON delimiters (outside strings) into straight ones.
  function repairJson(s) {
    let out = '';
    let inStr = false;
    for (let i = 0; i < s.length; i++) {
      let c = s[i];
      if (!inStr && (c === '“' || c === '”')) c = '"';
      if (inStr && c === '\\') { out += c + (s[i + 1] || ''); i++; continue; }
      if (c === '"') inStr = !inStr;
      if (inStr && c === '\n') { out += '\\n'; continue; }
      if (inStr && c === '\r') continue;
      if (inStr && c === '\t') { out += '\\t'; continue; }
      out += c;
    }
    return out;
  }

  CL.lessons = { validate, loadBank, parsePasted };
})();
