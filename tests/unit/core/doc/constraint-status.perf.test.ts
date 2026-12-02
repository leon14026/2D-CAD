/**
 * Speed of the constraint analysis on a group at the size limit (400 unknowns). The Phase 14
 * gate quotes the workspace times; CI only guards against a large slowdown, because shared
 * runners vary.
 */
import { expect, it } from 'vitest';
import { constraintStatus, createSession, execute, MAX_STATUS_UNKNOWNS, newDocument, type ConstraintBody, type Doc, type PointRef } from '../../../../src/core/doc';
import { segment, vec } from '../../../../src/core/geom';

const LINES = MAX_STATUS_UNKNOWNS / 4;
const E = (id: number, end: 'start' | 'end'): PointRef => ({ kind: 'end', id, end });

function lines(slanted: boolean): { doc: Doc; ids: number[] } {
  let s = createSession(newDocument());
  const ids: number[] = [];
  for (let i = 0; i < LINES; i++) {
    const geom = slanted ? segment(vec(i * 1.3, i * 0.7), vec(i * 1.3 + Math.cos(i), i * 0.7 + Math.sin(i))) : segment(vec(i, 0), vec(i + 1, 0));
    const r = execute(s, 'entity.add', { geom } as never);
    s = r.session;
    ids.push((r.result as { id: number }).id);
  }
  return { doc: s.doc, ids };
}

function withAll(doc: Doc, bodies: ConstraintBody[]): Doc {
  let id = 1_000_000;
  return { ...doc, constraints: new Map([...doc.constraints, ...bodies.map((body) => [id, { id: id++, body }] as const)]) };
}

function timed(doc: Doc): number {
  const t = performance.now();
  constraintStatus(doc);
  return performance.now() - t;
}

it('a chain of 100 lines, each held level and 1 long', () => {
  const { doc, ids } = lines(false);
  const bodies: ConstraintBody[] = [];
  for (let i = 1; i < LINES; i++) bodies.push({ kind: 'coincident', a: E(ids[i - 1]!, 'end'), b: E(ids[i]!, 'start') });
  for (const id of ids) bodies.push({ kind: 'horizontal', a: E(id, 'start'), b: E(id, 'end') }, { kind: 'length', target: id, value: 1 });
  const all = withAll(doc, bodies);
  const ms = timed(all);
  console.log(`chain of ${LINES} lines: ${ms.toFixed(1)} ms`);
  expect(constraintStatus(all).freedom).toBe(2);
  expect(ms).toBeLessThan(500);
});

it('100 slanted lines all tied to the first by angle and equal length', () => {
  const { doc, ids } = lines(true);
  const bodies: ConstraintBody[] = [{ kind: 'fix', a: E(ids[0]!, 'start'), p: { x: 0, y: 0 } }];
  for (let i = 1; i < LINES; i++) {
    bodies.push({ kind: 'coincident', a: E(ids[i - 1]!, 'end'), b: E(ids[i]!, 'start') });
    bodies.push({ kind: 'angle', a: ids[0]!, b: ids[i]!, value: 0.5 }, { kind: 'equal', a: ids[0]!, b: ids[i]! });
  }
  const all = withAll(doc, bodies);
  const ms = timed(all);
  console.log(`${LINES} lines tied to one: ${ms.toFixed(1)} ms`);
  expect(constraintStatus(all).freedom).toBe(2);
  expect(ms).toBeLessThan(500);
});
