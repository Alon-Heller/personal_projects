// "Ask a question" (copy-and-paste version): build a prompt for the Claude app,
// and turn the pasted reply into a lesson. No DOM here.
//
// The prompt embeds CONTENT_GUIDE.md as it is on the server, so asked lessons
// follow the same writing rules as the bank without a second copy to maintain.
(function () {
  const CL = window.CL;
  const store = CL.store;

  let guideText = null;
  async function guide() {
    if (guideText !== null) return guideText;
    try {
      const r = await fetch('CONTENT_GUIDE.md', { cache: 'no-cache' });
      guideText = r.ok ? await r.text() : '';
    } catch (_) {
      guideText = '';
    }
    return guideText;
  }

  const EXAMPLE = {
    id: 'asked-why-lentil-soup-tastes-flat',
    title: 'A short, specific title',
    unit: 'one of the unit ids listed above',
    tags: ['soups', 'fixing', 'science', 'vegan'],
    requires: ['ids of existing lessons this builds on'],
    stretch: false,
    gathering: false,
    body: [
      'A short hook paragraph: the kitchen problem.',
      '## 1. The first principle, stated as a claim',
      '**Step 1:** ...',
      '**Step 2:** ...',
      '**Together:** ...',
      '**So:** predictions and uses, including outside this topic.',
      { deeper: 'But how...?', body: ['One level further down, optional for the reader.'] },
      '## 2. The second principle',
      '**Step 1:** ...',
      '**So:** ...',
      '## Using it',
      'A short practical close.',
      '> Food safety: only if relevant, explaining why the rule exists.',
    ],
    cards: [
      { id: 'r1', type: 'recall', q: 'A question testing a mechanism', a: 'The answer' },
      { id: 'r2', type: 'recall', q: '...', a: '...' },
      { id: 'p1', type: 'predict', q: 'What happens if...?', options: ['tempting wrong', 'right', 'tempting wrong'], answer: 1, why: 'Reasoning from the mechanism' },
    ],
    tryIt: 'A small experiment folded into normal cooking, no extra shopping.',
  };

  async function buildPrompt(question, { units, lessons }) {
    const g = await guide();
    const learned = lessons.filter((l) => CL.model.isLearned(l.id));
    return [
      `I use a private cooking-learning app. Please write ONE new lesson for it that answers my question:`,
      ``,
      `"${question.trim()}"`,
      ``,
      `## How lessons are written`,
      g || '(Follow these rules: built around 2–3 mechanisms with explicit causal steps, each ending in "So:" predictions; checked numbers; one honest hedge at most; vegan-first examples; no meat.)',
      ``,
      `## Format`,
      `Reply with ONLY the lesson as JSON in a single code block, shaped like this example (keep the keys; replace the content):`,
      '```json',
      JSON.stringify(EXAMPLE, null, 2),
      '```',
      `- "id": lowercase words joined by hyphens, starting with "asked-".`,
      `- "answer" is the position of the right option counting from 0. Vary it.`,
      `- Unit ids: ${units.map((u) => u.id).join(', ')}.`,
      ``,
      `## Lessons already in the app (refer to them in "requires" where the new lesson builds on one; don't repeat what they explain)`,
      ...lessons.map((l) => `- ${l.id}: ${l.title}${CL.model.isLearned(l.id) ? ' (learned)' : ''}`),
      ``,
      learned.length ? `I've learned ${learned.length} of these so far, so you can assume those ideas.` : `I'm just starting, so don't assume earlier lessons.`,
    ].join('\n');
  }

  // Store a parsed lesson as one of the user's own. Keeps ids unique.
  function saveAsked(lesson, existingIds) {
    const base = lesson.id.startsWith('asked-') ? lesson.id : 'asked-' + lesson.id;
    let id = base;
    let n = 2;
    while (existingIds.has(id)) id = `${base}-${n++}`;
    const clean = { ...lesson, id, order: null };
    delete clean.source;
    store.create('userLessons', { id, lesson: clean });
    return clean;
  }

  function removeAsked(id) {
    store.remove('userLessons', id);
    if (store.settings().currentLessonId === id) store.updateSettings({ currentLessonId: null });
  }

  CL.ask = { buildPrompt, saveAsked, removeAsked };
})();
