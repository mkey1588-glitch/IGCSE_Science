import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { boot, mode, save } from './helpers.js';

// A returning learner with a Round 1 save (written by 097449e while played in Chrome: tools/capture-legacy-saves.spec.js)
// opens the P1.4 Density practice quiz from the Codex, focuses the number box and presses Escape. Real keys and clicks.
const LEGACY = JSON.parse(readFileSync(new URL('../component/fixtures/legacy-saves.json', import.meta.url), 'utf8'));

test('Escape in the practice quiz number box closes only the quiz, gives focus back to Practise this topic, and changes no XP or mastery', async ({ page }) => {
  test.setTimeout(180_000);
  const { save: round1 } = LEGACY.round1;
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('catalyst.save.v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(round1));
  await boot(page);
  await page.getByRole('button', { name: /Continue/ }).first().click();
  await expect.poll(() => mode(page), { timeout: 30_000 }).toBe('world');
  await page.keyboard.press('KeyC');
  await page.getByPlaceholder(/Search topics/).fill('P1.4');
  await page.locator('.cx-sub', { hasText: 'P1.4' }).first().click();
  const practise = page.getByRole('button', { name: /Practise this topic/ });

  // open practice quizzes until the first question has a number box (an answer-option question is closed with Escape)
  for (let i = 0; i < 100; i++) {
    await practise.click();
    await expect(page.locator('.quiz .q')).toBeVisible();
    if (await page.locator('.quiz input').count()) break;
    await page.keyboard.press('Escape');
    await expect(page.locator('.quiz')).toHaveCount(0);
  }
  const box = page.locator('.quiz input');
  await box.click(); // focus the numeric answer field
  await expect(box).toBeFocused();
  await page.keyboard.type('9'); // an answer typed but not submitted
  await page.keyboard.press('Escape');

  await expect(page.locator('.quiz')).toHaveCount(0); // the quiz closed …
  await expect(page.locator('.modal-back')).toHaveCount(1); // … and only the quiz: the Codex is still open
  await expect(page.locator('.cx-sub.on')).toContainText('P1.4');
  await expect(practise).toBeFocused(); // focus is back on the control that opened it

  // the keyboard carries on from there: Enter opens another practice quiz, Escape leaves it again
  await page.keyboard.press('Enter');
  await expect(page.locator('.quiz .q')).toBeVisible();
  if (await page.locator('.quiz input').count()) await expect(page.locator('.quiz input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.quiz')).toHaveCount(0);
  await expect(practise).toBeFocused();

  // nothing was answered: the save the game writes when the page reloads has the XP, levels and evidence it loaded with
  await page.reload();
  await page.waitForFunction(() => window.CATALYST?.mode === 'title', null, { timeout: 60_000 });
  const after = await save(page);
  expect(after.xp).toBe(round1.xp);
  expect(after.mastery).toEqual(round1.mastery);
  expect(after.evidence).toEqual(round1.evidence);
  expect(after.stats).toEqual(round1.stats);
  expect(errors).toEqual([]);
});
