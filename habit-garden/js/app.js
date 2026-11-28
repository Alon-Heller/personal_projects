// UI: tabs and screens.
(function () {
  const HG = window.HG;
  const { store, model, scoring, esc } = HG;

  const view = document.getElementById('view');
  const TABS = ['today', 'garden', 'setup'];

  function currentTab() {
    const t = location.hash.replace('#', '');
    return TABS.includes(t) ? t : 'today';
  }

  // The Today list keeps its order while you're on the screen, so a card you
  // tap changes in place instead of jumping. It re-sorts when you come back.
  let todayOrder = null;
  let justLogged = null; // rhythm id whose done state should animate in

  function render({ resort = false } = {}) {
    if (resort) todayOrder = null;
    const tab = currentTab();
    document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'today') renderToday();
    else if (tab === 'garden') renderGarden();
    else renderPlaceholder('Setup', '🛠️', 'Adding and editing rhythms and dragons comes in a later step.');
    renderDemoBanner();
  }

  // ---------- Demo banner ----------

  function renderDemoBanner() {
    if (!HG.isDemo) {
      if (currentTab() === 'setup')
        view.insertAdjacentHTML('beforeend', `<p class="demo-link"><button class="btn link demo-try" data-demo-switch="on">Try the demo with example data →</button><br><small>Kept separate from your own data.</small></p>`);
      return;
    }
    view.insertAdjacentHTML(
      'afterbegin',
      `<div class="demo-banner">
         <span>🧪 Demo data. Your own data isn't touched.</span>
         <span class="demo-actions">
           <button class="demo-btn" data-demo-reset>Reset</button>
           <button class="demo-btn" data-demo-switch="off">Exit</button>
         </span>
       </div>`
    );
  }

  function pointsChip(pts) {
    return `<a href="#garden" class="points" aria-label="${pts.total} points">
      <span class="points-num">🌱 ${pts.total}</span>
      <span class="points-today">${pts.today ? `+${pts.today} today` : 'points'}</span>
    </a>`;
  }

  // ---------- Garden ----------

  function renderGarden() {
    const G = HG.garden;
    const now = new Date();
    const snap = G.snapshot(now);
    const pts = scoring.totals(now);
    const ms = snap.milestone;
    const treats = store.list('treats');
    const treatFor = (m) => treats.find((t) => t.milestone === m);
    const pct = (a, b) => Math.max(0, Math.min(100, Math.round((a / b) * 100)));

    // Milestones: the last few reached, then the next one.
    const reachedList = [];
    for (let i = Math.max(1, ms.reached - 3); i <= ms.reached; i++) reachedList.push(i * ms.every);
    const treatCell = (m) => {
      const t = treatFor(m);
      if (!t || !t.text) return `<span class="ms-treat empty">No treat set</span>`;
      return `<span class="ms-treat">🎁 ${esc(t.text)}</span>`;
    };
    const msRows =
      reachedList
        .map((m) => {
          const t = treatFor(m);
          const action = t && t.text
            ? t.enjoyedAt ? `<span class="ms-done">✓ enjoyed</span>` : `<button class="btn small" data-enjoy="${esc(t.id)}">Enjoyed it</button>`
            : '';
          return `<li class="ms reached"><span class="ms-pts">🏁 ${m}</span>${treatCell(m)}${action}</li>`;
        })
        .join('') +
      `<li class="ms next"><span class="ms-pts">${ms.next}</span>${treatCell(ms.next)}<span class="ms-togo">${ms.next - snap.total} to go</span></li>`;

    const nf = snap.nextFeature;
    const prevAt = nf ? (G.FEATURES[G.FEATURES.indexOf(nf) - 1]?.at || 0) : 0;

    const plantRows = snap.plants
      .map((p) => {
        const st = p.stage;
        const lo = G.STAGES[st.index].at;
        const bar = st.next ? pct(p.points - lo, st.next.at - lo) : 100;
        const tag = p.archived ? `<span class="tag">archived</span>` : p.quiet ? `<span class="tag quiet">resting</span>` : p.doneToday ? `<span class="tag done">tended today</span>` : '';
        return `<li class="plant-row">
          <span class="dot" style="background:${G.KIND_COLOR[p.kind]}"></span>
          <div class="pr-main">
            <div class="pr-top"><b>${esc(p.rhythm.name)}</b>${tag}</div>
            <div class="pr-sub">${st.name} · ${p.points} pts${st.next ? ` · ${st.toNext} to ${st.next.name}` : ' · fully grown'}</div>
            <div class="bar"><i style="width:${bar}%"></i></div>
          </div>
        </li>`;
      })
      .join('');

    const stoneRows = snap.stones
      .map((d) => `<li class="stone-row"><span>🪨 ${esc(d.name)}</span><span class="muted">+${d.bounty || 0}</span></li>`)
      .join('');

    view.innerHTML = `
      <header class="top top-row">
        <div><h1>Garden</h1><p class="sub">Grows from every point you earn</p></div>
        ${pointsChip(pts)}
      </header>

      <div class="garden-card">${G.renderScene(snap)}</div>

      <div class="card next-feature">
        ${nf
          ? `<div class="nf-top"><span>Next in your garden: <b>${esc(nf.name)}</b></span><span class="muted">${nf.at - snap.total} to go</span></div>
             <div class="bar"><i style="width:${pct(snap.total - prevAt, nf.at - prevAt)}%"></i></div>`
          : `<div>Every garden feature is unlocked. More to come.</div>`}
        ${snap.unlockedList.length ? `<div class="nf-have">Unlocked: ${snap.unlockedList.map((f) => esc(f.name)).join(', ')}</div>` : ''}
      </div>

      <section>
        <h2 class="sec">Milestones &amp; treats</h2>
        <div class="card">
          <div class="nf-top"><span>Every ${ms.every} points is a milestone</span><span class="muted">${ms.into} / ${ms.every}</span></div>
          <div class="bar"><i style="width:${pct(ms.into, ms.every)}%"></i></div>
          <ul class="ms-list">${msRows}</ul>
          <p class="hint">Add your own real-life treats to milestones in Setup.</p>
        </div>
      </section>

      <section>
        <h2 class="sec">Plants</h2>
        ${plantRows ? `<ul class="plant-list card">${plantRows}</ul>` : `<p class="empty">No plants yet.</p>`}
      </section>

      ${stoneRows ? `<section><h2 class="sec">Dragon stones</h2><ul class="stone-list card">${stoneRows}</ul></section>` : ''}
    `;
  }

  // ---------- Today ----------

  const STATUS_LABEL = { on: 'on rhythm', due: 'due', quiet: 'quiet', new: 'not started' };

  function renderToday() {
    const now = new Date();
    const dateText = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    let rows = model.todayRhythms(now);
    if (todayOrder) {
      const pos = (id) => (todayOrder.includes(id) ? todayOrder.indexOf(id) : Infinity);
      rows = rows.slice().sort((a, b) => pos(a.rhythm.id) - pos(b.rhythm.id));
    }
    todayOrder = rows.map((x) => x.rhythm.id);
    const pick = model.pickTodayDragon(now);
    const pts = scoring.totals(now);

    view.innerHTML = `
      <header class="top top-row">
        <div>
          <h1>Today</h1>
          <p class="sub">${esc(dateText)}</p>
        </div>
        ${pointsChip(pts)}
      </header>

      <section>
        <h2 class="sec">Rhythms</h2>
        ${rows.length ? rows.map(rhythmCard).join('') : `<p class="empty">No rhythms yet. Add some in Setup.</p>`}
      </section>

      <section>
        <h2 class="sec">Dragon</h2>
        ${pick.main ? dragonCard(pick.main, pick.reason) : `<p class="empty">No dragons waiting. Lovely.</p>`}
        ${pick.reason === 'old' && pick.usual ? dragonCard(pick.usual, 'usual', true) : ''}
      </section>
    `;
    justLogged = null;
  }

  function rhythmCard({ rhythm: r, state: s }) {
    const when = !s.everLogged ? 'not logged yet · ' : s.daysSince > 0 ? `last time ${HG.agoText(s.daysSince)} · ` : '';
    const done = s.todayCount > 0;
    const action = done
      ? `<div class="done-wrap">
           <div class="done-badge ${justLogged === r.id ? 'just' : ''}" aria-label="Done today">
             <span class="tick" aria-hidden="true">✓</span><span>${s.todayCount > 1 ? `Done ${s.todayCount}×` : 'Done'}</span>
           </div>
           <button class="again-btn" data-log="${esc(r.id)}" aria-label="Log ${esc(r.name)} again">+ again</button>
         </div>`
      : `<button class="log-btn" data-log="${esc(r.id)}" aria-label="Log ${esc(r.name)}">
           <span class="tick" aria-hidden="true">✓</span><span>Did it</span>
         </button>`;
    return `
      <article class="card rhythm st-${s.status} ${done ? 'done' : ''}">
        <div class="r-main">
          <div class="r-name">${esc(r.name)}</div>
          <div class="r-meta">
            <span class="pill">${STATUS_LABEL[s.status]}</span>
          </div>
          <div class="r-when">${when}${esc(model.targetLabel(r))}</div>
          ${s.status === 'quiet' ? `<div class="r-welcome">${s.everLogged ? 'Welcome back' : 'First-time'} bonus waiting: +${scoring.rhythmLogPoints(r).bonus}</div>` : ''}
        </div>
        ${action}
      </article>`;
  }

  const dreadDots = (n) => '●'.repeat(n) + '○'.repeat(5 - n);

  function dragonCard(d, reason, compact = false) {
    const steps = model.stepsFor(d.id);
    const next = steps.find((s) => !s.doneAt);
    const doneCount = steps.filter((s) => s.doneAt).length;
    const label = {
      pinned: '📌 Pinned dragon',
      dread: '🐉 Top dragon',
      old: '🕸️ An old dragon wakes up',
      usual: 'Your usual dragon',
    }[reason];

    let body;
    if (next) {
      body = `
        <div class="d-progress">Step ${doneCount + 1} of ${steps.length}</div>
        <div class="d-step">${esc(next.text)}</div>
        <div class="d-actions">
          <button class="btn primary" data-step-done="${esc(next.id)}">Done</button>
          <button class="btn link" data-slay="${esc(d.id)}" data-early="1">Slain already?</button>
        </div>`;
    } else if (steps.length) {
      body = `
        <div class="d-step">Every step is done.</div>
        <div class="d-actions"><button class="btn primary" data-slay="${esc(d.id)}">Slay it 🗡️</button></div>`;
    } else {
      body = `
        <div class="d-step muted">No steps yet. Add a tiny first one in Setup.</div>
        <div class="d-actions"><button class="btn link" data-slay="${esc(d.id)}" data-early="1">Slain already?</button></div>`;
    }

    return `
      <article class="card dragon ${compact ? 'compact' : ''} ${reason === 'old' ? 'old' : ''}">
        <div class="d-label"><span>${label}</span><span class="dread" title="Dread ${d.dread} of 5">${dreadDots(d.dread)}</span></div>
        <div class="d-name">${esc(d.name)}</div>
        ${body}
      </article>`;
  }

  // ---------- Actions ----------

  view.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const before = scoring.totals().total;

    if (btn.dataset.enjoy) {
      store.update('treats', btn.dataset.enjoy, { enjoyedAt: HG.nowIso() });
      render();
      toast('Enjoy it! 🎁');
      return;
    }

    if (btn.dataset.demoSwitch) {
      HG.setDemoMode(btn.dataset.demoSwitch === 'on');
      // Reload without ?demo so the remembered flag decides the mode.
      if (location.search) location.href = location.pathname + '#today';
      else {
        location.hash = 'today';
        location.reload();
      }
      return;
    }

    if (btn.dataset.demoReset !== undefined) {
      store.clearAll();
      HG.seedDemo();
      render({ resort: true });
      toast('Demo reset to fresh example data');
      return;
    }

    if (btn.dataset.log) {
      const r = store.get('rhythms', btn.dataset.log);
      if (!r) return;
      const p = scoring.rhythmLogPoints(r);
      const firstEver = !model.logsFor(r.id).length;
      const log = store.create('logs', { rhythmId: r.id, at: HG.nowIso(), points: p.total, bonus: p.bonus });
      const cheer = firstEver ? 'first time!' : 'welcome back!';
      floatPoints(btn, p.comeback ? `+${p.total} ${cheer}` : `+${p.total}`, p.comeback);
      justLogged = r.id;
      render();
      toast(
        p.comeback && firstEver ? `First “${r.name}” · +${p.total}`
          : p.comeback ? `Welcome back to “${r.name}” · +${p.total}`
          : `Logged “${r.name}” · +${p.total}`, () => store.remove('logs', log.id), celebration(before));
    }

    if (btn.dataset.stepDone) {
      const s = store.get('steps', btn.dataset.stepDone);
      if (!s) return;
      const pts = scoring.stepPoints();
      store.update('steps', s.id, { doneAt: HG.nowIso(), points: pts });
      floatPoints(btn, `+${pts}`);
      render();
      toast(`Step done · +${pts}`, () => store.update('steps', s.id, { doneAt: null, points: null }), celebration(before));
    }

    if (btn.dataset.slay) {
      const d = store.get('dragons', btn.dataset.slay);
      if (!d) return;
      if (btn.dataset.early && !confirm(`Mark “${d.name}” as slain?`)) return;
      const b = scoring.bounty(d.dread);
      store.update('dragons', d.id, { slainAt: HG.nowIso(), bounty: b });
      floatPoints(btn, `+${b} bounty!`, true);
      render();
      toast(`“${d.name}” slain 🗡️ · +${b}`, () => store.update('dragons', d.id, { slainAt: null, bounty: null }), celebration(before));
    }
  });

  // ---------- "+N" that floats up from where you tapped ----------

  function floatPoints(anchor, text, big = false) {
    const r = anchor.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'float-pts' + (big ? ' big' : '');
    el.textContent = text;
    el.style.top = r.top + 'px';
    document.body.appendChild(el);
    // Keep the text on screen: centre it on the button, but clamp to the edges.
    const half = el.offsetWidth * 0.55 + 16; // room for the 1.1× pop
    const x = Math.min(Math.max(r.left + r.width / 2, half), window.innerWidth - half);
    el.style.left = x + 'px';
    el.addEventListener('animationend', () => el.remove());
  }

  // ---------- Celebrations: new garden features and milestones ----------

  function celebration(before) {
    const c = HG.garden.crossed(before, scoring.totals().total);
    const parts = c.features.map((f) => `🌼 New in your garden: ${f.name}`);
    c.milestones.forEach((m) => {
      const t = store.list('treats').find((x) => x.milestone === m && x.text);
      parts.push(`🏁 Milestone ${m}!${t ? ` Treat: ${t.text}` : ''}`);
    });
    return parts.join(' · ');
  }

  // ---------- Toast with undo ----------

  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function toast(msg, undo, sub = '') {
    clearTimeout(toastTimer);
    toastEl.classList.toggle('celebrate', !!sub);
    toastEl.innerHTML = `<span>${esc(msg)}${sub ? `<small class="toast-sub">${esc(sub)}</small>` : ''}</span>${undo ? '<button class="toast-undo">Undo</button>' : ''}`;
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add('show'));
    const btn = toastEl.querySelector('.toast-undo');
    if (btn)
      btn.onclick = () => {
        undo();
        hideToast();
        render();
      };
    toastTimer = setTimeout(hideToast, sub ? 7000 : 5000);
  }

  function hideToast() {
    toastEl.classList.remove('show');
    setTimeout(() => (toastEl.hidden = true), 200);
  }

  // ---------- Placeholders ----------

  function renderPlaceholder(title, icon, text) {
    view.innerHTML = `
      <header class="top"><h1>${esc(title)}</h1></header>
      <div class="placeholder"><div class="ph-icon">${icon}</div><p>${esc(text)}</p></div>`;
  }

  // ---------- Boot ----------

  HG.seedIfFirstRun();
  window.addEventListener('hashchange', () => {
    render({ resort: true });
    window.scrollTo(0, 0);
  });
  // Re-render when the day changes or the app comes back to the foreground.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) render({ resort: true });
  });
  // Another tab changed the data (storage.js has already dropped its cache).
  window.addEventListener('storage', () => render({ resort: true }));
  render({ resort: true });
})();
