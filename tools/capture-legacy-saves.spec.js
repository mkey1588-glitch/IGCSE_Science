// Captures the save an older build writes when a learner plays it in Chrome, for the save-upgrade regressions in
// tests/component/fixtures/legacy-saves.json. It plays the build like a learner, through visible controls:
//   git archive <commit> | tar -x -C /tmp/b && ln -s "$PWD/node_modules" /tmp/b/node_modules && (cd /tmp/b && npx vite build)
//   CAPTURE_DIST=/tmp/b/dist CAPTURE_MODE=stone CAPTURE_OUT=/tmp/save.json npx playwright test -c tools/capture-legacy.config.mjs
// CAPTURE_MODE:
//   stone   a fresh Extended profile accepts First Day at the Lumen Lab, scans the Old Fig Tree, and answers the
//           generated question "A stone has a mass of 24 g and displaces 10 cm³ of water…" with 2.4 in P1.4 practice
//   bank    the same, answering the question-bank question "Which method finds the volume of an irregular stone?"
//   resave  opens the save in CAPTURE_IN with Continue and lets the build write it again (its 20 s autosave)
//   replay  opens the save in CAPTURE_IN with Continue and answers the same stone question again
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { walkTo } from '../tests/browser/helpers.js';

const MODE = process.env.CAPTURE_MODE;
const STONE = 'A stone has a mass of 24 g and displaces 10 cm³ of water. Calculate its density.';
const BANK = 'Which method finds the volume of an irregular stone?';
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('catalyst.save.v1') || 'null'));
const title = (page) => page.waitForFunction(() => window.CATALYST?.mode === 'title', null, { timeout: 60_000 });

/** Escape closes the top panel; with none open it would open Settings, so only press it while one is open. */
async function closePanels(page) {
  for (let i = 0; i < 6 && await page.locator('.modal-back').count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
}
async function finishDialogue(page) {
  for (let i = 0; i < 60 && await page.locator('.dialogue').count(); i++) { await page.keyboard.press('Space'); await page.waitForTimeout(250); }
  await expect(page.locator('.dialogue')).toHaveCount(0);
}
async function openCodexAtDensity(page) {
  await page.keyboard.press('KeyC');
  await page.getByPlaceholder(/Search topics/).fill('P1.4');
  await page.locator('.cx-sub', { hasText: 'P1.4' }).first().click();
}
async function continueToWorld(page) {
  await page.getByRole('button', { name: /Continue/ }).first().click();
  await expect.poll(() => page.evaluate(() => window.CATALYST.mode), { timeout: 30_000 }).toBe('world');
  await finishDialogue(page);
}
/**
 * Codex → P1.4 Density → Practise this topic, until the practice quiz opens on the wanted question. A fixed
 * (question-bank) question is kept out of later draws once it has been drawn, until the page is loaded again,
 * so for those the page is reloaded and the save continued between draws.
 */
async function practiseUntil(page, question, { fixed = false } = {}) {
  await openCodexAtDensity(page);
  for (let i = 0; i < 3000; i++) {
    await page.getByRole('button', { name: /Practise this topic/ }).click();
    const q = (await page.locator('.quiz .q').innerText()).trim();
    if (q === question) return i + 1;
    await page.keyboard.press('Escape'); // close this quiz unanswered and draw again
    if (fixed) { await closePanels(page); await page.reload(); await title(page); await continueToWorld(page); await openCodexAtDensity(page); }
  }
  throw new Error(`"${question}" was never drawn`);
}
/** Type the answer in the quiz's number box and press its Check button. */
async function typeAnswer(page, value) {
  await page.locator('.quiz input').fill(value);
  await page.locator('.quiz').getByRole('button', { name: 'Check' }).click();
}

test(`capture: ${MODE}`, async ({ page }) => {
  test.setTimeout(600_000);
  const input = process.env.CAPTURE_IN && readFileSync(process.env.CAPTURE_IN, 'utf8');
  if (input) await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('catalyst.save.v1', s); sessionStorage.setItem('seeded', '1'); } }, input);
  await page.goto('/');
  await title(page);
  let draws = 0;
  if (MODE === 'stone' || MODE === 'bank') {
    await page.getByRole('button', { name: /Start new game/ }).click();
    await page.getByRole('button', { name: /Begin adventure/ }).click(); // Extended is the default tier
    await page.getByRole('button', { name: /Step onto the island/ }).click();
    await finishDialogue(page); // the prologue; the quest starts when it ends
    await expect.poll(async () => (await stored(page))?.quests?.q_first_day?.status).toBe('active');
    await walkTo(page, { poi: 'lab_fig' }, /Scan: The Old Fig Tree/);
    await page.keyboard.press('KeyE');
    await expect.poll(async () => (await stored(page))?.quests?.q_first_day?.step, { timeout: 15_000 }).toBe(1);
    await finishDialogue(page); await closePanels(page);
    if (MODE === 'stone') {
      draws = await practiseUntil(page, STONE);
      await typeAnswer(page, '2.4');
    } else {
      draws = await practiseUntil(page, BANK, { fixed: true });
      await page.locator('.quiz .opt', { hasText: 'Displacement of water in a measuring cylinder' }).click();
    }
    await expect(page.locator('.quiz .expl')).toContainText('Correct');
    await closePanels(page);
  } else {
    await continueToWorld(page);
    if (MODE === 'replay') {
      draws = await practiseUntil(page, STONE);
      await typeAnswer(page, '2.4');
      await expect(page.locator('.quiz .expl')).toContainText('Correct');
      await closePanels(page);
    } else {
      await page.waitForTimeout(21_000); // the build's own autosave (every 20 s)
    }
  }
  await page.waitForTimeout(500);
  const save = await stored(page);
  expect(save).not.toBeNull();
  writeFileSync(process.env.CAPTURE_OUT, JSON.stringify(save, null, 2) + '\n');
  console.log(`CAPTURED ${MODE}: v${save.v} after ${draws} practice draws`);
});
