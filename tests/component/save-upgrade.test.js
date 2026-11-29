import { describe, it, expect } from 'vitest';
import { freshGame, seedRandom } from './helpers/harness.js';
// Saves written by the Round 1 modules themselves (097449e): see tools/capture-round1-saves.js
import ROUND1 from './fixtures/round1-saves.json';

const KEY = 'catalyst.save.v1';
const stone = (m, V) => `A stone has a mass of ${m} g and displaces ${V} cm³ of water. Calculate its density.`;
const BOTH = ['P1.4.1', 'P1.4.2']; // the objectives the generated density question tests

/** Start this build from what is in storage (a reload, or a save from an earlier build), with the real HUD. */
async function boot(save) {
  if (save) { localStorage.clear(); localStorage.setItem(KEY, JSON.stringify(save)); }
  const ctx = await freshGame({ keepSave: true });
  const { UI } = await import('../../src/ui/ui.js');
  const ui = new UI(ctx.uiRoot);
  ctx.game.ui = ui;
  return { ctx, ui };
}
async function newPlayer(tier = 'extended') {
  const ctx = await freshGame({ tier });
  const { UI } = await import('../../src/ui/ui.js');
  const ui = new UI(ctx.uiRoot);
  ctx.game.ui = ui;
  return { ctx, ui };
}

/** P1.4 practice quizzes on the real quiz card, answering each wanted stone question right first time. */
async function answerStones(ui, wanted) {
  const { runQuiz } = await import('../../src/ui/quiz.js');
  const left = new Map(wanted.map(([m, V]) => [stone(m, V), m / V]));
  for (let i = 0; i < 3000 && left.size; i++) {
    runQuiz(ui, { title: 'Practice · P1.4 Density', subs: ['P1.4'], n: 1 });
    const card = document.querySelector('.quiz');
    const text = card.querySelector('.q')?.textContent;
    if (left.has(text)) {
      card.querySelector('input').value = String(left.get(text));
      [...card.querySelectorAll('button')].find((b) => b.textContent === 'Check').click();
      expect(card.querySelector('.expl').textContent).toMatch(/Correct/);
      left.delete(text);
    }
    ui.closeAllModals();
  }
  expect([...left.keys()]).toEqual([]);
}
/** Answer a question from the P1.4 question bank (never a generated one) right first time. */
async function answerBank(ui, text, option) {
  const { runQuiz } = await import('../../src/ui/quiz.js');
  for (let i = 0; i < 3000; i++) {
    runQuiz(ui, { title: 'Practice · P1.4 Density', subs: ['P1.4'], n: 1 });
    const card = document.querySelector('.quiz');
    if (card.querySelector('.q')?.textContent === text) {
      [...card.querySelectorAll('button.opt')].find((b) => b.textContent === option).click();
      ui.closeAllModals();
      return;
    }
    ui.closeAllModals();
  }
  throw new Error(`"${text}" was never drawn`);
}
const levels = (ctx) => BOTH.map((id) => ctx.state.mastery[id]);
const derived = (ctx) => BOTH.map((id) => ctx.levelOf(ctx.state.evidence[id]));

