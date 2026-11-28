// Small shared helpers. Everything hangs off one global namespace (window.CL)
// so the app runs from plain <script> tags with no build step.
(function () {
  const CL = (window.CL = window.CL || {});

  // The app's display name lives here only, so a rename touches one line.
  CL.APP_NAME = 'Thought for Food';

  const pad = (n) => String(n).padStart(2, '0');

  // Local calendar day as "YYYY-MM-DD".
  CL.dayKey = (d = new Date()) => {
    d = new Date(d);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  // Whole calendar days from a to b (local time, DST-safe).
  CL.daysBetween = (a, b) => {
    const da = toDate(a), db = toDate(b);
    const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
    const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
    return Math.round((ub - ua) / 86400000);
  };

  // "YYYY-MM-DD" plus n days, as "YYYY-MM-DD".
  CL.addDays = (day, n) => {
    const d = toDate(day);
    d.setDate(d.getDate() + n);
    return CL.dayKey(d);
  };

  // "YYYY-MM-DD" is parsed as local midnight, anything else via Date.
  function toDate(x) {
    if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) {
      const [y, m, d] = x.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date(x);
  }

  CL.esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  CL.newId = () =>
    window.crypto && crypto.randomUUID
      ? crypto.randomUUID()
      : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  CL.nowIso = () => new Date().toISOString();

  // Inline formatting for lesson text: **bold** and *italic*, after escaping.
  CL.inline = (s) =>
    CL.esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');

  // A lesson body is an array of blocks:
  //   "## Heading"      -> subheading
  //   "- item"          -> bullet (consecutive bullets form one list)
  //   "> note"          -> callout
  //   anything else     -> paragraph
  //   { "deeper": "But how…?", "body": [ …string blocks… ] }
  //                     -> a "go deeper" section, closed until opened
  CL.renderBody = (blocks) => {
    let html = '';
    let inList = false;
    for (const raw of blocks) {
      if (raw && typeof raw === 'object') {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<details class="deeper"><summary>${CL.inline(raw.deeper)}</summary><div class="deeper-body">${CL.renderBody(raw.body)}</div></details>`;
        continue;
      }
      const b = String(raw).trim();
      const isItem = b.startsWith('- ');
      if (inList && !isItem) { html += '</ul>'; inList = false; }
      if (isItem) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${CL.inline(b.slice(2))}</li>`;
      } else if (b.startsWith('## ')) {
        html += `<h3>${CL.inline(b.slice(3))}</h3>`;
      } else if (b.startsWith('> ')) {
        html += `<aside class="callout">${CL.inline(b.slice(2))}</aside>`;
      } else if (b) {
        html += `<p>${CL.inline(b)}</p>`;
      }
    }
    if (inList) html += '</ul>';
    return html;
  };

  // Rough reading time in whole minutes (about 200 words a minute), not
  // counting the optional "go deeper" sections.
  CL.readMinutes = (lesson) => {
    const text = [...lesson.body.filter((b) => typeof b === 'string'), lesson.tryIt || ''].join(' ');
    return Math.max(1, Math.round(text.split(/\s+/).length / 200));
  };
})();
