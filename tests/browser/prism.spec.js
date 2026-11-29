import { test, expect } from '@playwright/test';
import { boot, mode, save } from './helpers.js';

// Light Bench → Prism in Chrome, with real clicks and keys. The tab is completed through its own controls, and
// only the apparatus work (white light compared with red light only) counts as practical evidence.
test('Prism: the colour choice and the answers give no practical evidence, comparing the light does, and the tab completes', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: /Start new game/ }).click();
  await page.getByRole('button', { name: /Begin adventure/ }).click();
  await page.getByRole('button', { name: /Step onto the island/ }).click();
  for (let i = 0; i < 12 && await page.locator('.dialogue').count(); i++) { await page.locator('.dialogue .text').click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(150); }
  await expect.poll(() => mode(page)).toBe('world');
  // Teacher mode opens the lab catalogue straight away
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Teacher free-play mode' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Lab', exact: true }).click();
  await page.getByRole('button', { name: /^Light Bench/ }).click();
  await expect.poll(() => mode(page)).toBe('lab');
  await page.locator('button.tab', { hasText: 'Prism' }).click();

  const steps = page.locator('.lp-step');
  const done = () => steps.evaluateAll((els) => els.map((e) => e.classList.contains('done')));
  const evidence = async (id) => (await save(page)).evidence[id] || {};
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText('Compare white light with red light only');
  expect(await done()).toEqual([false, false, false]); // opening the tab does none of the work

  // the most refracted colour, chosen with the keyboard on the native select, and the frequency answer: answers only
  const colour = page.getByRole('combobox', { name: 'Most refracted colour' });
  await colour.focus();
  await page.keyboard.press('v');
  await expect(colour).toHaveValue('violet');
  await expect.poll(done).toEqual([false, true, false]);
  await page.locator('.aq', { hasText: 'highest frequency' }).getByRole('button', { name: 'Violet', exact: true }).click();
  await expect.poll(async () => (await save(page)).mastery['P3.2.4.2']).toBe(2);
  expect((await evidence('P3.2.4.2')).p).toBeUndefined();
  expect((await evidence('P3.2.4.1')).p).toBeUndefined();

  // the hands-on step: white light (on from the start) compared with red light only
  const light = page.getByRole('group', { name: 'Light', exact: true });
  await light.getByRole('button', { name: 'Red light only' }).click();
  await expect.poll(done).toEqual([true, true, false]);
  expect((await evidence('P3.2.4.1')).p).toBe(1);
  await light.getByRole('button', { name: 'White light' }).click();

  // the other two questions finish the tab
  await page.locator('.aq', { hasText: 'splits into colours' }).getByRole('button', { name: /each colour \(frequency\)/ }).click();
  await page.locator('.aq', { hasText: 'With red light only' }).getByRole('button', { name: /bends the light but produces no spectrum/ }).click();
  await expect.poll(done).toEqual([true, true, true]);
  const s = await save(page);
  expect(s.exps.optics.goals.prism).toBe(true);
  expect(s.evidence['P3.2.4.2'].p).toBeUndefined();
  expect(s.mastery['P3.2.4.2']).toBe(2); // answers only: practised
  expect(s.mastery['P3.2.4.1']).toBe(3); // the comparison and an answer
});
