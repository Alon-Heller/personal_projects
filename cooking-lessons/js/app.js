// UI: tabs, screens and taps.
(function () {
  const CL = window.CL;
  const { esc, inline, store, model } = CL;

  const view = document.getElementById('view');
  const TABS = ['today', 'library', 'notebook', 'steer'];
  const RATINGS = { 1: 'meh', 2: 'fine', 3: 'good', 4: 'loved it' };

  let bank = null; // { units, lessons, problems }
  const byId = (id) => bank.lessons.find((l) => l.id === id);
  const unitTitle = (id) => (bank.units.find((u) => u.id === id) || { title: 'Other' }).title;

  // In-memory state for this visit to Today. Nothing here needs to survive a
  // reload: due cards and the open lesson are recomputed from storage.
  const session = {
    day: null,
    queue: [], // card keys in this round of review
    pos: 0, // index of the card being shown
    reviewOpen: true, // false once the user is done reviewing for now
    justFinished: null, // lesson id finished in this visit, for the "learned" note
    tryOpen: null, // lesson id whose note box is open
  };

  function resetSessionIfNewDay() {
    const d = CL.dayKey();
    if (session.day === d) return;
    Object.assign(session, { day: d, queue: [], pos: 0, reviewOpen: true, justFinished: null, tryOpen: null });
    startReviewRound();
  }

  function startReviewRound() {
    session.queue = model.dueCards(bank.lessons).slice(0, model.REVIEW_BATCH).map((c) => c.id);
    session.pos = 0;
  }

  // ---------- Routing ----------
  // #today, #library, #lesson/<id>, #notebook, #steer

  function route() {
    const [tab, arg] = location.hash.replace(/^#/, '').split('/');
    if (tab === 'lesson' && arg) return { tab: 'library', lessonId: decodeURIComponent(arg) };
    return { tab: TABS.includes(tab) ? tab : 'today' };
  }

  function render({ keepScroll = false } = {}) {
    const y = window.scrollY;
    const r = route();
    document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === r.tab));
    if (r.lessonId) renderLesson(r.lessonId);
    else if (r.tab === 'library') renderLibrary();
    else if (r.tab === 'today') renderToday();
    else if (r.tab === 'notebook') renderNotebook();
    else renderPlaceholder('Steer', 'Focus, asking a question, and backup come in the next step.');
    window.scrollTo(0, keepScroll ? y : 0);
  }

  function renderPlaceholder(title, text) {
    view.innerHTML = `
      <header class="top"><h1>${esc(title)}</h1></header>
      <div class="empty"><p>${esc(text)}</p></div>`;
  }

  // ---------- Today ----------

  function renderToday() {
    resetSessionIfNewDay();
    const p = model.progress();
    const date = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    view.innerHTML = `
      <header class="top">
        <h1>Today</h1>
        <p class="sub">${esc(date)}${p.learned ? ` · ${p.learned} lesson${p.learned > 1 ? 's' : ''} learned · ${p.mastered} card${p.mastered === 1 ? '' : 's'} mastered` : ''}</p>
      </header>
      ${reviewSection()}
      ${lessonSection()}`;
  }

  function reviewSection() {
    if (!session.reviewOpen) return '';
    const key = session.queue[session.pos];
    if (key) {
      const { lesson, card } = findCard(key) || {};
      if (!card) { session.pos++; return reviewSection(); }
      return `
        <section class="today-block">
          <div class="block-head">
            <h2>Review <span class="muted small">${session.pos + 1} of ${session.queue.length}</span></h2>
            <button class="link" data-act="end-review">Skip review</button>
          </div>
          ${cardHtml(lesson, card, { mode: 'review' })}
        </section>`;
    }
    // Round finished (or nothing was due).
    const more = model.dueCards(bank.lessons).length;
    if (!session.queue.length && !more) return ''; // nothing due: no review block at all
    return `
      <section class="today-block quiet">
        <p>${session.queue.length ? 'Review done.' : ''} ${more ? `${more} more card${more > 1 ? 's are' : ' is'} due if you feel like it.` : ''}</p>
        ${more ? `<button class="btn" data-act="more-review">Review ${Math.min(more, model.REVIEW_BATCH)} more</button>` : ''}
      </section>`;
  }

  function lessonSection() {
    const curId = model.currentLessonId(bank.lessons);
    if (curId) {
      const l = byId(curId);
      return `
        <section class="today-block lesson-block">
          <div class="block-head">
            <h2>New lesson</h2>
            <button class="link" data-act="know" data-lesson="${esc(l.id)}">I already know this</button>
          </div>
          ${lessonArticle(l)}
          ${cardsSection(l)}
          ${l.tryIt ? tryItHtml(l) : ''}
          <div class="finish">
            ${ratingRow(l)}
            <button class="btn primary" data-act="finish" data-lesson="${esc(l.id)}">Finish lesson</button>
            <p class="muted small">Its cards will join your review.</p>
          </div>
        </section>`;
    }

    let html = '';
    const done = session.justFinished && byId(session.justFinished);
    if (done) {
      const st = model.stateOf(done.id) || {};
      html += `
        <section class="today-block quiet">
          <p>✓ <strong>${esc(done.title)}</strong> ${st.knewIt ? 'marked as known. Its cards will check in now and then.' : `learned. Its ${done.cards.length} cards join your review.`}</p>
          ${st.knewIt ? '' : `<div class="rate-late"><span class="muted small">How did it land?</span> ${ratingRow(done, { compact: true })}</div>`}
        </section>`;
    }

    const next = model.pickNext(bank.lessons);
    if (!next) {
      return html + `<section class="today-block quiet"><p>You've been through every lesson in the bank. 🎉 You can re-read any of them in the Library, and soon ask for new ones in Steer.</p></section>`;
    }
    const learnedToday = model.today().lessons.some(model.isLearned);
    return (
      html +
      `<section class="today-block teaser">
        <p class="kicker">${learnedToday ? 'One more?' : 'Today’s lesson'} · ${esc(unitTitle(next.unit))} · ${CL.readMinutes(next)} min ${flagChips(next)}</p>
        <h2 class="teaser-title">${esc(next.title)}</h2>
        <div class="teaser-actions">
          <button class="btn primary" data-act="start" data-lesson="${esc(next.id)}">Start</button>
          <button class="link" data-act="know" data-lesson="${esc(next.id)}">I already know this</button>
        </div>
      </section>`
    );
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
    const learned = bank.lessons.filter((l) => model.isLearned(l.id)).length;

    view.innerHTML = `
      <header class="top">
        <h1>Library</h1>
        <p class="sub">${bank.lessons.length} lessons across ${filled.length} units${learned ? ` · ${learned} learned` : ''}</p>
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
    const st = model.stateOf(l.id) || {};
    return `
      <li>
        <a class="lesson-row ${st.learnedAt ? 'learned' : ''}" href="#lesson/${encodeURIComponent(l.id)}">
          <span class="lr-title">${st.learnedAt ? '<span class="check" aria-label="learned">✓</span>' : ''}${esc(l.title)}</span>
          <span class="lr-meta">${flagChips(l)}${st.rating ? `<span class="stars" title="${RATINGS[st.rating]}">${'●'.repeat(st.rating)}${'○'.repeat(4 - st.rating)}</span>` : ''}<span>${CL.readMinutes(l)} min</span></span>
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

  // ---------- Lesson reader (Library) ----------

  function renderLesson(id) {
    const l = byId(id);
    if (!l) {
      view.innerHTML = `<div class="empty"><p>That lesson isn't in the bank.</p><p><a href="#library">Back to the Library</a></p></div>`;
      return;
    }
    const st = model.stateOf(l.id) || {};
    const reqs = l.requires.map(byId).filter(Boolean);
    view.innerHTML = `
      <a class="back" href="#library">← Library</a>
      ${lessonArticle(l)}
      ${reqs.length ? `<p class="muted small">Builds on: ${reqs.map((r) => `<a href="#lesson/${encodeURIComponent(r.id)}">${esc(r.title)}</a>`).join(' · ')}</p>` : ''}
      ${cardsSection(l)}
      ${l.tryIt ? tryItHtml(l) : ''}
      <div class="finish">
        ${ratingRow(l)}
        ${st.learnedAt
          ? `<p class="muted small">${st.knewIt ? 'Marked as known' : 'Learned'} ${new Date(st.learnedAt).toLocaleDateString()}.</p>`
          : `<button class="btn" data-act="finish" data-lesson="${esc(l.id)}">Mark as learned</button> <button class="link" data-act="know" data-lesson="${esc(l.id)}">I already know this</button>`}
      </div>`;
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

  function cardsSection(l) {
    return `
      <section class="cards">
        <h2>Check yourself</h2>
        ${l.cards.map((c) => cardHtml(l, c)).join('')}
      </section>`;
  }

  // ---------- Try it and notes ----------

  function tryItHtml(l) {
    const notes = model.notesFor(l.id);
    const open = session.tryOpen === l.id;
    return `
      <section class="try">
        <h2>Try it <span class="muted small">(optional)</span></h2>
        <p>${inline(l.tryIt)}</p>
        ${notes.map((n) => `<p class="note">📝 ${n.text ? esc(n.text) : '<span class="muted">Tried it.</span>'} <span class="muted small">${new Date(n.triedAt).toLocaleDateString()}</span></p>`).join('')}
        ${open
          ? `<form class="note-form" data-lesson="${esc(l.id)}">
               <input name="text" maxlength="280" placeholder="One line: what happened? (optional)" autocomplete="off">
               <button class="btn primary" type="submit">Save to notebook</button>
               <button class="link" type="button" data-act="cancel-note">Cancel</button>
             </form>`
          : `<button class="btn" data-act="tried" data-lesson="${esc(l.id)}">${notes.length ? 'Tried it again' : 'I tried it'}</button>`}
      </section>`;
  }

  // ---------- Rating ----------

  function ratingRow(l, { compact = false } = {}) {
    const cur = (model.stateOf(l.id) || {}).rating;
    return `
      <div class="rating ${compact ? 'compact' : ''}" role="group" aria-label="How much did this land?">
        ${compact ? '' : '<span class="rating-label">How did it land?</span>'}
        ${[1, 2, 3, 4]
          .map((n) => `<button class="rate ${cur === n ? 'on' : ''}" data-act="rate" data-lesson="${esc(l.id)}" data-n="${n}" title="${RATINGS[n]}">${n}<small>${RATINGS[n]}</small></button>`)
          .join('')}
      </div>`;
  }

  // ---------- Notebook ----------

  function renderNotebook() {
    const notes = store.list('notes').sort((a, b) => b.triedAt.localeCompare(a.triedAt));
    view.innerHTML = `
      <header class="top">
        <h1>Notebook</h1>
        <p class="sub">${notes.length ? `${notes.length} experiment${notes.length > 1 ? 's' : ''} tried` : 'Experiments you try will collect here.'}</p>
      </header>
      ${notes.length
        ? `<ul class="notebook">${notes
            .map((n) => {
              const l = byId(n.lessonId);
              return `<li>
                <p class="nb-date muted small">${new Date(n.triedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                <p class="nb-text">${n.text ? esc(n.text) : '<span class="muted">Tried it.</span>'}</p>
                ${l ? `<p class="small"><a href="#lesson/${encodeURIComponent(l.id)}">${esc(l.title)}</a></p>` : ''}
              </li>`;
            })
            .join('')}</ul>`
        : `<div class="empty"><p>When a lesson has a “Try it” and you give it a go, tap <em>I tried it</em> and add a line. Skipping costs nothing.</p></div>`}`;
  }

  // ---------- Cards ----------
  // mode "practice" (inside a lesson): nothing is recorded.
  // mode "review" (Today): the answer moves the card between Leitner boxes.

  function cardHtml(l, c, { mode = 'practice' } = {}) {
    const key = model.cardKey(l.id, c.id);
    const from = mode === 'review' ? `<p class="from muted small">From: ${esc(l.title)}</p>` : '';
    if (c.type === 'recall') {
      return `
        <div class="card recall" data-card="${esc(key)}" data-mode="${mode}">
          <p class="card-kind">Recall</p>
          <p class="q">${inline(c.q)}</p>
          <button class="btn" data-act="reveal">Show answer</button>
          <div class="reveal" hidden>
            <p>${inline(c.a)}</p>
            ${mode === 'review'
              ? `<div class="grade"><button class="btn good" data-act="got">Got it</button><button class="btn" data-act="miss">Not yet</button></div>`
              : ''}
          </div>
          ${from}
        </div>`;
    }
    // Show options in a fresh random order each time, so the right answer's
    // position can't be memorised.
    const order = shuffle(c.options.map((_, i) => i));
    return `
      <div class="card predict" data-card="${esc(key)}" data-mode="${mode}">
        <p class="card-kind">Predict</p>
        <p class="q">${inline(c.q)}</p>
        <div class="options">
          ${order.map((i) => `<button class="option" data-act="pick" data-i="${i}">${inline(c.options[i])}</button>`).join('')}
        </div>
        <div class="reveal" hidden>
          <p class="verdict"></p>
          <p>${inline(c.why)}</p>
          ${mode === 'review' ? `<div class="grade"><button class="btn primary" data-act="next">Next</button></div>` : ''}
        </div>
        ${from}
      </div>`;
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function findCard(key) {
    const i = key.lastIndexOf(':');
    const lesson = byId(key.slice(0, i));
    const card = lesson && lesson.cards.find((c) => c.id === key.slice(i + 1));
    return card ? { lesson, card } : null;
  }

  // ---------- Taps ----------

  function advanceReview(key, gotIt) {
    model.grade(key, gotIt);
    model.noteReviewed();
    session.pos++;
    render({ keepScroll: true });
  }

  view.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const cardEl = btn.closest('[data-card]');
    const lesson = btn.dataset.lesson && byId(btn.dataset.lesson);

    if (act === 'reveal') {
      btn.hidden = true;
      cardEl.querySelector('.reveal').hidden = false;
      const g = cardEl.querySelector('.grade .btn');
      if (g) g.focus();
    }

    if (act === 'pick') {
      const { card } = findCard(cardEl.dataset.card);
      const picked = Number(btn.dataset.i);
      const right = picked === card.answer;
      cardEl.querySelectorAll('.option').forEach((o) => {
        const i = Number(o.dataset.i);
        o.disabled = true;
        if (i === card.answer) o.classList.add('correct');
        else if (i === picked) o.classList.add('wrong');
      });
      cardEl.dataset.result = right ? 'got' : 'miss';
      const verdict = cardEl.querySelector('.verdict');
      verdict.textContent = right ? 'Spot on.' : 'Not quite. Here’s what happens:';
      verdict.classList.add(right ? 'good' : 'miss');
      cardEl.querySelector('.reveal').hidden = false;
      const n = cardEl.querySelector('[data-act="next"]');
      if (n) n.focus();
    }

    if (act === 'got' || act === 'miss') advanceReview(cardEl.dataset.card, act === 'got');
    if (act === 'next') advanceReview(cardEl.dataset.card, cardEl.dataset.result === 'got');
    if (act === 'end-review') { session.reviewOpen = false; render({ keepScroll: true }); }
    if (act === 'more-review') { session.reviewOpen = true; startReviewRound(); render({ keepScroll: true }); }

    if (act === 'start' && lesson) {
      model.openLesson(lesson);
      session.justFinished = null;
      render({ keepScroll: true });
      const block = view.querySelector('.lesson-block');
      if (block) block.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    if ((act === 'finish' || act === 'know') && lesson) {
      model.finishLesson(lesson, { known: act === 'know' });
      if (route().tab === 'today' && !route().lessonId) session.justFinished = lesson.id;
      render({ keepScroll: route().tab !== 'today' });
    }

    if (act === 'rate' && lesson) {
      const n = Number(btn.dataset.n);
      const cur = (model.stateOf(lesson.id) || {}).rating;
      model.rate(lesson.id, cur === n ? null : n); // tap again to clear
      render({ keepScroll: true });
    }

    if (act === 'tried' && lesson) {
      session.tryOpen = lesson.id;
      render({ keepScroll: true });
      const input = view.querySelector('.note-form input');
      if (input) input.focus();
    }
    if (act === 'cancel-note') { session.tryOpen = null; render({ keepScroll: true }); }
  });

  view.addEventListener('submit', (e) => {
    const form = e.target.closest('.note-form');
    if (!form) return;
    e.preventDefault();
    model.addNote(form.dataset.lesson, form.elements.text.value);
    session.tryOpen = null;
    render({ keepScroll: true });
  });

  // Desktop shortcuts during review: Space/Enter reveals, 1 = got it, 2 = not yet,
  // and 1–4 pick a predict option. Ignored while typing.
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const card = view.querySelector('.card[data-mode="review"]');
    if (!card) return;
    const revealed = !card.querySelector('.reveal').hidden;
    const click = (sel) => { const b = card.querySelector(sel); if (b && !b.disabled && !b.hidden) { e.preventDefault(); b.click(); } };
    if (card.classList.contains('recall')) {
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) click('[data-act="reveal"]');
      else if (revealed && e.key === '1') click('[data-act="got"]');
      else if (revealed && e.key === '2') click('[data-act="miss"]');
    } else if (!revealed && /^[1-4]$/.test(e.key)) {
      click(`.option:nth-child(${e.key})`);
    }
  });

  // Data changed in another tab: redraw.
  store.subscribe(() => { if (bank && document.hidden) render({ keepScroll: true }); });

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
      model.syncCards(bank.lessons);
    } catch (e) {
      view.innerHTML = `<div class="empty"><p>Couldn't load the lessons.</p><p class="muted small">${esc(e.message)}</p></div>`;
      return;
    }
    window.addEventListener('hashchange', () => render());
    // Coming back to the tab on a new day starts a fresh Today.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && route().tab === 'today' && session.day !== CL.dayKey()) render(); });
    render();
  }

  start();
})();
