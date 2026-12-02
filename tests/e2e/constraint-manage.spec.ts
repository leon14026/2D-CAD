/**
 * Phase 14 part B: constraints named by what they hold, the list of every constraint on the
 * sheet, one-click fixes, hover highlight and the marks that follow the selection. Real app,
 * GPU off.
 */
import { expect, test, type Page } from '@playwright/test';
import { clickWorld, drawReference, toPage, watchErrors } from './helpers';

type Hook = {
  state(): { markAt: { id: number; x: number; y: number }[]; hover: number | null; undo: number; showConstraints: boolean; marks: number; notes: number; constraints: number; selection: number[] };
};
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __archilite: Hook }).__archilite.state());

/** A 100 × 50 rectangle held by width and height dimensions and a fixed corner, plus a repeated top dimension. */
async function heldPlateWithARepeat(page: Page): Promise<void> {
  await page.goto('./?test');
  await expect(page.locator('#al-count')).toHaveText('0 entities');
  await drawReference(page, [
    { tool: 'rectangle' },
    { type: '0,0' },
    { type: '100,50' },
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
    { tool: 'fix' },
    { type: '0,0' },
    { tool: 'dimLinear' },
    { type: '0,50' },
    { type: '100,50' },
    { type: '50,62' },
    { enter: true },
  ]);
  await page.keyboard.press('Escape');
  await expect(page.locator('#al-held')).toHaveText('Fully held. 1 constraint repeats another');
}

const panel = (page: Page) => page.locator('#al-selection-panel');

test('every constraint on the sheet is listed by name, and the filter finds the repeated one', async ({ page }) => {
  const errors = watchErrors(page);
  await heldPlateWithARepeat(page);

  await expect(panel(page).locator('h3')).toHaveText('8 constraints on this sheet');
  const rows = panel(page).locator('[data-constraint]');
  await expect(rows).toHaveCount(8);
  const names = await rows.locator('.al-constraint-head span:first-child').allTextContents();
  expect(names[0]).toMatch(/^Horizontal: polyline \d+ corners 1 and 2$/);
  expect(names.some((n) => /^Horizontal distance 100: polyline \d+ corner 1 to polyline \d+ corner 2$/.test(n) || /^Horizontal distance 100/.test(n))).toBe(true);
  expect(names.some((n) => /^Fixed at 0, 0: polyline \d+ corner 1$/.test(n))).toBe(true);
  for (const n of names) expect(n).not.toMatch(/\(\d+\)|^Constraint \d/);

  const chips = panel(page).locator('.al-chip');
  await expect(chips).toHaveText(['All 8', 'Repeated 1']);
  await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await chips.nth(1).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.al-constraint-state')).toHaveText('Repeats another');
  await expect(rows.first().getByRole('button')).toHaveText(['Make it a reference', 'Delete']);

  await expect(page).toHaveScreenshot('constraint-list.png', { clip: (await panel(page).boundingBox()) ?? undefined });
  expect(errors).toEqual([]);
});

test('Make it a reference keeps the dimension and is one undo step', async ({ page }) => {
  const errors = watchErrors(page);
  await heldPlateWithARepeat(page);
  const before = await hook(page);
  expect(before).toMatchObject({ constraints: 8, notes: 3 });

  await panel(page).locator('.al-chip', { hasText: 'Repeated' }).click();
  await panel(page).getByRole('button', { name: 'Make it a reference' }).click();
  await expect(page.locator('#al-held')).toHaveText('Fully held');
  const after = await hook(page);
  expect(after.constraints).toBe(7);
  expect(after.notes).toBe(3);
  expect(after.undo).toBe(before.undo + 1);
  await expect(panel(page).locator('h3')).toHaveText('7 constraints on this sheet');
  await expect(panel(page).locator('.al-chip')).toHaveCount(0);

  await page.keyboard.press('Control+z');
  await expect(page.locator('#al-held')).toHaveText('Fully held. 1 constraint repeats another');
  expect((await hook(page)).undo).toBe(before.undo);
  expect(errors).toEqual([]);
});

test('Delete on the repeated constraint is one undo step', async ({ page }) => {
  const errors = watchErrors(page);
  await heldPlateWithARepeat(page);
  const before = await hook(page);
  await panel(page).locator('.al-chip', { hasText: 'Repeated' }).click();
  await panel(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('#al-held')).toHaveText('Fully held');
  const after = await hook(page);
  expect(after.constraints).toBe(7);
  expect(after.undo).toBe(before.undo + 1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('#al-held')).toHaveText('Fully held. 1 constraint repeats another');
  expect(errors).toEqual([]);
});

test('hovering a row points at what it holds, and picking a row selects it', async ({ page }) => {
  const errors = watchErrors(page);
  await heldPlateWithARepeat(page);
  const row = panel(page).locator('[data-constraint]').first();
  const id = Number(await row.getAttribute('data-constraint'));
  expect((await hook(page)).hover).toBeNull();
  expect((await hook(page)).marks).toBe(0);

  await row.hover();
  expect((await hook(page)).hover).toBe(id);
  expect((await hook(page)).marks).toBe(1);
  await page.mouse.move(600, 500);
  expect((await hook(page)).hover).toBeNull();

  await row.click();
  const picked = await hook(page);
  expect(picked.selection).toEqual([id]);
  await expect(panel(page).locator('[data-constraint].is-current')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('picking an object shows the marks that hold it, with the constraint view off', async ({ page }) => {
  const errors = watchErrors(page);
  await heldPlateWithARepeat(page);
  expect((await hook(page)).showConstraints).toBe(false);
  expect((await hook(page)).marks).toBe(0);

  await clickWorld(page, 50, 0);
  const picked = await hook(page);
  expect(picked.showConstraints).toBe(false);
  expect(picked.selection).toHaveLength(1);
  expect(picked.marks).toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  expect((await hook(page)).marks).toBe(0);
  const empty = await toPage(page, 300, 300);
  await page.mouse.click(empty.x, empty.y);
  expect((await hook(page)).marks).toBe(0);
  expect(errors).toEqual([]);
});

test('hovering a mark points at the constraint, and clicking it selects the constraint', async ({ page }) => {
  const errors = watchErrors(page);
  await heldPlateWithARepeat(page);
  await page.keyboard.press('Shift+C');
  const shown = await hook(page);
  expect(shown.showConstraints).toBe(true);
  expect(shown.marks).toBe(8);
  // The fixed-corner mark sits clear of the other marks.
  const target = shown.markAt[shown.markAt.length - 1] as { id: number; x: number; y: number };
  const at = await toPage(page, target.x, target.y);
  await page.mouse.move(at.x, at.y);
  expect((await hook(page)).hover).toBe(target.id);
  await page.mouse.click(at.x, at.y);
  expect((await hook(page)).selection).toEqual([target.id]);
  await page.mouse.move(at.x + 300, at.y + 200);
  expect((await hook(page)).hover).toBeNull();
  expect(errors).toEqual([]);
});
