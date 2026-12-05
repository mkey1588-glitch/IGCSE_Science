import { describe, it, expect } from 'vitest';
import { freshGame, seedRandom, setSelect, clickButton } from './helpers/harness.js';
// Saves written by the Round 1 modules themselves (097449e): see tools/capture-round1-saves.js
import ROUND1 from './fixtures/round1-saves.json';
// Saves written by 732a4e4 (pre-Round 1) and 097449e (Round 1) while played in Chrome: see tools/capture-legacy-saves.spec.js
import LEGACY from './fixtures/legacy-saves.json';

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

const BANK = ['Which method finds the volume of an irregular stone?', 'Displacement of water in a measuring cylinder'];

describe('saves from before Round 1 (format 1) and Round 1 copies of them, captured by playing 732a4e4 and 097449e', () => {
  it('the captured saves are what those builds write', () => {
    const { preRound1, preRound1Bank, preRound1SavedByRound1, preRound1RepeatedInRound1, round1 } = LEGACY;
    expect(preRound1.save.v).toBe(1);
    expect(preRound1.save.evidence).toBeUndefined(); // format 1 kept only a level per objective, not which question
    expect([preRound1.save.mastery['P1.4.1'], preRound1.save.mastery['P1.4.2']]).toEqual([3, 3]);
    expect(preRound1Bank.save.v).toBe(1);
    expect(preRound1Bank.save.mastery['P1.4.2']).toBe(3);
    expect(preRound1SavedByRound1.save.v).toBe(2);
    expect(preRound1SavedByRound1.save.evidence['P1.4.1']).toEqual({ v: 1, c: ['v1-answer'] });
    expect(preRound1RepeatedInRound1.save.evidence['P1.4.1'].c).toEqual(['v1-answer', expect.stringMatching(/^gen-P1\.4-0\./)]);
    expect(preRound1RepeatedInRound1.save.mastery['P1.4.1']).toBe(3); // Round 1 counted these as two questions
    expect(round1.save.evidence['P1.4.1'].c).toEqual([expect.stringMatching(/^gen-P1\.4-0\./)]);
  });

  describe.each([
    ['preRound1', 'the pre-Round 1 save (format 1)'],
    ['preRound1SavedByRound1', 'the same save written again by Round 1 (format 2, v1-answer)'],
    ['round1', 'an ordinary Round 1 save (format 2, random key)'],
  ])('%s, %s', (name) => {
    it('repeating the identical stone question leaves both objectives practised, before and after a reload; the quest is kept and the answer earns its XP', async () => {
      const { save } = LEGACY[name];
      const { ctx, ui } = await boot(save);
      expect(levels(ctx)).toEqual([2, 2]);
      seedRandom(31);
      await answerStones(ui, [[24, 10]]);
      expect(levels(ctx)).toEqual([2, 2]);
      expect(derived(ctx)).toEqual([2, 2]);
      expect(ctx.state.xp).toBe(save.xp + 10); // a right answer still earns its 10 XP
      expect(ctx.state.quests).toEqual(save.quests);
      const again = await boot();
      expect(levels(again.ctx)).toEqual([2, 2]);
      expect(derived(again.ctx)).toEqual([2, 2]);
      expect(again.ctx.state.quests.q_first_day).toMatchObject({ status: 'active', step: 1 });
      expect(again.ctx.game.quests.status('q_first_day')).toBe('active');
      expect(again.ctx.state.xp).toBe(save.xp + 10);
    });
  });

  it('a pre-Round 1 question-bank answer: replaying the same fixed question keeps P1.4.2 practised, before and after a reload', async () => {
    const { save } = LEGACY.preRound1Bank;
    const { ctx, ui } = await boot(save);
    expect(ctx.state.mastery['P1.4.2']).toBe(2);
    seedRandom(32);
    await answerBank(ui, ...BANK);
    expect(ctx.state.mastery['P1.4.2']).toBe(2);
    expect(ctx.state.xp).toBe(save.xp + 10);
    const again = await boot();
    expect(again.ctx.state.mastery['P1.4.2']).toBe(2);
    expect(again.ctx.state.quests).toEqual(save.quests);
  });

  it('after a pre-Round 1 answer, two different identifiable questions give Mastered', async () => {
    const { ctx, ui } = await boot(LEGACY.preRound1.save);
    seedRandom(33);
    // (a drawn bank question sits out the next few draws, so it goes first)
    await answerBank(ui, ...BANK); // tests P1.4.2 only
    expect(levels(ctx)).toEqual([2, 2]); // it may be the question answered before the upgrade
    await answerStones(ui, [[54, 20]]);
    expect(levels(ctx)).toEqual([2, 3]); // P1.4.2 now has two different identifiable questions
    await answerStones(ui, [[81, 30]]);
    expect(levels(ctx)).toEqual([3, 3]);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([3, 3]);
  });

  it('genuine practical work backs a pre-Round 1 answer: Mastered', async () => {
    const { ctx } = await boot(LEGACY.preRound1.save);
    await ctx.game.lab.open('density');
    const el = ctx.game.lab.ui.el;
    const measure = async (object, how, density) => {
      setSelect(el, 'Choose an object', object);
      clickButton(el, 'Weigh'); clickButton(el, how);
      await ctx.advance(2);
      const inp = el.querySelector('input[placeholder="density = m ÷ V"]');
      inp.value = String(density);
      [...inp.parentElement.querySelectorAll('button')].find((b) => b.textContent === 'Check').click();
    };
    await measure('wood', 'Measure sides', 0.6);
    await measure('stone', 'Displacement', 2.6);
    setSelect(el, 'Liquid', 'oil');
    for (const [name, outcome] of [['Wooden block', 'float'], ['Aluminium block', 'sink'], ['Beach stone', 'sink'], ['Cork', 'float']]) {
      const row = () => [...el.querySelectorAll('.row')].find((r) => r.firstChild?.textContent?.endsWith(name));
      [...row().querySelectorAll('button')].find((b) => b.textContent === outcome).click(); // predict
      [...row().querySelectorAll('button')].find((b) => b.textContent.includes('test')).click(); // then test it
      await ctx.advance(2.5);
    }
    expect(ctx.state.evidence['P1.4.2']).toMatchObject({ p: 1, c: ['v1-answer'] });
    expect(ctx.state.mastery['P1.4.2']).toBe(3); // an answer backed by practical work
    expect(ctx.state.mastery['P1.4.1']).toBe(2); // not part of this practical
  });

  it('a Round 1 save where Round 1 counted the carried-over answer and one repeat as two questions loads as Practised, with quests, XP, links and achievements as saved', async () => {
    const { save } = LEGACY.preRound1RepeatedInRound1;
    const { ctx } = await boot(save);
    expect(levels(ctx)).toEqual([2, 2]); // cached Mastered, but the evidence shows only one question for certain
    expect(ctx.state.evidence).toEqual(save.evidence); // the evidence itself is kept
    expect(ctx.state.xp).toBe(save.xp);
    expect(ctx.state.quests).toEqual(save.quests);
    expect(ctx.state.links).toEqual(save.links);
    expect(ctx.state.achievements).toEqual(save.achievements);
    expect(ctx.state.settings).toEqual(save.settings);
    for (const [id, level] of Object.entries(save.mastery)) if (!['P1.4.1', 'P1.4.2'].includes(id)) expect(ctx.state.mastery[id], id).toBe(level);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([2, 2]);
  });
});

