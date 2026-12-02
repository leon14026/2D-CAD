import { describe, expect, it } from 'vitest';
import { TOOL_BUTTONS } from '../../../src/app/tools';

/** Every tool that adds a constraint. */
const CONSTRAINT_TOOLS = [
  'coincident',
  'horizontal',
  'vertical',
  'constrainDistance',
  'parallel',
  'perpendicular',
  'equal',
  'concentric',
  'tangent',
  'constrainRadius',
  'constrainLength',
  'constrainAngle',
  'fix',
  'midpointConstraint',
] as const;

describe('constraint tools', () => {
  it('all exist, and no two share an icon', () => {
    const buttons = CONSTRAINT_TOOLS.map((id) => TOOL_BUTTONS.find((b) => b.id === id));
    for (const [i, b] of buttons.entries()) expect(b, CONSTRAINT_TOOLS[i]).toBeDefined();
    const icons = buttons.map((b) => b?.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('none borrows the icon of a drawing, modifying or dimensioning tool', () => {
    const others = TOOL_BUTTONS.filter((b) => !(CONSTRAINT_TOOLS as readonly string[]).includes(b.id)).map((b) => b.icon);
    for (const id of CONSTRAINT_TOOLS) {
      const icon = TOOL_BUTTONS.find((b) => b.id === id)?.icon;
      expect(others, id).not.toContain(icon);
    }
  });
});
