# Thought for Food 🍲

A private app for 5–15 minutes of cooking learning on the days I feel like it,
aimed at understanding *why* cooking works. No accounts, no server: progress
and notes live in this browser's localStorage. Only the code and the lesson
bank are public.

(Folder name is `cooking-lessons` on purpose; the display name lives in
`CL.APP_NAME` in `js/util.js` and in `index.html`'s `<title>`.)

## Running it

The app loads its lessons with `fetch`, so it has to be served rather than
opened as a file:

```bash
python3 -m http.server
```

Then open <http://localhost:8000/cooking-lessons/>.

## Files

| File | What it is |
|---|---|
| `lessons/index.json` | Manifest: the units (order and names) and which lesson files to load. |
| `lessons/core.json` | The starting lesson bank. |
| `js/storage.js` | The only code that reads/writes localStorage. Records have `id`, `createdAt`, `updatedAt`; deletes are tombstones. Swap or wrap this for sync. |
| `js/lessons.js` | Loads and validates lessons; parses lessons pasted back from Claude. No DOM. |
| `js/util.js` | Shared helpers, app name, lesson body rendering. |
| `js/model.js` | Spaced repetition (Leitner boxes) and which lesson comes next. No DOM. |
| `js/app.js` | Screens and taps. |
| `CONTENT_GUIDE.md` | How lessons are written. Read before adding lessons. |
| `tools/check-lessons.js` | Validates lesson files with the app's own validator. |
| `tools/lint-lessons.js` | Checks the mechanical rules of the content guide. |

## Lesson format

```json
{
  "id": "salt-volume-knob",
  "order": 1,
  "title": "Salt is a volume knob, not a flavour",
  "unit": "salt",
  "tags": ["salt", "science", "fixing", "vegan"],
  "requires": ["another-lesson-id"],
  "stretch": false,
  "gathering": false,
  "updated": "2026-11-28",
  "body": [
    "A paragraph with **bold** and *italic*.",
    "## A subheading",
    "- a bullet (consecutive bullets form one list)",
    "> a callout, e.g. food safety or a debated point",
    { "deeper": "But how…?", "body": ["A go-deeper section, closed until opened."] }
  ],
  "cards": [
    { "id": "r1", "type": "recall", "q": "Question?", "a": "Answer." },
    { "id": "p1", "type": "predict", "q": "What happens if…?",
      "options": ["A", "B", "C"], "answer": 1, "why": "Because…" }
  ],
  "tryIt": "A small experiment to fold into normal cooking, no extra shopping."
}
```

- `id`: lowercase letters, digits and hyphens, unique across the bank. A card's
  progress is stored under `lessonId:cardId`, so **don't rename ids** once
  published (edit the content instead and bump `updated`).
- `unit`: one of the ids in `lessons/index.json`. Unknown units show under "Other".
- `answer`: the position of the right option, counting from 0. Predict cards have 2–4 options.
- `requires`, `stretch`, `gathering`, `order`, `tryIt`, `updated` are optional.

To add a batch, put it in a new file (e.g. `lessons/batch-2.json`, shaped
`{ "lessons": [ ... ] }`) and add the file name to `files` in `index.json`.
Lessons with problems are skipped and listed at the top of the Library.