describe('a migrated save whose answer slots are full of inherited evidence still earns mastery from distinct new answers', () => {
  const { save: CAPTURE } = LEGACY.preRound1RepeatedInRound1;
  const OLD_KEY = CAPTURE.evidence['P1.4.1'].c[1]; // the Round 1 random key
  const keyOf = async (m, V) => { const q = await import('../../src/data/questions.js'); return q.generatedId('P1.4', stone(m, V)); };
  const keys = (ctx) => BOTH.map((o) => ctx.state.evidence[o].c);

  it('the unmodified capture: the identical 24 g / 10 cm³ question stays Practised, a distinct one gives Mastered; 95 → 105 → 115 XP, kept through a cold reload', async () => {
    const K24 = await keyOf(24, 10), K270 = await keyOf(270, 20);
    const { ctx, ui } = await boot(CAPTURE);
    expect(ctx.state.xp).toBe(95);
    expect(levels(ctx)).toEqual([2, 2]);
    seedRandom(41);
    await answerStones(ui, [[24, 10]]);
    expect(ctx.state.xp).toBe(105);
    expect(keys(ctx)).toEqual([['v1-answer', OLD_KEY, K24], ['v1-answer', OLD_KEY, K24]]); // the old capacity, full
    expect(levels(ctx)).toEqual([2, 2]);
    await answerStones(ui, [[270, 20]]);
    expect(ctx.state.xp).toBe(115);
    // the vaguest inherited key makes room; both identifiable current answers are kept, and the list stays bounded
    expect(keys(ctx)).toEqual([[OLD_KEY, K24, K270], [OLD_KEY, K24, K270]]);
    expect(levels(ctx)).toEqual([3, 3]);
    expect(derived(ctx)).toEqual([3, 3]);
    expect(ctx.state.quests).toEqual(CAPTURE.quests);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([3, 3]);
    expect(derived(again.ctx)).toEqual([3, 3]);
    expect(keys(again.ctx)).toEqual([[OLD_KEY, K24, K270], [OLD_KEY, K24, K270]]);
    expect(again.ctx.state.xp).toBe(115);
    expect(again.ctx.state.quests).toEqual(CAPTURE.quests);
    expect(again.ctx.game.quests.status('q_first_day')).toBe('active');
    expect(again.ctx.state.achievements).toEqual(CAPTURE.achievements);
    expect(again.ctx.state.settings).toEqual(CAPTURE.settings);
  });

  it('the unmodified capture: the identical question answered again never promotes, nor grows the list', async () => {
    const { ctx, ui } = await boot(CAPTURE);
    seedRandom(42);
    await answerStones(ui, [[24, 10]]);
    const after = keys(ctx);
    await answerStones(ui, [[24, 10]]);
    expect(keys(ctx)).toEqual(after);
    expect(levels(ctx)).toEqual([2, 2]);
    expect(ctx.state.xp).toBe(115); // each right answer still earns its XP
    const again = await boot();
    expect(levels(again.ctx)).toEqual([2, 2]);
  });

  it('a format 2 save already written in the saturated state recovers: the identical question stays Practised, a distinct one gives Mastered', async () => {
    const K24 = await keyOf(24, 10);
    const saturated = structuredClone(CAPTURE);
    saturated.xp = 115;
    for (const o of BOTH) { saturated.evidence[o].c = ['v1-answer', OLD_KEY, K24]; saturated.mastery[o] = 2; } // a distinct answer the earlier build dropped
    const { ctx, ui } = await boot(saturated);
    expect(levels(ctx)).toEqual([2, 2]);
    seedRandom(43);
    await answerStones(ui, [[24, 10]]); // negative: the same stable item again
    expect(keys(ctx)).toEqual([saturated.evidence['P1.4.1'].c, saturated.evidence['P1.4.2'].c]);
    expect(levels(ctx)).toEqual([2, 2]);
    await answerStones(ui, [[54, 20]]); // a further, distinct answer
    expect(levels(ctx)).toEqual([3, 3]);
    expect(ctx.state.xp).toBe(135);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([3, 3]);
    expect(again.ctx.state.evidence['P1.4.1'].c).toHaveLength(3);
    expect(again.ctx.state.quests).toEqual(saturated.quests);
  });

  it('the old Mastered capture still becomes Mastered only from two genuinely different current answers', async () => {
    const { ctx, ui } = await boot(CAPTURE);
    seedRandom(45);
    await answerStones(ui, [[24, 10]]); // may be the question answered before
    expect(levels(ctx)).toEqual([2, 2]);
    await answerStones(ui, [[540, 10]]);
    expect(levels(ctx)).toEqual([3, 3]);
  });
});

