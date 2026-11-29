// Learning logic on top of the store: spaced repetition and which lesson comes
// next. No DOM here.
(function () {
  const CL = window.CL;
  const store = CL.store;

  // ---------- Leitner boxes ----------
  // Box n is reviewed again INTERVALS[n] days after a correct answer.
  // A miss moves the card back one box (not to the start) and brings it back
  // tomorrow. A card that reaches the last box counts as "mastered".
  const INTERVALS = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30 };
  const MAX_BOX = 5;
  const KNOWN_BOX = 3; // where "I already know this" starts a lesson's cards
  const REVIEW_BATCH = 3; // cards offered per round of review

  const cardKey = (lessonId, cardId) => `${lessonId}:${cardId}`;

  // Put a lesson's cards into review. Cards already in review keep their state.
  function enrolCards(lesson, { known = false } = {}) {
    const today = CL.dayKey();
    const box = known ? KNOWN_BOX : 1;
    lesson.cards.forEach((c) => {
      const id = cardKey(lesson.id, c.id);
      if (store.get('cards', id)) return;
      store.create('cards', { id, lessonId: lesson.id, box, due: CL.addDays(today, INTERVALS[box]), reviews: 0, lapses: 0, lastAt: null });
    });
  }

  // Lessons get new cards over time (content updates). Enrol any card of an
  // already-learned lesson that isn't in review yet. Safe to run on every start.
  function syncCards(lessons) {
    lessons.forEach((l) => {
      const st = store.get('lessonState', l.id);
      if (st && st.learnedAt && l.cards.some((c) => !store.get('cards', cardKey(l.id, c.id))))
        enrolCards(l, { known: !!st.knewIt });
    });
  }

  function grade(id, gotIt) {
    const c = store.get('cards', id);
    if (!c) return null;
    const box = gotIt ? Math.min(MAX_BOX, c.box + 1) : Math.max(1, c.box - 1);
    return store.update('cards', id, {
      box,
      due: CL.addDays(CL.dayKey(), gotIt ? INTERVALS[box] : 1),
      reviews: c.reviews + 1,
      lapses: c.lapses + (gotIt ? 0 : 1),
      lastAt: CL.nowIso(),
      mastered: c.mastered || box === MAX_BOX,
    });
  }

  // Cards due today or earlier that still exist in the bank (lessons get
  // rewritten and cards retired), most overdue first, then lowest box first.
  function dueCards(lessons) {
    const today = CL.dayKey();
    const live = new Set(lessons.flatMap((l) => l.cards.map((c) => cardKey(l.id, c.id))));
    return store
      .list('cards')
      .filter((c) => c.due <= today && live.has(c.id))
      .sort((a, b) => a.due.localeCompare(b.due) || a.box - b.box);
  }

  // ---------- Today's record ----------
  // One record per day with activity: which lessons were started and how
  // many cards were reviewed. Nothing is ever counted as "missed".

  function today() {
    const id = CL.dayKey();
    return store.get('days', id) || { id, lessons: [], reviewed: 0 };
  }

  function bumpToday(patch) {
    const t = today();
    return store.upsert('days', t.id, { lessons: t.lessons, reviewed: t.reviewed, ...patch(t) });
  }

  function noteReviewed() {
    bumpToday((t) => ({ reviewed: t.reviewed + 1 }));
  }

  // ---------- Lessons ----------

  const stateOf = (lessonId) => store.get('lessonState', lessonId);
  const isLearned = (lessonId) => !!(stateOf(lessonId) || {}).learnedAt;

  // The lesson currently on the Today screen, if one is open.
  function currentLessonId(lessons) {
    const id = store.settings().currentLessonId;
    return id && lessons.some((l) => l.id === id) && !isLearned(id) ? id : null;
  }

  // ---------- Choosing the next lesson ----------
  //
  // 1. A lesson you asked for (imported) and haven't done comes first.
  // 2. With a focus set: the earliest unlearned lesson in the focus; if it
  //    builds on a lesson you haven't done, that one comes first.
  // 3. Otherwise a weighted pick among lessons whose prerequisites are done:
  //    - bank order: earlier lessons are much more likely (0.7 per place)
  //    - ratings: units/tags you rated high come up more; never below half
  //    - stretch: not twice in a row; boosted if none in the last 5
  //    - gathering: rare
  //    - foundations: strongly boosted; the very first lesson is the bank's first
  // The pick is seeded by the day, the number of lessons learned and the
  // lessons passed over, so it's stable while you look at it and changes
  // after you finish a lesson.

  const lessonMatchesFocus = (l, f) =>
    !!f && (f.kind === 'unit' ? l.unit === f.value : f.value === 'stretch' ? l.stretch : f.value === 'gathering' ? l.gathering : l.tags.includes(f.value));

  function focus() {
    return store.settings().focus || null;
  }

  function setFocus(f) {
    store.updateSettings({ focus: f ? { kind: f.kind, value: f.value, setAt: CL.nowIso() } : null });
  }

  // Ratings → a multiplier per unit and per tag, from 0.5 (all 1s) to 1.6 (all 4s).
  function affinities(lessons) {
    const sums = {};
    const add = (key, r) => ((sums[key] = sums[key] || [0, 0]), (sums[key][0] += r), sums[key][1]++);
    lessons.forEach((l) => {
      const r = (stateOf(l.id) || {}).rating;
      if (!r) return;
      add('unit:' + l.unit, r);
      l.tags.forEach((t) => add('tag:' + t, r));
    });
    const mult = {};
    for (const [k, [s, n]] of Object.entries(sums)) {
      // Pull the average toward neutral (2.5) when there are few ratings.
      const avg = (s + 2.5 * 2) / (n + 2);
      mult[k] = Math.min(1.6, Math.max(0.5, 1 + 0.4 * (avg - 2.5)));
    }
    return mult;
  }

  function weightOf(l, rank, mult, recent) {
    let w = Math.pow(0.7, rank);
    const keys = ['unit:' + l.unit, ...l.tags.map((t) => 'tag:' + t)];
    const ms = keys.map((k) => mult[k]).filter(Boolean);
    if (ms.length) w *= ms.reduce((a, b) => a + b, 0) / ms.length;
    if (l.stretch) {
      if (recent[0] && recent[0].stretch) w *= 0.1;
      else if (!recent.slice(0, 5).some((r) => r.stretch)) w *= 2;
    }
    if (l.gathering) w *= 0.25;
    if (l.unit === 'foundations') w *= 5; // the basis for everything else: early
    return w;
  }

  // Small seeded random number generator (mulberry32), so picks are stable.
  function seeded(str) {
    let h = 1779033703;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
    return () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // First unlearned prerequisite, depth-first, so a focus never skips foundations.
  function firstUnmet(l, byId, seen = new Set()) {
    if (seen.has(l.id)) return null;
    seen.add(l.id);
    for (const r of l.requires) {
      const req = byId[r];
      if (req && !isLearned(req.id)) return firstUnmet(req, byId, seen) || req;
    }
    return null;
  }

  // `exclude`: lesson ids passed over with "Something else". Returns null when
  // nothing suitable is left (the caller then stops offering an alternative).
  function pickNext(lessons, { exclude = [] } = {}) {
    const skipped = new Set(exclude);
    const open = lessons.filter((l) => !isLearned(l.id) && !skipped.has(l.id));
    if (!open.length) return null;

    const asked = open.filter((l) => l.source === 'user');
    if (asked.length) return asked[0];

    const byId = Object.fromEntries(lessons.map((l) => [l.id, l]));
    const f = focus();
    if (f) {
      const inFocus = open.filter((l) => lessonMatchesFocus(l, f));
      if (inFocus.length) {
        for (const l of inFocus) {
          const pre = firstUnmet(l, byId);
          if (!pre) return l;
          if (!skipped.has(pre.id)) return pre;
        }
      }
    }

    const ready = open.filter((l) => l.requires.every((r) => !byId[r] || isLearned(r)));
    // Only fall back to lessons with unmet prerequisites if nothing was passed over.
    const pool = ready.length ? ready : skipped.size ? [] : open;
    if (!pool.length) return null;
    const mult = affinities(lessons);
    const recent = lessons
      .map((l) => ({ l, at: (stateOf(l.id) || {}).learnedAt }))
      .filter((x) => x.at)
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((x) => x.l);
    if (!recent.length && !skipped.size) return pool[0]; // the very first lesson: start at the start
    const weights = pool.map((l, rank) => weightOf(l, rank, mult, recent));
    const rand = seeded(`${CL.dayKey()}|${recent.length}|${[...skipped].join(',')}`);
    let x = rand() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) if ((x -= weights[i]) <= 0) return pool[i];
    return pool[pool.length - 1];
  }

  function openLesson(lesson) {
    store.updateSettings({ currentLessonId: lesson.id });
    store.upsert('lessonState', lesson.id, { openedAt: (stateOf(lesson.id) || {}).openedAt || CL.nowIso() });
    bumpToday((t) => ({ lessons: t.lessons.includes(lesson.id) ? t.lessons : [...t.lessons, lesson.id] }));
  }

  // Finished reading (known=false) or "I already know this" (known=true).
  function finishLesson(lesson, { known = false } = {}) {
    store.upsert('lessonState', lesson.id, { learnedAt: CL.nowIso(), knewIt: known });
    enrolCards(lesson, { known });
    if (store.settings().currentLessonId === lesson.id) store.updateSettings({ currentLessonId: null });
  }

  function rate(lessonId, rating) {
    store.upsert('lessonState', lessonId, { rating, ratedAt: CL.nowIso() });
  }

  // ---------- Notebook ----------

  function addNote(lessonId, text) {
    return store.create('notes', { lessonId, text: text.trim(), triedAt: CL.nowIso() });
  }

  const notesFor = (lessonId) =>
    store.list('notes').filter((n) => n.lessonId === lessonId).sort((a, b) => a.triedAt.localeCompare(b.triedAt));

  // ---------- Light progress ----------

  function progress() {
    return {
      learned: store.list('lessonState').filter((s) => s.learnedAt).length,
      mastered: store.list('cards').filter((c) => c.mastered).length,
    };
  }

  CL.model = {
    INTERVALS, REVIEW_BATCH, cardKey,
    enrolCards, syncCards, grade, dueCards, today, noteReviewed,
    stateOf, isLearned, currentLessonId, pickNext, openLesson, finishLesson, rate,
    focus, setFocus, lessonMatchesFocus, affinities,
    addNote, notesFor, progress,
  };
})();
