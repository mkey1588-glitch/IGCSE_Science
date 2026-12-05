import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { boot, mode, save } from './helpers.js';

// Saves written by 732a4e4 (pre-Round 1) and 097449e (Round 1) while a learner played them in Chrome
// (tools/capture-legacy-saves.spec.js). Each is opened with Continue, and the learner answers the identical
// question again through the real number box: neither objective it tests may become Mastered.
const LEGACY = JSON.parse(readFileSync(new URL('../component/fixtures/legacy-saves.json', import.meta.url), 'utf8'));
const STONE = 'A stone has a mass of 24 g and displaces 10 cm³ of water. Calculate its density.';

/** The levels the Codex shows for P1.4.1 and P1.4.2 (its filled dots), with P1.4 Density open. */
const shownLevels = (page) => page.evaluate(() => ['P1.4.1', 'P1.4.2'].map((id) => {
  const row = [...document.querySelectorAll('.obj')].find((r) => r.querySelector('.oid')?.textContent === id);
  return row ? row.querySelectorAll('.mdots i[class^="on"]').length : null;
}));
async function continueToWorld(page) {
  await page.getByRole('button', { name: /Continue/ }).first().click();
  await expect.poll(() => mode(page), { timeout: 30_000 }).toBe('world');
}
async function openDensityInCodex(page) {
  await page.keyboard.press('KeyC');
  await page.getByPlaceholder(/Search topics/).fill('P1.4');
  await page.locator('.cx-sub', { hasText: 'P1.4' }).first().click();
}

