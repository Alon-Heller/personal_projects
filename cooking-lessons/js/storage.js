// The ONLY module that touches localStorage.
//
// Data is a set of collections ("kinds") of records keyed by id. Every record
// has: id, createdAt, updatedAt (ISO strings). Deleting leaves a tombstone
// ({deleted: true}) instead of removing the record, so a future sync layer can
// propagate deletes with "latest updatedAt wins" per record.
//
// Kinds:
//   lessonState  one per lesson the user has opened: { id: lessonId, learnedAt, rating, ratedAt }
//   cards        Leitner state per card: { id: "lessonId:cardId", box, due, reviews, lapses, lastAt }
//   notes        "try it" experiments: { lessonId, text, triedAt }
//   userLessons  lessons imported via "ask a question": the lesson JSON, id = lesson id
//   days         one per day with activity: { id: "YYYY-MM-DD", newLessons: [ids], reviewed: n }
//
// The storage key deliberately doesn't include the app's name, so renaming the
// app never strands anyone's data.
//
// To add server sync later, wrap or replace this module; keep the same API.
(function () {
  const CL = window.CL;
  const KEY = 'cookingLessons.v1';
  const SCHEMA = 1;
  const KINDS = ['lessonState', 'cards', 'notes', 'userLessons', 'days'];

  let db = null;
  const listeners = new Set();

  function emptyDb() {
    const t = CL.nowIso();
    const d = { schema: SCHEMA, settings: { id: 'settings', createdAt: t, updatedAt: t } };
    KINDS.forEach((k) => (d[k] = {}));
    return d;
  }

  function normalize(raw) {
    const base = emptyDb();
    if (!raw || typeof raw !== 'object') return base;
    if (raw.settings && typeof raw.settings === 'object') Object.assign(base.settings, raw.settings);
    KINDS.forEach((k) => {
      if (raw[k] && typeof raw[k] === 'object' && !Array.isArray(raw[k])) base[k] = raw[k];
    });
    return base;
  }

  function load() {
    if (db) return db;
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch (e) {
      console.warn('localStorage unavailable', e);
    }
    if (raw) {
      try {
        db = normalize(JSON.parse(raw));
      } catch (e) {
        // Never silently overwrite data we can't read: park it under another key.
        console.error('Stored data unreadable; keeping a copy', e);
        try { localStorage.setItem(KEY + '.unreadable-' + Date.now(), raw); } catch (_) {}
        db = null;
      }
    }
    if (!db) db = emptyDb();
    return db;
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch (e) {
      console.error('Saving failed', e);
      alert('Could not save. Your browser storage may be full or blocked.');
    }
    listeners.forEach((fn) => fn());
  }

  function assertKind(kind) {
    if (!KINDS.includes(kind)) throw new Error('Unknown kind: ' + kind);
  }

  const copy = (r) => (r ? JSON.parse(JSON.stringify(r)) : null);

  const store = {
    KINDS,

    list(kind) {
      assertKind(kind);
      return Object.values(load()[kind]).filter((r) => !r.deleted).map(copy);
    },

    get(kind, id) {
      assertKind(kind);
      const r = load()[kind][id];
      return r && !r.deleted ? copy(r) : null;
    },

    create(kind, fields = {}) {
      assertKind(kind);
      const t = CL.nowIso();
      const rec = { ...copy(fields), id: fields.id || CL.newId(), createdAt: fields.createdAt || t, updatedAt: t };
      load()[kind][rec.id] = rec;
      persist();
      return copy(rec);
    },

    update(kind, id, patch) {
      assertKind(kind);
      const cur = load()[kind][id];
      if (!cur || cur.deleted) return null;
      const rec = { ...cur, ...copy(patch), id, createdAt: cur.createdAt, updatedAt: CL.nowIso() };
      db[kind][id] = rec;
      persist();
      return copy(rec);
    },

    // Update if it exists, otherwise create with this id.
    upsert(kind, id, patch) {
      return store.get(kind, id) ? store.update(kind, id, patch) : store.create(kind, { ...patch, id });
    },

    remove(kind, id) {
      assertKind(kind);
      const cur = load()[kind][id];
      if (!cur) return;
      db[kind][id] = { id, createdAt: cur.createdAt, updatedAt: CL.nowIso(), deleted: true };
      persist();
    },

    settings() {
      return { ...load().settings };
    },

    updateSettings(patch) {
      const s = load().settings;
      Object.assign(s, patch, { updatedAt: CL.nowIso() });
      persist();
      return { ...s };
    },

    // Full backup as a JSON string (includes tombstones, for future sync).
    exportJSON() {
      return JSON.stringify({ app: 'cooking-lessons', exportedAt: CL.nowIso(), ...load() }, null, 2);
    },

    // Replace everything with a backup. Throws on obviously wrong input.
    importJSON(text) {
      const raw = JSON.parse(text);
      if (!raw || raw.app !== 'cooking-lessons') throw new Error('This file is not a backup from this app.');
      db = normalize(raw);
      persist();
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  // Another tab changed the data: drop the cache and tell the UI.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      db = null;
      listeners.forEach((fn) => fn());
    }
  });

  CL.store = store;
})();
