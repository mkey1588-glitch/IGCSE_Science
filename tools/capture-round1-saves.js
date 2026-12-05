// Captures tests/component/fixtures/round1-saves.json: saves written by the real Round 1 modules (097449e), for the
// Round 1.1 save-upgrade regressions. It is a component test for the baseline, so it does not run in this tree:
//   git archive 097449e | tar -x -C /tmp/r1 && ln -s "$PWD/node_modules" /tmp/r1/node_modules
//   cp tools/capture-round1-saves.js /tmp/r1/tests/component/capture-saves.test.js
//   (cd /tmp/r1 && CAPTURE_OUT="$OLDPWD/tests/component/fixtures/round1-saves.json" npx vitest run tests/component/capture-saves.test.js)
import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { freshGame, seedRandom } from './helpers/harness.js';

const stone = (m, V) => `A stone has a mass of ${m} g and displaces ${V} cm³ of water. Calculate its density.`;

/** A new player who accepts the first quest and scans the Old Fig Tree, then gets the real HUD for quizzes. */
async function player(tier, name, seed) {
  seedRandom(seed);
  const ctx = await freshGame({ tier, name });
  await ctx.game.quests.kickoff();
  ctx.game.onScanned(ctx.world.POIS.find((p) => p.id === 'lab_fig'));
  await ctx.advance(1);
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

const saved = () => JSON.parse(localStorage.getItem('catalyst.save.v1'));

it('captures Round 1 saves', async () => {
  const out = {
    _about: 'Saves written by the Round 1 baseline modules (097449e), captured by playing through the component harness: accept the first quest, scan the Old Fig Tree, then answer generated P1.4 density questions right first time on the real quiz card.',
    saves: {},
  };

  // practised: one generated question, 24 g / 10 cm³ (2.4 g/cm³), answered right first time
  {
    const { ctx, ui } = await player('extended', 'Returning Practised', 101);
    await answerStones(ui, [[24, 10]]);
    expect(ctx.state.mastery['P1.4.1']).toBe(2);
    expect(ctx.state.mastery['P1.4.2']).toBe(2);
    out.saves.practised = saved();
  }

  // mastered: two different generated questions, 24 g / 10 cm³ and 54 g / 20 cm³
  {
    const { ctx, ui } = await player('core', 'Returning Mastered', 202);
    await answerStones(ui, [[24, 10], [54, 20]]);
    expect(ctx.state.mastery['P1.4.1']).toBe(3);
    expect(ctx.state.mastery['P1.4.2']).toBe(3);
    out.saves.mastered = saved();
  }

  writeFileSync(process.env.CAPTURE_OUT, JSON.stringify(out, null, 2) + '\n');
});
