/**
 * Phase 14 part A: the constraint status in the status bar and the constraint view's colours,
 * in the real app with the GPU off.
 */
import { expect, test, type Page } from '@playwright/test';
import { drawReference, watchErrors } from './helpers';

type Hook = { state(): { showConstraints: boolean } };

async function drawingClip(page: Page) {
  const b = await page.locator('#al-stage').boundingBox();
  if (!b) throw new Error('no stage');
  return { x: b.x + 24, y: b.y + 24, width: b.width - 24, height: b.height - 24 };
}

const showing = (page: Page) => page.evaluate(() => (window as unknown as { __archilite: Hook }).__archilite.state().showConstraints);

test('the status bar follows the constraints and switches the constraint view', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?test');
  const held = page.locator('#al-held');
  await expect(page.locator('#al-count')).toHaveText('0 entities');
  await expect(held).toBeHidden();

  await drawReference(page, [{ tool: 'rectangle' }, { type: '0,0' }, { type: '100,50' }]);
  await page.keyboard.press('Escape');
  await expect(held).toHaveText('4 degrees of freedom left');
  await expect(held).toHaveAttribute('data-tone', 'free');

  await drawReference(page, [
    { tool: 'dimLinear' },
    { type: '0,0' },
    { type: '100,0' },
    { type: '50,-12' },
    { enter: true },
    { tool: 'dimLinear' },
    { type: '100,0' },
    { type: '100,50' },
    { type: '112,25' },
    { enter: true },
  ]);
  await expect(held).toHaveText('2 degrees of freedom left');

  await drawReference(page, [{ tool: 'fix' }, { type: '0,0' }]);
  await page.keyboard.press('Escape');
  await expect(held).toHaveText('Fully held');
  await expect(held).toHaveAttribute('data-tone', 'held');

  await drawReference(page, [{ tool: 'dimLinear' }, { type: '0,50' }, { type: '100,50' }, { type: '50,62' }, { enter: true }]);
  await expect(held).toHaveText('Fully held. 1 constraint repeats another');

  await drawReference(page, [{ tool: 'line' }, { type: '140,0' }, { type: '180,30' }, { enter: true }, { tool: 'fix' }, { type: '140,0' }]);
  await page.keyboard.press('Escape');
  await expect(held).toHaveText('2 degrees of freedom left. 1 constraint repeats another');

  expect(await showing(page)).toBe(false);
  await expect(held).toHaveAttribute('aria-pressed', 'false');
  await held.click();
  expect(await showing(page)).toBe(true);
  await expect(held).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('f');
  await page.keyboard.press('-');
  await page.mouse.move(5, 700);
  await expect(page).toHaveScreenshot('constraint-status-view.png', { clip: await drawingClip(page) });
  expect(errors).toEqual([]);
});
