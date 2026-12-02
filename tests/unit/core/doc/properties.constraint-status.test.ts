import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  constraintStatus,
  createSession,
  execute,
  newDocument,
  saveDocument,
  type ConstraintBody,
  type Doc,
  type PointRef,
  type Session,
} from '../../../../src/core/doc';
import { rectangle, vec, type Shape } from '../../../../src/core/geom';
import { point, PROPERTY_PARAMS, PROPERTY_TIMEOUT, shapeArb } from '../arbitraries';

function added(geom: Shape, presets = false): { s: Session; id: number } {
  const r = execute(createSession(newDocument()), 'entity.add', { geom, presets } as never);
  return { s: r.session, id: (r.result as { id: number }).id };
}

function forced(doc: Doc, id: number, body: ConstraintBody): Doc {
  return { ...doc, constraints: new Map([...doc.constraints, [id, { id, body }]]) };
}

function unknowns(g: Shape): number {
  return g.kind === 'segment' ? 4 : g.kind === 'polyline' ? 2 * g.vertices.length : 3;
}

function firstPoint(g: Shape, id: number): { ref: PointRef; p: { x: number; y: number } } {
  if (g.kind === 'segment') return { ref: { kind: 'end', id, end: 'start' }, p: g.start };
  if (g.kind === 'polyline') return { ref: { kind: 'vertex', id, index: 0 }, p: { x: g.vertices[0]!.x, y: g.vertices[0]!.y } };
  return { ref: { kind: 'center', id }, p: g.center };
}

const size = fc.double({ min: 1, max: 1e4, noNaN: true, noDefaultInfinity: true });

describe('constraint status properties', () => {
  it(
    'any shape with one fixed point has its unknowns minus 2 left, and is free unless nothing is left',
    () => {
      fc.assert(
        fc.property(shapeArb, (geom) => {
          const { s, id } = added(geom);
          const at = firstPoint(geom, id);
          const st = constraintStatus(forced(s.doc, id + 1, { kind: 'fix', a: at.ref, p: at.p }));
          expect(st.freedom).toBe(unknowns(geom) - 2);
          expect(st.entities.get(id)).toBe(st.freedom > 0 ? 'free' : 'held');
          expect(st.constraints.get(id + 1)).toBe('fine');
        }),
        PROPERTY_PARAMS,
      );
    },
    PROPERTY_TIMEOUT.timeout,
  );

  it(
    'a tool rectangle with any of width, height and a fixed corner has 4 minus what was added; a copy of any constraint is repeated and changes nothing',
    () => {
      fc.assert(
        fc.property(point, size, size, fc.boolean(), fc.boolean(), fc.boolean(), fc.nat(), (p, w, h, width, height, fixed, pick) => {
          let { s, id } = added(rectangle(vec(p.x, p.y), vec(p.x + w, p.y + h)), true);
          const V = (index: number): PointRef => ({ kind: 'vertex', id, index });
          const dim = (a: number, b: number, orient: 'horizontal' | 'vertical') =>
            execute(s, 'note.add', { body: { kind: 'linear', orient, a: V(a), b: V(b), at: { x: p.x, y: p.y - 5 }, style: 'ISO' } } as never).session;
          if (width) s = dim(0, 1, 'horizontal');
          if (height) s = dim(1, 2, 'vertical');
          if (fixed) s = execute(s, 'constraint.add', { body: { kind: 'fix', a: V(0), p: { x: p.x, y: p.y } } } as never).session;
          const before = saveDocument(s.doc);
          const st = constraintStatus(s.doc);
          expect(saveDocument(s.doc)).toBe(before);
          expect(st.freedom).toBe(4 - Number(width) - Number(height) - 2 * Number(fixed));
          expect(st.entities.get(id)).toBe(st.freedom > 0 ? 'free' : 'held');

          const all = [...s.doc.constraints.values()];
          const copy = all[pick % all.length]!;
          const twice = constraintStatus(forced(s.doc, 1_000_000, copy.body));
          expect(twice.freedom).toBe(st.freedom);
          expect(twice.constraints.get(1_000_000)).toBe('repeated');
          expect(twice.constraints.get(copy.id)).toBe('fine');
        }),
        PROPERTY_PARAMS,
      );
    },
    PROPERTY_TIMEOUT.timeout,
  );
});