describe('a returning learner with a save from the Round 1 build', () => {
  it('the captured saves are what the Round 1 modules write: random keys for generated questions', () => {
    const { practised, mastered } = ROUND1.saves;
    expect(practised.v).toBe(2);
    expect(practised.evidence['P1.4.1'].c).toEqual([expect.stringMatching(/^gen-P1\.4-0\.\d+$/)]);
    expect(mastered.evidence['P1.4.1'].c).toEqual([expect.stringMatching(/^gen-P1\.4-/), expect.stringMatching(/^gen-P1\.4-/)]);
    expect(practised.mastery['P1.4.1']).toBe(2);
    expect(mastered.mastery['P1.4.1']).toBe(3);
  });

  it('loads with every level, quest and XP as saved', async () => {
    for (const save of Object.values(ROUND1.saves)) {
      const { ctx } = await boot(save);
      expect(ctx.state.xp).toBe(save.xp);
      expect(ctx.state.quests).toEqual(save.quests);
      expect(ctx.game.quests.status('q_first_day')).toBe('active');
      expect(ctx.state.mastery).toEqual(save.mastery);
      // the levels this build works out from the saved evidence are the ones Round 1 saved
      for (const [id, e] of Object.entries(save.evidence)) expect(ctx.levelOf(e), id).toBe(save.mastery[id]);
    }
  });

  it('answering the identical generated question again leaves both objectives practised, before and after a reload', async () => {
    const save = ROUND1.saves.practised;
    const { ctx, ui } = await boot(save);
    expect(levels(ctx)).toEqual([2, 2]);
    seedRandom(21);
    await answerStones(ui, [[24, 10]]); // the question the Round 1 build saved under a random key
    expect(ctx.state.evidence['P1.4.1'].c).toEqual([...save.evidence['P1.4.1'].c, expect.stringMatching(/^gen:P1\.4:/)]);
    expect(levels(ctx)).toEqual([2, 2]);
    expect(derived(ctx)).toEqual([2, 2]);
    expect(ctx.state.xp).toBe(save.xp + 10);
    expect(ctx.state.quests).toEqual(save.quests);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([2, 2]);
    expect(derived(again.ctx)).toEqual([2, 2]);
  });

  it('the old key cannot show that one newly answered generated question is different; two different new ones can', async () => {
    const { ctx, ui } = await boot(ROUND1.saves.practised);
    seedRandom(22);
    await answerStones(ui, [[54, 20]]);
    expect(levels(ctx)).toEqual([2, 2]);
    await answerStones(ui, [[81, 30]]);
    expect(levels(ctx)).toEqual([3, 3]);
  });

  it('a question-bank question is never a generated one, so with the old key it gives mastery', async () => {
    const { ctx, ui } = await boot(ROUND1.saves.practised);
    seedRandom(23);
    await answerBank(ui, 'Which method finds the volume of an irregular stone?', 'Displacement of water in a measuring cylinder');
    expect(ctx.state.mastery['P1.4.2']).toBe(3); // the bank question tests P1.4.2 only
    expect(ctx.state.mastery['P1.4.1']).toBe(2);
  });

  it('a learner Round 1 marked Mastered stays Mastered, through the identical question and a reload', async () => {
    const save = ROUND1.saves.mastered;
    const { ctx, ui } = await boot(save);
    expect(ctx.state.settings.tier).toBe('core');
    expect(levels(ctx)).toEqual([3, 3]);
    seedRandom(24);
    await answerStones(ui, [[24, 10]]);
    expect(levels(ctx)).toEqual([3, 3]);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([3, 3]);
    expect(derived(again.ctx)).toEqual([3, 3]);
    expect(again.ctx.state.xp).toBe(save.xp + 10);
    expect(again.ctx.state.quests).toEqual(save.quests);
  });
});

describe('a new profile: a stable generated question is one item, across reloads', () => {
  it('the same question answered before and after a reload stays practised; a different one then gives mastery', async () => {
    const first = await newPlayer();
    seedRandom(25);
    await answerStones(first.ui, [[24, 10]]);
    expect(levels(first.ctx)).toEqual([2, 2]);
    const second = await boot();
    await answerStones(second.ui, [[24, 10]]);
    expect(second.ctx.state.evidence['P1.4.1'].c).toHaveLength(1);
    expect(levels(second.ctx)).toEqual([2, 2]);
    const third = await boot();
    await answerStones(third.ui, [[54, 20]]);
    expect(levels(third.ctx)).toEqual([3, 3]);
  });
});

describe('how many different questions a set of answers proves', () => {
  it.each([
    [['q12', 'q40'], 3],
    [['gen:P1.4:a', 'gen:P1.4:b'], 3],
    [['gen-P1.4-0.31'], 2],
    [['gen-P1.4-0.31', 'gen-P1.4-0.77'], 3], // Round 1 counted these as two questions: kept
    [['gen-P1.4-0.31', 'gen:P1.4:a'], 2], // may be the same question
    [['gen-P1.4-1.2e-7', 'gen:P1.4:a'], 2], // a random key written in exponent form
    [['gen-P1.4-0.31', 'gen:P1.4:a', 'gen:P1.4:b'], 3],
    [['gen-P1.4-0.31', 'q12'], 3], // a bank question is never a generated one
    [['gen-P1.4-0.31', 'lab:density:Calculate the density.'], 3],
  ])('%j → level %i', async (c, level) => {
    const ctx = await freshGame();
    expect(ctx.levelOf({ v: 1, c })).toBe(level);
  });
});
