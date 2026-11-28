// UI: tabs, screens and taps.
(function () {
  const CL = window.CL;
  const { esc, inline } = CL;

  const view = document.getElementById('view');
  const TABS = ['today', 'library', 'notebook', 'steer'];

  let bank = null; // { units, lessons, problems }
  const byId = (id) => bank.lessons.find((l) => l.id === id);
  const unitTitle = (id) => (bank.units.find((u) => u.id === id) || { title: 'Other' }).title;

  // ---------- Routing ----------
  // #today, #library, #lesson/<id>, #notebook, #steer

  function route() {
    const [tab, arg] = location.hash.replace(/^#/, '').split('/');
    if (tab === 'lesson' && arg) return { tab: 'library', lessonId: decodeURIComponent(arg) };
    return { tab: TABS.includes(tab) ? tab : 'today' };
  }

  function render() {
    const r = route();
    document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === r.tab));
    if (r.lessonId) renderLesson(r.lessonId);
    else if (r.tab === 'library') renderLibrary();
    else if (r.tab === 'today') renderPlaceholder('Today', 'Review cards and a new lesson arrive in the next step. For now, browse the Library.');
    else if (r.tab === 'notebook') renderPlaceholder('Notebook', 'Experiments you tried, with your notes, will collect here.');
    else renderPlaceholder('Steer', 'Focus, asking a question, and backup come in a later step.');
    window.scrollTo(0, 0);
  }

  function renderPlaceholder(title, text) {
    view.innerHTML = `
      <header class="top"><h1>${esc(title)}</h1></header>
      <div class="empty"><p>${esc(text)}</p></div>`;
  }

  // ---------- Library ----------

  function renderLibrary() {
    const groups = [...bank.units.map((u) => u.id), 'other'].map((uid) => ({
      uid,
      title: uid === 'other' ? 'Other' : unitTitle(uid),
      lessons: bank.lessons.filter((l) =>
        uid === 'other' ? !bank.units.some((u) => u.id === l.unit) : l.unit === uid
      ),
    }));
    const filled = groups.filter((g) => g.lessons.length);
    const emptyUnits = groups.filter((g) => !g.lessons.length && g.uid !== 'other');

    view.innerHTML = `
      <header class="top">
        <h1>Library</h1>
        <p class="sub">${bank.lessons.length} lessons across ${filled.length} units</p>
      </header>
      ${renderProblems()}
      ${filled
        .map(
          (g) => `
        <section class="unit">
          <h2>${esc(g.title)}</h2>
          <ul class="lesson-list">
            ${g.lessons.map(lessonRow).join('')}
          </ul>
        </section>`
        )
        .join('')}
      ${emptyUnits.length ? `<p class="muted small">Coming later: ${emptyUnits.map((g) => esc(g.title)).join(' · ')}</p>` : ''}`;
  }

  function lessonRow(l) {
    return `
      <li>
        <a class="lesson-row" href="#lesson/${encodeURIComponent(l.id)}">
          <span class="lr-title">${esc(l.title)}</span>
          <span class="lr-meta">${flagChips(l)}<span>${CL.readMinutes(l)} min</span></span>
        </a>
      </li>`;
  }

  function flagChips(l) {
    return (
      (l.stretch ? '<span class="chip stretch">stretch</span>' : '') +
      (l.gathering ? '<span class="chip gathering">gathering</span>' : '') +
      (l.source === 'user' ? '<span class="chip asked">asked</span>' : '')
    );
  }

  function renderProblems() {
    if (!bank.problems.length) return '';
    const errs = bank.problems.filter((p) => p.level === 'error').length;
    return `
      <details class="problems" ${errs ? 'open' : ''}>
        <summary>${errs ? `${errs} lesson problem${errs > 1 ? 's' : ''}` : 'Notes on the lesson files'}</summary>
        <ul>${bank.problems.map((p) => `<li class="${p.level}">${esc(p.message)}</li>`).join('')}</ul>
      </details>`;
  }

  // ---------- Lesson reader ----------

  function renderLesson(id) {
    const l = byId(id);
    if (!l) {
      view.innerHTML = `<div class="empty"><p>That lesson isn't in the bank.</p><p><a href="#library">Back to the Library</a></p></div>`;
      return;
    }
    const reqs = l.requires.map(byId).filter(Boolean);
    view.innerHTML = `
      <a class="back" href="#library">← Library</a>
      ${lessonArticle(l)}
      ${reqs.length ? `<p class="muted small">Builds on: ${reqs.map((r) => `<a href="#lesson/${encodeURIComponent(r.id)}">${esc(r.title)}</a>`).join(' · ')}</p>` : ''}
      <section class="cards">
        <h2>Check yourself</h2>
        ${l.cards.map((c) => cardHtml(l, c)).join('')}
      </section>
      ${l.tryIt ? tryItHtml(l) : ''}`;
  }

  function lessonArticle(l) {
    return `
      <article class="lesson">
        <p class="kicker">${esc(unitTitle(l.unit))} · ${CL.readMinutes(l)} min ${flagChips(l)}</p>
        <h1>${esc(l.title)}</h1>
        <div class="prose">${CL.renderBody(l.body)}</div>
        <p class="tags">${l.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join(' ')}</p>
      </article>`;
  }

  function tryItHtml(l) {
    return `
      <section class="try">
        <h2>Try it <span class="muted small">(optional)</span></h2>
        <p>${inline(l.tryIt)}</p>
      </section>`;
  }

  // ---------- Cards ----------
  // Shared by the lesson reader and (next step) the Today review.

  function cardHtml(l, c) {
    const key = `${l.id}:${c.id}`;
    if (c.type === 'recall') {
      return `
        <div class="card recall" data-card="${esc(key)}">
          <p class="card-kind">Recall</p>
          <p class="q">${inline(c.q)}</p>
          <button class="btn" data-act="reveal">Show answer</button>
          <div class="reveal" hidden><p>${inline(c.a)}</p></div>
        </div>`;
    }
    return `
      <div class="card predict" data-card="${esc(key)}">
        <p class="card-kind">Predict</p>
        <p class="q">${inline(c.q)}</p>
        <div class="options">
          ${c.options.map((o, i) => `<button class="option" data-act="pick" data-i="${i}">${inline(o)}</button>`).join('')}
        </div>
        <div class="reveal" hidden>
          <p class="verdict"></p>
          <p>${inline(c.why)}</p>
        </div>
      </div>`;
  }

  function findCard(key) {
    const i = key.lastIndexOf(':');
    const l = byId(key.slice(0, i));
    return l && l.cards.find((c) => c.id === key.slice(i + 1));
  }

  view.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const cardEl = btn.closest('[data-card]');
    if (!cardEl) return;
    const card = findCard(cardEl.dataset.card);
    if (!card) return;

    if (btn.dataset.act === 'reveal') {
      btn.hidden = true;
      cardEl.querySelector('.reveal').hidden = false;
    }

    if (btn.dataset.act === 'pick') {
      const picked = Number(btn.dataset.i);
      const right = picked === card.answer;
      cardEl.querySelectorAll('.option').forEach((o, i) => {
        o.disabled = true;
        if (i === card.answer) o.classList.add('correct');
        else if (i === picked) o.classList.add('wrong');
      });
      cardEl.classList.add('answered');
      const verdict = cardEl.querySelector('.verdict');
      verdict.textContent = right ? 'Spot on.' : 'Not quite. Here’s what happens:';
      verdict.classList.add(right ? 'good' : 'miss');
      cardEl.querySelector('.reveal').hidden = false;
    }
  });

  // ---------- Start ----------

  async function start() {
    document.title = CL.APP_NAME;
    document.querySelectorAll('[data-app-name]').forEach((el) => (el.textContent = CL.APP_NAME));
    if (location.protocol === 'file:') {
      view.innerHTML = `<div class="empty"><p>This app needs to be served, not opened as a file, so it can load its lessons.</p>
        <p>From the repo folder run <code>python3 -m http.server</code>, then open <code>http://localhost:8000/cooking-lessons/</code>.</p></div>`;
      return;
    }
    try {
      bank = await CL.lessons.loadBank();
    } catch (e) {
      view.innerHTML = `<div class="empty"><p>Couldn't load the lessons.</p><p class="muted small">${esc(e.message)}</p></div>`;
      return;
    }
    window.addEventListener('hashchange', render);
    render();
  }

  start();
})();
