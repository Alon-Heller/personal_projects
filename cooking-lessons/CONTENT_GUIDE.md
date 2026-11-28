# Content guide

How lessons are written. Applies to the starting bank, helper-written batches,
the "ask a question" prompt and the weekend refill. The lesson JSON format is
in `README.md`. **The model lesson is `salt-volume-knob` in `lessons/core.json`**:
when in doubt, match it.

## Who it's for
- A home cook who cooks mostly vegan (stews, soups, salads, omelettes, sometimes
  fish), rarely bakes, almost never cooks meat, improvises amounts, and likes new
  techniques and cuisines.
- They want to understand **why** cooking works, so they can build and fix dishes
  without recipes. The science is the main draw, not a garnish.

## What a lesson is
1. **Built around its mechanisms.** A short hook (the kitchen problem), then
   2–3 insights, then a brief practical close. Kitchen advice comes *out of* the
   mechanisms; don't repeat it in a separate tips section.
2. **Measure transferable insight, not facts or words.** Test every paragraph:
   *after reading it, could I predict something the lesson never mentioned?*
   If not, cut it.
3. **Reading time up to about 5 minutes** for the main text (roughly 600–900
   words). "Go deeper" sections don't count.

## How each insight is written
4. **One mechanism per insight.** Two mechanisms means two insights, or an
   explicit link between them.
5. **Spell out the causal chain:** `**Step 1:** … **Step 2:** … **Together:** …`.
   "This happens because of that, therefore this." Never set facts side by side
   and leave the reader to work out how they connect.
6. **End with `**So:**`**: predictions and uses, including ones *outside* the
   lesson's topic (salt diffusion → marinades, stews the next day).
7. **Use real numbers and laws, checked.** Scaling laws and orders of magnitude
   are what land ("twice as far takes four times as long", "2–3 mm in an hour").
   Check every number with a calculation or a reliable source before it goes in,
   and say which part is reliable (the law) and which is rough (the exact minutes).
8. **The next "but how?" goes in a go-deeper section**, closed by default:
   `{ "deeper": "But how do we taste bitterness at all?", "body": [ … ] }`.
   Answer the question the reader will obviously ask next, one level down, then
   stop. Cards never test go-deeper content (it's optional).

## What to leave out
9. **Be honest about uncertainty once, not repeatedly.** A real open question
   ("the exact molecular step hasn't been identified") is interesting: say it
   once, plainly. Several reflexive caveats read as stalling.
10. **No citations. Technical names only if they get reused** in later lessons;
    otherwise describe the thing plainly.
11. **No padding effects.** If something is real but too small to matter in a
    kitchen, leave it out rather than mention it and say it's small.

## Cards
12. 2–3 recall + 1–2 predict per lesson. **Test mechanisms and predictions, not
    names.** Predict cards should make the reader reason from a mechanism to a
    situation they haven't seen. Wrong options should be tempting.
13. Card ids are permanent (progress is stored by them). Rewording a card
    keeps its id; a card asking something different gets a new id.

## Content rules (from the brief)
- Vegan-first examples. Eggs and fish fine. No meat lessons.
- Baking and desserts are rare and flagged `gathering`.
- `stretch` lessons (new cuisines, techniques) regularly, not every day.
- Food-safety callouts where relevant (eggs, fish, cooked rice and legumes,
  garlic in oil, cooling stews), explaining *why* the rule exists.
- "Try it": a small experiment folded into cooking they'd do anyway, no extra
  shopping, comparing two versions where possible.
- British spelling (flavour, caramelise); ingredient names eggplant, zucchini,
  cornstarch. No em dashes.

## Process
- **Pilot before a batch:** write one or two sample lessons and get feedback
  before writing the rest.
- **Helpers get worked examples and a review:** brief them with this guide and
  the model lesson, and review every lesson against this guide before it goes
  into the bank. Validate with `node tools/check-lessons.js <file>` (format),
  then `node tools/lint-lessons.js <file>` (the mechanical parts of this
  guide). Passing both is necessary, not sufficient: the insight test still
  needs a person.