describe('a Round 1 save whose answer slots are full of random generated keys keeps the learner\'s new, identifiable answers', () => {
  const OLD = ['gen-P1.4-0.11', 'gen-P1.4-0.22', 'gen-P1.4-0.33']; // three random keys, as Round 1 could store them
  const keyOf = async (m, V) => { const q = await import('../../src/data/questions.js'); return q.generatedId('P1.4', stone(m, V)); };
  const keys = (ctx) => BOTH.map((o) => ctx.state.evidence[o].c);
  const filled = () => {
    const save = structuredClone(LEGACY.round1.save);
    for (const o of BOTH) { save.evidence[o].c = [...OLD]; save.mastery[o] = 3; }
    return save;
  };

  it('two different current answers are both kept for both objectives; Mastered and 85 → 95 → 105 XP, kept through a cold reload', async () => {
    const K540 = await keyOf(540, 10), K135 = await keyOf(135, 10);
    const save = filled();
    const { ctx, ui } = await boot(save);
    expect(ctx.state.xp).toBe(85);
    expect(levels(ctx)).toEqual([3, 3]);
    seedRandom(51);
    await answerStones(ui, [[540, 10]]);
    expect(ctx.state.xp).toBe(95);
    expect(levels(ctx)).toEqual([3, 3]);
    for (const c of keys(ctx)) { expect(c).toHaveLength(3); expect(c).toContain(K540); }
    await answerStones(ui, [[135, 10]]);
    expect(ctx.state.xp).toBe(105);
    expect(levels(ctx)).toEqual([3, 3]);
    expect(derived(ctx)).toEqual([3, 3]);
    for (const c of keys(ctx)) {
      expect(c).toHaveLength(3); // the existing capacity
      expect(c).toEqual(expect.arrayContaining([K540, K135]));
      expect(c.filter((k) => k.startsWith('gen-P1.4-'))).toHaveLength(1);
    }
    expect(K540).not.toBe(K135);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([3, 3]);
    expect(derived(again.ctx)).toEqual([3, 3]);
    expect(keys(again.ctx)).toEqual(keys(ctx));
    expect(again.ctx.state.xp).toBe(105);
    expect(again.ctx.state.quests).toEqual(save.quests);
    expect(again.ctx.state.settings).toEqual(save.settings);
    expect(again.ctx.state.links).toEqual(save.links);
    expect(again.ctx.state.achievements).toEqual(save.achievements);
  });

  it('the same item answered again is one saved key and earns the usual XP', async () => {
    const K540 = await keyOf(540, 10);
    const { ctx, ui } = await boot(filled());
    seedRandom(52);
    await answerStones(ui, [[540, 10]]);
    const after = keys(ctx);
    await answerStones(ui, [[540, 10]]);
    expect(keys(ctx)).toEqual(after);
    for (const c of keys(ctx)) expect(c.filter((k) => k === K540)).toHaveLength(1);
    expect(levels(ctx)).toEqual([3, 3]);
    expect(ctx.state.xp).toBe(105);
    const again = await boot();
    expect(keys(again.ctx)).toEqual(after);
    expect(levels(again.ctx)).toEqual([3, 3]);
  });

  it('a full list with identifiable bank and lab keys and practical work keeps them, and its mastery, through a new answer and a reload', async () => {
    const { QUESTIONS } = await import('../../src/data/questions.js');
    const bankKey = QUESTIONS.find((q) => q.q === BANK[0]).id;
    const labKey = 'lab:density:How do you find the volume of an irregular stone?';
    const K24 = await keyOf(24, 10);
    const save = structuredClone(LEGACY.round1.save);
    save.evidence['P1.4.2'] = { v: 1, p: 1, c: [bankKey, labKey, 'gen-P1.4-0.11'] }; save.mastery['P1.4.2'] = 3;
    save.evidence['P1.4.1'] = { v: 1, p: 1, c: ['gen-P1.4-0.11', 'gen-P1.4-0.22', 'gen-P1.4-0.33'] }; save.mastery['P1.4.1'] = 3;
    const { ctx, ui } = await boot(save);
    expect(levels(ctx)).toEqual([3, 3]);
    seedRandom(53);
    await answerStones(ui, [[24, 10]]);
    expect(ctx.state.evidence['P1.4.2'].c).toEqual([bankKey, labKey, K24]); // the random key makes room; identifiable keys stay
    expect(ctx.state.evidence['P1.4.1'].c).toHaveLength(3);
    expect(ctx.state.evidence['P1.4.1'].c).toContain(K24);
    expect(levels(ctx)).toEqual([3, 3]);
    const again = await boot();
    expect(levels(again.ctx)).toEqual([3, 3]);
    expect(derived(again.ctx)).toEqual([3, 3]);
    expect(again.ctx.state.evidence['P1.4.2']).toMatchObject({ p: 1, c: [bankKey, labKey, K24] });
  });

  it('Round 1 controls are unchanged: one random key, then a distinct current answer gives Mastered at 85 → 95 → 105 XP; a duplicate stays Practised', async () => {
    const { save } = LEGACY.round1;
    const { ctx, ui } = await boot(save);
    expect(ctx.state.xp).toBe(85);
    expect(levels(ctx)).toEqual([2, 2]);
    seedRandom(54);
    await answerStones(ui, [[540, 10]]);
    expect(ctx.state.xp).toBe(95);
    expect(levels(ctx)).toEqual([2, 2]);
    await answerStones(ui, [[540, 10]]); // the same stable item
    expect(levels(ctx)).toEqual([2, 2]);
    await answerStones(ui, [[135, 10]]);
    expect(levels(ctx)).toEqual([3, 3]);
    expect(ctx.state.xp).toBe(115);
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
    // a right answer carried over from a format 1 save may have been any question
    [['v1-answer'], 2],
    [['v1-answer', 'gen:P1.4:a'], 2],
    [['v1-answer', 'q12'], 2],
    [['v1-answer', 'lab:density:Calculate the density.'], 2],
    [['v1-answer', 'gen-P1.4-0.31'], 2],
    [['v1-answer', 'gen-P1.4-0.31', 'gen:P1.4:a'], 2],
    [['v1-answer', 'q12', 'q40'], 3],
    [['v1-answer', 'gen:P1.4:a', 'gen:P1.4:b'], 3],
  ])('%j → level %i', async (c, level) => {
    const ctx = await freshGame();
    expect(ctx.levelOf({ v: 1, c })).toBe(level);
  });

  it('a carried-over answer backed by practical work is Mastered', async () => {
    const ctx = await freshGame();
    expect(ctx.levelOf({ v: 1, p: 1, c: ['v1-answer'] })).toBe(3);
  });
});
