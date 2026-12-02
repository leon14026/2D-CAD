/**
 * The list of constraints on a sheet and the fixes on offer for ones that repeat another or
 * conflict. Nothing here changes a document.
 */
import { constraintStatus, type ConstraintState } from './constraint-status';
import { constraintName } from './constraint-names';
import type { Constraint } from './constraints';
import type { Doc } from './model';
import { onCurrentSheet } from './sheets';

/** Which constraints to list. */
export type ConstraintFilter = 'all' | 'repeated' | 'conflict';

export interface ConstraintListItem {
  readonly constraint: Constraint;
  readonly name: string;
  readonly state: ConstraintState;
}

/** Every constraint on the current sheet in id order, narrowed to the ones that repeat or conflict if asked. */
export function constraintList(doc: Doc, filter: ConstraintFilter = 'all'): ConstraintListItem[] {
  const states = constraintStatus(doc).constraints;
  const out: ConstraintListItem[] = [];
  for (const c of [...doc.constraints.values()].sort((a, b) => a.id - b.id)) {
    if (!onCurrentSheet(doc, c)) continue;
    const state = states.get(c.id) ?? 'fine';
    if (filter !== 'all' && state !== filter) continue;
    out.push({ constraint: c, name: constraintName(doc, c), state });
  }
  return out;
}

/**
 * The ways to take a constraint out of the way: a driving dimension can stop holding the
 * drawing and stay as a reference; any constraint can be deleted. Each is one undo step.
 */
export type ConstraintFix = 'reference' | 'delete';

export function constraintFixes(c: Constraint): ConstraintFix[] {
  return c.note !== undefined ? ['reference', 'delete'] : ['delete'];
}
