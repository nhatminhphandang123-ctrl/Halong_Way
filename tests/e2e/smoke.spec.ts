import { expect, test } from '@playwright/test';

test('boots without console errors and supports deterministic stepping', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?test=1&seed=42');
  await page.click('#btn-start');
  await page.click('#btn-roll-dice');

  await page.evaluate(() => window.advanceTime?.(600));
  const raw = await page.evaluate(() => window.render_game_to_text?.() ?? '');
  const state = JSON.parse(raw);

  expect(state.phase).toBe('playing');
  expect(state.turnPhase).toBe('MOVE');
  expect(state.tick).toBeGreaterThanOrEqual(36);
  expect(errors).toEqual([]);
});