for (const [name, what] of [
  ['preRound1', 'a pre-Round 1 save (format 1, written by 732a4e4)'],
  ['preRound1SavedByRound1', 'the same save written again by Round 1 (097449e)'],
  ['round1', 'an ordinary Round 1 save (097449e)'],
]) {
  test(`legacy replay, ${what}: the identical question again stays Practised, before and after a reload`, async ({ page }) => {
    test.setTimeout(300_000);
    const { save: legacy } = LEGACY[name];
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    // the save is in storage before the game starts, as it would be for a returning learner (once: reloads keep what the game saved)
    await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('catalyst.save.v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(legacy));
    await boot(page);
    await continueToWorld(page);
    await openDensityInCodex(page);
    expect(await shownLevels(page)).toEqual([2, 2]);

    // practice quizzes until one opens on the identical question; then 2.4 in the number box, and Enter
    let draws = 0;
    for (; draws < 3000; draws++) {
      await page.getByRole('button', { name: /Practise this topic/ }).click();
      if ((await page.locator('.quiz .q').innerText()).trim() === STONE) break;
      await page.keyboard.press('Escape');
    }
    const box = page.locator('.quiz input');
    await expect(box).toBeFocused();
    await page.keyboard.type('2.4');
    await page.keyboard.press('Enter');
    await expect(page.locator('.quiz .expl')).toContainText('Correct');
    await page.keyboard.press('Escape');
    await expect.poll(() => shownLevels(page)).toEqual([2, 2]);
    const after = await save(page);
    expect([after.mastery['P1.4.1'], after.mastery['P1.4.2']]).toEqual([2, 2]);
    expect(after.xp).toBe(legacy.xp + 10); // the right answer earns its usual 10 XP
    expect(after.quests.q_first_day).toMatchObject({ status: 'active', step: 1 });

    // reload: the save the game wrote is loaded again
    await page.reload();
    await page.waitForFunction(() => window.CATALYST?.mode === 'title', null, { timeout: 60_000 });
    await continueToWorld(page);
    await openDensityInCodex(page);
    expect(await shownLevels(page)).toEqual([2, 2]);
    const reloaded = await save(page);
    expect([reloaded.mastery['P1.4.1'], reloaded.mastery['P1.4.2']]).toEqual([2, 2]);
    expect(reloaded.xp).toBe(legacy.xp + 10);
    expect(reloaded.quests.q_first_day).toMatchObject({ status: 'active', step: 1 });
    expect(errors).toEqual([]);
    console.log(`${name}: identical question drawn after ${draws + 1} practice quizzes`);
  });
}

/** Practice from the open Codex page until the wanted stone question is drawn, then answer it by keyboard: number, Enter, Escape. */
async function answerStoneByKeyboard(page, text, answer) {
  let draws = 0;
  for (; draws < 3000; draws++) {
    await page.getByRole('button', { name: /Practise this topic/ }).click();
    if ((await page.locator('.quiz .q').innerText()).trim() === text) break;
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('.quiz input')).toBeFocused();
  await page.keyboard.type(answer);
  await page.keyboard.press('Enter');
  await expect(page.locator('.quiz .expl')).toContainText('Correct');
  await page.keyboard.press('Escape');
  await expect(page.locator('.quiz')).toHaveCount(0);
  return draws + 1;
}

test('legacy replay, a pre-Round 1 save answered again in Round 1: the identical question stays Practised, a distinct one then gives Mastered, kept after a reload', async ({ page }) => {
  test.setTimeout(300_000);
  const { save: legacy } = LEGACY.preRound1RepeatedInRound1;
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('catalyst.save.v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(legacy));
  await boot(page);
  await continueToWorld(page);
  await openDensityInCodex(page);
  expect(await shownLevels(page)).toEqual([2, 2]);
  expect((await save(page)).xp).toBe(95);

  await answerStoneByKeyboard(page, STONE, '2.4');
  await expect.poll(() => shownLevels(page)).toEqual([2, 2]);
  const first = await save(page);
  expect(first.xp).toBe(105);
  expect(first.evidence['P1.4.1'].c).toEqual(['v1-answer', legacy.evidence['P1.4.1'].c[1], expect.stringMatching(/^gen:P1\.4:/)]);

  await answerStoneByKeyboard(page, 'A stone has a mass of 270 g and displaces 20 cm³ of water. Calculate its density.', '13.5');
  await expect.poll(() => shownLevels(page)).toEqual([3, 3]);
  const second = await save(page);
  expect(second.xp).toBe(115);
  expect([second.mastery['P1.4.1'], second.mastery['P1.4.2']]).toEqual([3, 3]);
  expect(second.evidence['P1.4.1'].c).toHaveLength(3);
  expect(second.evidence['P1.4.1'].c).not.toContain('v1-answer');
  expect(second.quests.q_first_day).toMatchObject({ status: 'active', step: 1 });

  await page.reload();
  await page.waitForFunction(() => window.CATALYST?.mode === 'title', null, { timeout: 60_000 });
  await continueToWorld(page);
  await openDensityInCodex(page);
  expect(await shownLevels(page)).toEqual([3, 3]);
  const reloaded = await save(page);
  expect(reloaded.xp).toBe(115);
  expect(reloaded.evidence['P1.4.1'].c).toEqual(second.evidence['P1.4.1'].c);
  expect(reloaded.quests.q_first_day).toMatchObject({ status: 'active', step: 1 });
  expect(errors).toEqual([]);
});

test('legacy replay, a Round 1 save whose answer slots hold three random keys: two different answers are both kept, Mastered and 85 → 95 → 105 XP, kept after a reload', async ({ page }) => {
  test.setTimeout(400_000);
  const legacy = structuredClone(LEGACY.round1.save);
  const OLD = ['gen-P1.4-0.11', 'gen-P1.4-0.22', 'gen-P1.4-0.33'];
  for (const o of ['P1.4.1', 'P1.4.2']) { legacy.evidence[o].c = [...OLD]; legacy.mastery[o] = 3; }
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('catalyst.save.v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(legacy));
  await boot(page);
  await continueToWorld(page);
  await openDensityInCodex(page);
  expect(await shownLevels(page)).toEqual([3, 3]);
  expect((await save(page)).xp).toBe(85);
  const stable = (c) => c.filter((k) => /^gen:P1\.4:/.test(k));

  await answerStoneByKeyboard(page, 'A stone has a mass of 540 g and displaces 10 cm³ of water. Calculate its density.', '54');
  await expect.poll(() => shownLevels(page)).toEqual([3, 3]);
  const first = await save(page);
  expect(first.xp).toBe(95);
  for (const o of ['P1.4.1', 'P1.4.2']) { expect(first.evidence[o].c).toHaveLength(3); expect(stable(first.evidence[o].c)).toHaveLength(1); }

  await answerStoneByKeyboard(page, 'A stone has a mass of 135 g and displaces 10 cm³ of water. Calculate its density.', '13.5');
  await expect.poll(() => shownLevels(page)).toEqual([3, 3]);
  const second = await save(page);
  expect(second.xp).toBe(105);
  for (const o of ['P1.4.1', 'P1.4.2']) {
    const c = second.evidence[o].c;
    expect(c).toHaveLength(3);
    expect(new Set(stable(c)).size).toBe(2); // both current answers, distinct
    expect(second.mastery[o]).toBe(3);
  }
  expect(second.quests.q_first_day).toMatchObject({ status: 'active', step: 1 });

  await page.reload();
  await page.waitForFunction(() => window.CATALYST?.mode === 'title', null, { timeout: 60_000 });
  await continueToWorld(page);
  await openDensityInCodex(page);
  expect(await shownLevels(page)).toEqual([3, 3]);
  const reloaded = await save(page);
  expect(reloaded.xp).toBe(105);
  expect(reloaded.evidence['P1.4.1'].c).toEqual(second.evidence['P1.4.1'].c);
  expect(reloaded.evidence['P1.4.2'].c).toEqual(second.evidence['P1.4.2'].c);
  expect(reloaded.quests.q_first_day).toMatchObject({ status: 'active', step: 1 });

  // one of the two items again: still one saved key for it, and the usual 10 XP
  await answerStoneByKeyboard(page, 'A stone has a mass of 540 g and displaces 10 cm³ of water. Calculate its density.', '54');
  const repeated = await save(page);
  expect(repeated.xp).toBe(115);
  expect(repeated.evidence['P1.4.1'].c).toEqual(second.evidence['P1.4.1'].c);
  expect(repeated.evidence['P1.4.2'].c).toEqual(second.evidence['P1.4.2'].c);
  expect([repeated.mastery['P1.4.1'], repeated.mastery['P1.4.2']]).toEqual([3, 3]);
  expect(errors).toEqual([]);
});
