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

  // Which lesson comes next. For now: the first unlearned lesson in bank order
  // whose prerequisites are learned; if none qualifies, the first unlearned one.
  // (Steering by focus and ratings plugs in here.)
  function pickNext(lessons) {
    const open = lessons.filter((l) => !isLearned(l.id));
    if (!open.length) return null;
    return open.find((l) => l.requires.every(isLearned)) || open[0];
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
    addNote, notesFor, progress,
  };
})();
