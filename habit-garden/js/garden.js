// The garden: an SVG scene that grows only from points. No DOM access here;
// renderScene() returns an SVG string.
//
// - Each rhythm has its own plant, which grows in stages from that rhythm's points.
// - Total points unlock shared features (path, bench, pond...).
// - Each slain dragon becomes a stone; high-dread dragons become monuments.
// - A quiet rhythm's plant keeps its size but goes still and muted. It never shrinks.
(function () {
  const HG = window.HG;
  const { store, model, scoring } = HG;

  // ---------- Rules ----------

  const STAGES = [
    { at: 0, name: 'Seed' },
    { at: 10, name: 'Sprout' },
    { at: 40, name: 'Seedling' },
    { at: 100, name: 'Budding' },
    { at: 200, name: 'Blooming' },
    { at: 400, name: 'Flourishing' },
  ];

  const FEATURES = [
    { at: 50, id: 'path', name: 'Stepping-stone path' },
    { at: 150, id: 'bench', name: 'Garden bench' },
    { at: 300, id: 'pond', name: 'Lily pond' },
    { at: 500, id: 'tree', name: 'Old oak tree' },
    { at: 750, id: 'birds', name: 'Songbirds' },
    { at: 1000, id: 'arch', name: 'Rose arch' },
    { at: 1500, id: 'fountain', name: 'Fountain' },
  ];

  const MILESTONE_EVERY = 250;

  function stageFor(points) {
    let i = 0;
    STAGES.forEach((s, k) => { if (points >= s.at) i = k; });
    const next = STAGES[i + 1] || null;
    return { index: i, name: STAGES[i].name, next, toNext: next ? next.at - points : 0 };
  }

  const KINDS = ['daisy', 'tulip', 'sunflower', 'lavender', 'rose', 'tree'];
  const KIND_COLOR = { daisy: '#f4f1e8', tulip: '#e0574f', sunflower: '#f2b630', lavender: '#9a7fd1', rose: '#e77fa5', tree: '#5f9e4b' };

  // Every rhythm gets a plant kind once, saved on the record (rhythm.plant), so
  // it never changes on its own. New rhythms get the least-used kind for variety.
  function ensurePlantKinds() {
    const all = store.list('rhythms', { includeArchived: true }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const used = Object.fromEntries(KINDS.map((k) => [k, 0]));
    all.forEach((r) => { if (KINDS.includes(r.plant)) used[r.plant]++; });
    all.forEach((r) => {
      if (KINDS.includes(r.plant)) return;
      const kind = KINDS.reduce((best, k) => (used[k] < used[best] ? k : best), KINDS[0]);
      used[kind]++;
      store.update('rhythms', r.id, { plant: kind });
    });
  }

  const plantKind = (r) => (KINDS.includes(r.plant) ? r.plant : KINDS[0]);

  // Everything the Garden screen needs, in one object.
  function snapshot(now = new Date()) {
    ensurePlantKinds();
    const all = store.list('rhythms', { includeArchived: true });
    const byRhythm = {};
    store.list('logs').forEach((l) => (byRhythm[l.rhythmId] = (byRhythm[l.rhythmId] || 0) + (l.points || 0)));
    const today = HG.dayKey(now);

    const plants = all
      .slice()
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((r) => {
        const points = byRhythm[r.id] || 0;
        const st = r.archived ? null : model.rhythmState(r, now);
        return {
          rhythm: r,
          kind: plantKind(r),
          points,
          stage: stageFor(points),
          quiet: !!st && st.status === 'quiet',
          doneToday: !!st && st.todayCount > 0,
          archived: !!r.archived,
        };
      });

    const stones = store
      .list('dragons', { includeArchived: true })
      .filter((d) => d.slainAt)
      .sort((a, b) => a.slainAt.localeCompare(b.slainAt));

    const total = scoring.totals(now).total;
    const unlocked = FEATURES.filter((f) => total >= f.at);
    const nextFeature = FEATURES.find((f) => total < f.at) || null;
    const reached = Math.floor(total / MILESTONE_EVERY);
    return {
      total,
      plants,
      stones,
      unlocked: new Set(unlocked.map((f) => f.id)),
      unlockedList: unlocked,
      nextFeature,
      milestone: { every: MILESTONE_EVERY, reached, next: (reached + 1) * MILESTONE_EVERY, into: total - reached * MILESTONE_EVERY },
      today,
    };
  }

  // What crossing from `before` to `after` points unlocked, for celebrations.
  function crossed(before, after) {
    const features = FEATURES.filter((f) => before < f.at && after >= f.at);
    const milestones = [];
    for (let m = (Math.floor(before / MILESTONE_EVERY) + 1) * MILESTONE_EVERY; m <= after; m += MILESTONE_EVERY) milestones.push(m);
    return { features, milestones };
  }

  // ---------- Drawing ----------

  const W = 360;
  const BACK = 150;      // sky + horizon zone
  const ROW_H = 104;     // one bed row (plant + label)
  const FRONT = 118;     // path, bench, pond, stones
  const COLS = 4;

  const f1 = (n) => Math.round(n * 10) / 10;

  function leaf(x, y, len, angle, fill = '#6fae52') {
    return `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(len)}" ry="${f1(len * 0.42)}" fill="${fill}" transform="rotate(${angle} ${f1(x)} ${f1(y)})"/>`;
  }

  function head(kind, x, y, r) {
    const c = KIND_COLOR[kind];
    let s = '';
    if (kind === 'daisy' || kind === 'sunflower') {
      const n = kind === 'daisy' ? 9 : 13;
      for (let i = 0; i < n; i++) {
        const a = (360 / n) * i;
        s += `<ellipse cx="${f1(x)}" cy="${f1(y - r * 0.95)}" rx="${f1(r * 0.32)}" ry="${f1(r * 0.62)}" fill="${c}" stroke="${kind === 'daisy' ? '#ddd6c4' : 'none'}" stroke-width="0.6" transform="rotate(${f1(a)} ${f1(x)} ${f1(y)})"/>`;
      }
      s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * 0.48)}" fill="${kind === 'daisy' ? '#f2c03a' : '#7a4a22'}"/>`;
    } else if (kind === 'tulip') {
      s += `<path d="M${f1(x - r)} ${f1(y - r * 0.9)} Q${f1(x - r)} ${f1(y + r * 0.9)} ${f1(x)} ${f1(y + r * 0.9)} Q${f1(x + r)} ${f1(y + r * 0.9)} ${f1(x + r)} ${f1(y - r * 0.9)} L${f1(x + r * 0.45)} ${f1(y - r * 0.3)} L${f1(x)} ${f1(y - r * 1.05)} L${f1(x - r * 0.45)} ${f1(y - r * 0.3)} Z" fill="${c}"/>`;
    } else if (kind === 'lavender') {
      for (let i = 0; i < 6; i++)
        s += `<ellipse cx="${f1(x + (i % 2 ? 1.5 : -1.5))}" cy="${f1(y + r - i * r * 0.42)}" rx="${f1(r * 0.38)}" ry="${f1(r * 0.3)}" fill="${c}"/>`;
    } else if (kind === 'rose') {
      s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${c}"/>`;
      s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * 0.62)}" fill="none" stroke="#c65a84" stroke-width="1.2"/>`;
      s += `<circle cx="${f1(x + r * 0.1)}" cy="${f1(y - r * 0.05)}" r="${f1(r * 0.28)}" fill="none" stroke="#c65a84" stroke-width="1.2"/>`;
    }
    return s;
  }

  // A plant drawn with its base at (0,0), growing upwards.
  function plantShape(kind, stage) {
    const mound = `<ellipse cx="0" cy="1" rx="13" ry="4" fill="#a9825a"/>`;
    if (stage === 0) return mound + `<ellipse cx="0" cy="-2" rx="3" ry="2.2" fill="#7a5a3a"/>`;

    if (kind === 'tree' && stage >= 3) {
      const h = [0, 0, 0, 40, 56, 72][stage];
      const r = [0, 0, 0, 15, 20, 26][stage];
      let s = mound + `<rect x="-3" y="${-h}" width="6" height="${h}" rx="2" fill="#8a6440"/>`;
      s += `<circle cx="0" cy="${-h}" r="${r}" fill="#5f9e4b"/><circle cx="${-r * 0.6}" cy="${-h + r * 0.35}" r="${r * 0.7}" fill="#6fae52"/><circle cx="${r * 0.6}" cy="${-h + r * 0.3}" r="${r * 0.72}" fill="#5a9446"/>`;
      if (stage >= 4) [[-0.4, -0.2], [0.35, -0.45], [0.5, 0.3], [-0.6, 0.45], [0.05, 0.25]].slice(0, stage === 5 ? 5 : 3).forEach(([dx, dy]) => {
        s += `<circle cx="${f1(dx * r)}" cy="${f1(-h + dy * r)}" r="2.6" fill="#d9493f"/>`;
      });
      return s;
    }

    const tall = kind === 'sunflower' ? 1.2 : kind === 'lavender' ? 0.9 : 1;
    const H = [0, 14, 28, 44, 56, 66][stage] * tall;
    let s = mound;
    s += `<path d="M0 0 Q${stage > 2 ? 3 : 1} ${f1(-H / 2)} 0 ${f1(-H)}" stroke="#4f8a3c" stroke-width="${stage >= 4 ? 3 : 2.4}" fill="none" stroke-linecap="round"/>`;

    if (stage === 1) return s + leaf(-4, -H + 1, 5, -30) + leaf(4, -H + 1, 5, 30);

    const leaves = Math.min(stage * 2, 6);
    for (let i = 0; i < leaves; i++) {
      const y = -H * (0.18 + (0.62 * i) / leaves);
      const side = i % 2 ? 1 : -1;
      s += leaf(side * (4 + stage), y, 4 + stage * 1.6, side * 30);
    }

    const c = KIND_COLOR[kind];
    if (kind === 'tree') {
      // stage 2 sapling: a little leafy top
      return s + `<circle cx="0" cy="${f1(-H)}" r="7" fill="#6fae52"/>`;
    }
    if (stage === 2) return s + leaf(-3, -H, 4, -35) + leaf(3, -H, 4, 35);
    if (stage === 3) return s + `<ellipse cx="0" cy="${f1(-H - 3)}" rx="3.6" ry="5" fill="${kind === 'daisy' ? '#e8e1cc' : c}"/>`;

    const r = (stage === 5 ? 10.5 : 9) * (kind === 'sunflower' ? 1.25 : 1);
    s += head(kind, 0, -H - r * 0.4, r);
    if (stage === 5) {
      // two side branches with smaller flowers
      [[-1, 0.55], [1, 0.62]].forEach(([side, at]) => {
        const by = -H * at, tx = side * 15, ty = by - 14;
        s += `<path d="M0 ${f1(by)} Q${f1(side * 8)} ${f1(by - 2)} ${f1(tx)} ${f1(ty)}" stroke="#4f8a3c" stroke-width="2" fill="none"/>`;
        s += head(kind, tx, ty - r * 0.3, r * 0.6);
      });
    }
    return s;
  }

  function butterfly(x, y, delay) {
    return `<g class="butterfly" style="animation-delay:${delay}s" transform="translate(${f1(x)} ${f1(y)})">
      <g class="wings"><ellipse cx="-3.2" cy="0" rx="3.4" ry="4.4" fill="#f2a25c"/><ellipse cx="3.2" cy="0" rx="3.4" ry="4.4" fill="#f2a25c"/></g>
      <rect x="-0.7" y="-3" width="1.4" height="6" rx="0.7" fill="#4a3a2a"/></g>`;
  }

  function stoneShape(dread) {
    if (dread <= 2)
      return `<ellipse cx="0" cy="-5" rx="10" ry="6.5" fill="#a3a7ab"/><ellipse cx="-3" cy="-7" rx="4" ry="2" fill="#c3c7cb"/>`;
    if (dread === 3)
      return `<rect x="-7" y="-24" width="14" height="24" rx="6" fill="#a3a7ab"/><rect x="-4" y="-21" width="3" height="14" rx="1.5" fill="#c3c7cb"/>`;
    // 4–5: a small monument on a plinth, crowned with a star
    const h = dread === 5 ? 34 : 28;
    return `<rect x="-11" y="-6" width="22" height="6" rx="1.5" fill="#8f9499"/>
      <path d="M-7 -6 L-5 ${-h} L5 ${-h} L7 -6 Z" fill="#a9adb1"/>
      <path d="M0 ${-h - 9} l2.4 5 5.4 .6 -4 3.7 1.1 5.3 -4.9 -2.7 -4.9 2.7 1.1 -5.3 -4 -3.7 5.4 -.6 Z" fill="${dread === 5 ? '#e5b94a' : '#c3c7cb'}"/>`;
  }

  function features(u, H, frontTop) {
    let back = '', front = '';
    if (u.has('tree')) {
      back += `<g transform="translate(38 ${BACK - 6})"><rect x="-6" y="-70" width="12" height="70" rx="4" fill="#7d5a3a"/>
        <circle cx="0" cy="-78" r="32" fill="#4f8a3c"/><circle cx="-22" cy="-62" r="20" fill="#5a9446"/><circle cx="22" cy="-64" r="22" fill="#5a9446"/><circle cx="4" cy="-98" r="18" fill="#5f9e4b"/></g>`;
    }
    if (u.has('arch')) {
      back += `<g transform="translate(180 ${BACK - 4})"><path d="M-28 0 V-46 A28 28 0 0 1 28 -46 V0" fill="none" stroke="#8a6440" stroke-width="5"/>
        ${[-28, -24, -14, 0, 14, 24, 28].map((x, i) => `<circle cx="${x}" cy="${[-30, -56, -70, -75, -70, -56, -30][i]}" r="4" fill="#e77fa5"/>`).join('')}
        ${[-28, 28].map((x) => `<circle cx="${x}" cy="-14" r="4" fill="#6fae52"/>`).join('')}</g>`;
    }
    if (u.has('fountain')) {
      back += `<g transform="translate(316 ${BACK - 2})"><ellipse cx="0" cy="-4" rx="26" ry="7" fill="#9aa3a8"/><ellipse cx="0" cy="-6" rx="21" ry="4.5" fill="#8fc3dd"/>
        <rect x="-3" y="-30" width="6" height="24" fill="#9aa3a8"/><ellipse cx="0" cy="-30" rx="11" ry="3.5" fill="#9aa3a8"/>
        <path class="water" d="M0 -32 Q-10 -46 -16 -10 M0 -32 Q10 -46 16 -10" stroke="#8fc3dd" stroke-width="2" fill="none"/></g>`;
    }
    if (u.has('birds')) {
      back += `<g class="birds" fill="none" stroke="#4a5560" stroke-width="1.8" stroke-linecap="round">
        <path d="M120 38 q6 -6 12 0 q6 -6 12 0"/><path d="M158 26 q4 -4 8 0 q4 -4 8 0"/><path d="M96 54 q4 -4 8 0 q4 -4 8 0"/></g>`;
    }
    const py = frontTop + 98;
    if (u.has('path')) {
      for (let x = 14, i = 0; x < W; x += 34, i++)
        front += `<ellipse cx="${x}" cy="${py + (i % 2 ? 4 : -2)}" rx="13" ry="5.5" fill="#ddd2bb"/>`;
    }
    if (u.has('bench')) {
      front += `<g transform="translate(40 ${frontTop + 66})"><rect x="-26" y="-14" width="52" height="5" rx="2" fill="#a0703f"/><rect x="-26" y="-4" width="52" height="5" rx="2" fill="#a0703f"/>
        <rect x="-22" y="1" width="4" height="12" fill="#7d5a3a"/><rect x="18" y="1" width="4" height="12" fill="#7d5a3a"/></g>`;
    }
    if (u.has('pond')) {
      front += `<g transform="translate(312 ${frontTop + 70})"><ellipse cx="0" cy="0" rx="38" ry="15" fill="#7fb6d1"/><ellipse cx="0" cy="-2" rx="32" ry="11" fill="#95c7de"/>
        <ellipse cx="-12" cy="0" rx="7" ry="3.5" fill="#5f9e4b"/><circle cx="-12" cy="-1.5" r="2.2" fill="#f4b6c8"/><ellipse cx="13" cy="-3" rx="5" ry="2.6" fill="#5f9e4b"/></g>`;
    }
    return { back, front };
  }

  function renderScene(snap) {
    const n = snap.plants.length;
    const rows = Math.max(1, Math.ceil(n / COLS));
    const bedsTop = BACK;
    const frontTop = bedsTop + rows * ROW_H;
    const H = frontTop + FRONT;
    const { back, front } = features(snap.unlocked, H, frontTop);

    let beds = '';
    for (let r = 0; r < rows; r++) {
      const y = bedsTop + r * ROW_H + 74;
      beds += `<rect x="10" y="${y - 6}" width="${W - 20}" height="14" rx="7" fill="#b48e63" opacity="0.55"/>`;
    }

    let plants = '';
    let labels = ''; // drawn last, so tall plants never hide a name
    snap.plants.forEach((p, i) => {
      const row = Math.floor(i / COLS);
      const inRow = Math.min(COLS, n - row * COLS);
      const col = i % COLS;
      const x = (W / inRow) * (col + 0.5);
      const y = bedsTop + row * ROW_H + 74;
      const cls = p.quiet ? 'still' : p.archived ? 'resting' : 'sway';
      const name = p.rhythm.name.length > 13 ? p.rhythm.name.slice(0, 12) + '…' : p.rhythm.name;
      plants += `<g transform="translate(${f1(x)} ${y})">
        <title>${HG.esc(p.rhythm.name)}: ${p.stage.name}, ${p.points} points${p.quiet ? ' (quiet)' : ''}</title>
        ${p.quiet ? `<ellipse cx="14" cy="4" rx="3.5" ry="1.6" fill="#b98d4e" transform="rotate(25 14 4)"/><ellipse cx="-15" cy="5" rx="3" ry="1.4" fill="#c79d5c" transform="rotate(-15 -15 5)"/>` : ''}
        <g class="${cls}" ${p.quiet ? 'filter="url(#still)"' : ''} style="animation-delay:${f1((i * 0.37) % 2)}s">${plantShape(p.kind, p.stage.index)}</g>
        ${p.doneToday ? butterfly(12, -42 - p.stage.index * 6, (i * 0.5) % 2) : ''}
      </g>`;
      labels += `<text x="${f1(x)}" y="${y + 22}" text-anchor="middle" class="plant-label ${p.quiet ? 'quiet' : ''}">${HG.esc(name)}</text>`;
    });

    // Slain dragons become stones along the front, between the bench and the pond.
    let stones = '';
    const left = snap.unlocked.has('bench') ? 86 : 20;
    const right = snap.unlocked.has('pond') ? 262 : W - 20;
    const k = snap.stones.length;
    snap.stones.forEach((d, i) => {
      const x = k === 1 ? (left + right) / 2 : left + ((right - left) * i) / (k - 1);
      const y = frontTop + 76 + (i % 2 ? 6 : 0);
      stones += `<g transform="translate(${f1(x)} ${y})"><title>${HG.esc(d.name)} (slain)</title>${stoneShape(d.dread)}</g>`;
    });

    const empty = n === 0
      ? `<text x="${W / 2}" y="${bedsTop + 50}" text-anchor="middle" class="plant-label">Add a rhythm in Setup to plant something</text>`
      : '';

    return `<svg class="garden-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your garden">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6f2"/><stop offset="1" stop-color="#eef5e6"/></linearGradient>
        <filter id="still"><feColorMatrix type="saturate" values="0.25"/></filter>
      </defs>
      <rect width="${W}" height="${H}" fill="#a9cf8a"/>
      <rect width="${W}" height="${BACK - 20}" fill="url(#sky)"/>
      <circle cx="${W - 44}" cy="40" r="18" fill="#f7d774"/>
      <g fill="#fff" opacity="0.9"><ellipse cx="70" cy="36" rx="22" ry="8"/><ellipse cx="86" cy="31" rx="14" ry="8"/><ellipse cx="232" cy="58" rx="18" ry="6"/></g>
      <path d="M0 ${BACK - 28} Q90 ${BACK - 58} 180 ${BACK - 30} T360 ${BACK - 34} V${BACK} H0 Z" fill="#9cc47c"/>
      <path d="M0 ${BACK - 14} Q120 ${BACK - 34} 240 ${BACK - 16} T360 ${BACK - 18} V${BACK + 4} H0 Z" fill="#a9cf8a"/>
      ${back}
      ${beds}
      ${front}
      ${stones}
      ${plants}
      ${labels}
      ${empty}
    </svg>`;
  }

  HG.garden = { STAGES, FEATURES, MILESTONE_EVERY, KINDS, KIND_COLOR, ensurePlantKinds, stageFor, snapshot, crossed, renderScene };
})();
