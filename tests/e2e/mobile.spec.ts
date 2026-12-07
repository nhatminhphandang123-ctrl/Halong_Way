import { expect, test } from '@playwright/test';

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

test('mobile chrome portrait layout, touch movement, and action flow', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?test=1&seed=42');

  // Setup modal start button should be reachable via scroll on mobile
  const startBtn = page.locator('#btn-start');
  await startBtn.scrollIntoViewIfNeeded();
  await expect(startBtn).toBeVisible();
  await startBtn.tap();

  // Check zero horizontal overflow on 390px mobile viewport
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(hasHorizontalOverflow).toBe(false);

  // Roll dice via tap
  const rollBtn = page.locator('#btn-roll-dice');
  await rollBtn.tap();
  await page.evaluate(() => window.advanceTime?.(400));

  let state = JSON.parse(await page.evaluate(() => window.render_game_to_text?.() ?? '{}'));
  expect(state.phase).toBe('playing');
  expect(state.turnPhase).toBe('MOVE');
  expect(state.reachableNodes.length).toBeGreaterThan(0);

  // Move using quick destination chip
  const firstChip = page.locator('.dest-chip').first();
  await expect(firstChip).toBeVisible();
  await firstChip.tap();
  await page.evaluate(() => window.advanceTime?.(400));

  state = JSON.parse(await page.evaluate(() => window.render_game_to_text?.() ?? '{}'));
  expect(state.turnPhase).toBe('ACTION');

  // Verify canvas tap on reachable node also works (roll again in a fresh pass-and-play or skip to next turn)
  const skipBtn = page.locator('#btn-skip-action');
  if (await skipBtn.isVisible()) {
    await skipBtn.tap();
  }

  expect(errors).toEqual([]);
});

test('compact mobile 360x667 setup modal is scrollable and playable', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 667 });
  await page.goto('/?test=1&seed=7');

  const startBtn = page.locator('#btn-start');
  await startBtn.scrollIntoViewIfNeeded();
  await expect(startBtn).toBeInViewport();
  await startBtn.tap();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflow).toBe(false);
});
