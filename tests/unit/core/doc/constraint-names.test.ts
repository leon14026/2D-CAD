import { describe, expect, it } from 'vitest';
import {
  CONSTRAINT_KINDS,
  constraintFixes,
  constraintList,
  constraintMarks,
  constraintName,
  constraintRefuseMessage,
  constraintStatus,
  docNames,
  createSession,
  entityName,
  execute,
  newDocument,
  pointName,
  saveDocument,
  type Constraint,
  type ConstraintBody,
  type Doc,
  type PointRef,
  type Session,
} from '../../../../src/core/doc';
import { arc, circle, polyline, rectangle, segment, vec, type Shape } from '../../../../src/core/geom';

const E = (id: number, end: 'start' | 'end'): PointRef => ({ kind: 'end', id, end });
const V = (id: number, index: number): PointRef => ({ kind: 'vertex', id, index });
const C = (id: number): PointRef => ({ kind: 'center', id });
const M = (id: number): PointRef => ({ kind: 'mid', id });
const F = (x: number, y: number): PointRef => ({ kind: 'free', p: { x, y } });

function add(s: Session, geom: Shape, presets = false): { s: Session; id: number } {
  const r = execute(s, 'entity.add', { geom, presets } as never);
  return { s: r.session, id: (r.result as { id: number }).id };
}

function forced(doc: Doc, id: number, body: ConstraintBody, extra: Partial<Constraint> = {}): Doc {
  return { ...doc, constraints: new Map([...doc.constraints, [id, { id, body, ...extra }]]) };
}

/** Two lines, a circle, an arc and a polyline, with their ids. */
function parts() {
  let s = createSession(newDocument());
  const a = add(s, segment(vec(0, 0), vec(10, 0)));
  const b = add(a.s, segment(vec(0, 5), vec(10, 5)));
  const c = add(b.s, circle(vec(30, 0), 4));
  const d = add(c.s, arc(vec(50, 0), 3, 0, Math.PI / 2));
  const e = add(d.s, polyline([vec(0, 20), vec(5, 20), vec(5, 30)]));
  s = e.s;
  return { s, line: a.id, line2: b.id, circle: c.id, arc: d.id, poly: e.id };
}

describe('names of objects and points', () => {
  it('names an object by what it is and its id, and a missing one plainly', () => {
    const p = parts();
    expect(entityName(p.s.doc, p.line)).toBe(`line ${p.line}`);
    expect(entityName(p.s.doc, p.circle)).toBe(`circle ${p.circle}`);
    expect(entityName(p.s.doc, p.arc)).toBe(`arc ${p.arc}`);
    expect(entityName(p.s.doc, p.poly)).toBe(`polyline ${p.poly}`);
    expect(entityName(p.s.doc, 9999)).toBe('a deleted object');
  });

  it('names each kind of point', () => {
    const p = parts();
    expect(pointName(p.s.doc, E(p.line, 'start'))).toBe(`line ${p.line} start`);
    expect(pointName(p.s.doc, V(p.poly, 2))).toBe(`polyline ${p.poly} corner 3`);
    expect(pointName(p.s.doc, M(p.line))).toBe(`the middle of line ${p.line}`);
    expect(pointName(p.s.doc, C(p.circle))).toBe(`the centre of circle ${p.circle}`);
    expect(pointName(p.s.doc, F(1.5, -2))).toBe('the point 1.5, -2');
    expect(pointName(p.s.doc, F(-0.0001, 0.12345))).toBe('the point 0, 0.123');
  });
});

describe('names of constraints, by what they hold', () => {
  const nameOf = (doc: Doc, body: ConstraintBody, extra: Partial<Constraint> = {}) => constraintName(doc, forced(doc, 77, body, extra).constraints.get(77) as Constraint);

  it('every kind reads as a kind and what it holds, never as a bare number', () => {
    const p = parts();
    const d = p.s.doc;
    const { line: l, line2: m, circle: c, arc: r, poly: y } = p;
    expect(nameOf(d, { kind: 'coincident', a: E(l, 'end'), b: E(m, 'start') })).toBe(`Coincident: line ${l} end and line ${m} start`);
    expect(nameOf(d, { kind: 'horizontal', a: E(l, 'start'), b: E(l, 'end') })).toBe(`Horizontal: line ${l}`);
    expect(nameOf(d, { kind: 'vertical', a: E(l, 'end'), b: E(m, 'end') })).toBe(`Vertical: line ${l} end and line ${m} end`);
    expect(nameOf(d, { kind: 'horizontal', a: V(y, 2), b: V(y, 1) })).toBe(`Horizontal: polyline ${y} corners 2 and 3`);
    expect(nameOf(d, { kind: 'distance', a: E(l, 'start'), b: E(l, 'end'), value: 10 })).toBe(`Distance 10: line ${l}`);
    expect(nameOf(d, { kind: 'distance', a: C(c), b: C(r), value: 20.25, axis: 'x' })).toBe(`Horizontal distance 20.25: the centre of circle ${c} to the centre of arc ${r}`);
    expect(nameOf(d, { kind: 'distance', a: F(0, 0), b: F(0, 7), value: 7, axis: 'y' })).toBe('Vertical distance 7: the point 0, 0 to the point 0, 7');
    expect(nameOf(d, { kind: 'fix', a: E(l, 'start'), p: { x: 0, y: 0 } })).toBe(`Fixed at 0, 0: line ${l} start`);
    expect(nameOf(d, { kind: 'midpoint', a: C(c), of: l })).toBe(`Midpoint: the centre of circle ${c} at the middle of line ${l}`);
    expect(nameOf(d, { kind: 'parallel', a: l, b: m })).toBe(`Parallel: line ${l} and line ${m}`);
    expect(nameOf(d, { kind: 'perpendicular', a: l, b: m })).toBe(`Perpendicular: line ${l} and line ${m}`);
    expect(nameOf(d, { kind: 'equal', a: l, b: m })).toBe(`Equal length: line ${l} and line ${m}`);
    expect(nameOf(d, { kind: 'concentric', a: c, b: r })).toBe(`Concentric: circle ${c} and arc ${r}`);
    expect(nameOf(d, { kind: 'tangent', a: l, b: c })).toBe(`Tangent: line ${l} and circle ${c}`);
    expect(nameOf(d, { kind: 'radius', target: c, value: 4 })).toBe(`Radius 4: circle ${c}`);
    expect(nameOf(d, { kind: 'length', target: l, value: 10 })).toBe(`Length 10: line ${l}`);
    expect(nameOf(d, { kind: 'angle', a: l, b: m, value: Math.PI / 2 })).toBe(`Angle 90°: line ${l} and line ${m}`);
  });

  it('a constraint on a deleted object still has a name', () => {
    const p = parts();
    expect(nameOf(p.s.doc, { kind: 'length', target: 4040, value: 3 })).toBe('Length 3: a deleted object');
  });

  it('a diameter dimension holds a radius but is named by the diameter', () => {
    const p = parts();
    const noted = execute(p.s, 'note.add', { body: { kind: 'diameter', target: p.circle, at: { x: 36, y: 0 }, style: 'ISO' } } as never).session;
    const c = [...noted.doc.constraints.values()][0] as Constraint;
    expect(c.body).toMatchObject({ kind: 'radius', value: 4 });
    expect(constraintName(noted.doc, c)).toBe(`Diameter 8: circle ${p.circle}`);
  });
});

describe('the list of constraints on a sheet', () => {
  function repeatedAndConflicting() {
    const p = parts();
    let doc = p.s.doc;
    doc = forced(doc, 301, { kind: 'horizontal', a: E(p.line, 'start'), b: E(p.line, 'end') });
    doc = forced(doc, 302, { kind: 'horizontal', a: E(p.line, 'start'), b: E(p.line, 'end') });
    doc = forced(doc, 303, { kind: 'length', target: p.line, value: 10 });
    doc = forced(doc, 304, { kind: 'length', target: p.line, value: 12 });
    doc = forced(doc, 300, { kind: 'fix', a: E(p.line, 'start'), p: { x: 0, y: 0 } });
    return { p, doc };
  }

  it('lists every constraint in id order with its name and state', () => {
    const { p, doc } = repeatedAndConflicting();
    const list = constraintList(doc);
    expect(list.map((i) => i.constraint.id)).toEqual([300, 301, 302, 303, 304]);
    expect(list[0]).toMatchObject({ name: `Fixed at 0, 0: line ${p.line} start`, state: 'fine' });
    expect(list.map((i) => i.state)).toEqual(['fine', 'fine', 'repeated', 'fine', 'conflict']);
  });

  it('narrows to the repeated ones or the conflicting ones', () => {
    const { doc } = repeatedAndConflicting();
    expect(constraintList(doc, 'repeated').map((i) => i.constraint.id)).toEqual([302]);
    expect(constraintList(doc, 'conflict').map((i) => i.constraint.id)).toEqual([304]);
    expect(constraintList(doc, 'all')).toHaveLength(5);
    const status = constraintStatus(doc);
    expect([status.repeated, status.conflicts]).toEqual([1, 1]);
  });

  it('shows only the current sheet and never changes the document', () => {
    const { doc } = repeatedAndConflicting();
    const before = saveDocument(doc);
    const first = doc.sheets[0]?.name ?? 'Sheet 1';
    const added = execute(createSession(doc), 'sheet.add', { name: 'Sheet 2' } as never).session;
    expect(constraintList(added.doc)).toEqual([]);
    const back = execute(added, 'sheet.setCurrent', { name: first } as never).session;
    expect(constraintList(back.doc)).toHaveLength(5);
    expect(saveDocument(doc)).toBe(before);
  });

  it('is empty for a drawing with no constraints', () => {
    expect(constraintList(createSession(newDocument()).doc)).toEqual([]);
  });
});

describe('the fixes on offer', () => {
  it('a driving dimension can become a reference or be deleted; any other constraint can only be deleted', () => {
    const plain: Constraint = { id: 1, body: { kind: 'length', target: 2, value: 3 } };
    const driving: Constraint = { ...plain, note: 9 };
    expect(constraintFixes(plain)).toEqual(['delete']);
    expect(constraintFixes(driving)).toEqual(['reference', 'delete']);
  });
});

describe('plate with presets, named', () => {
  it('names the four preset constraints of a tool rectangle by their sides', () => {
    const s = add(createSession(newDocument()), rectangle(vec(0, 0), vec(100, 50)), true);
    const names = constraintList(s.s.doc).map((i) => i.name);
    expect(names).toEqual([
      `Horizontal: polyline ${s.id} corners 1 and 2`,
      `Vertical: polyline ${s.id} corners 2 and 3`,
      `Horizontal: polyline ${s.id} corners 3 and 4`,
      `Vertical: polyline ${s.id} corners 1 and 4`,
    ]);
  });
});

describe('no message gives a constraint as a number', () => {
  it('refusals name the constraint and never say "constraint" with a number', () => {
    const p = parts();
    const bodies: ConstraintBody[] = [
      { kind: 'fix', a: E(p.line, 'start'), p: { x: 0, y: 0 } },
      { kind: 'distance', a: E(p.line, 'start'), b: E(p.line, 'end'), value: 10 },
      { kind: 'length', target: p.line, value: 10 },
      { kind: 'radius', target: p.circle, value: 4 },
      { kind: 'horizontal', a: E(p.line, 'start'), b: E(p.line, 'end') },
      { kind: 'vertical', a: E(p.line, 'start'), b: E(p.line, 'end') },
      { kind: 'angle', a: p.line, b: p.line2, value: 1 },
      { kind: 'parallel', a: p.line, b: p.line2 },
      { kind: 'perpendicular', a: p.line, b: p.line2 },
      { kind: 'equal', a: p.line, b: p.line2 },
      { kind: 'concentric', a: p.circle, b: p.arc },
      { kind: 'tangent', a: p.line, b: p.circle },
      { kind: 'coincident', a: E(p.line, 'end'), b: E(p.line2, 'start') },
      { kind: 'midpoint', a: C(p.circle), of: p.line },
    ];
    expect(new Set(bodies.map((b) => b.kind))).toEqual(new Set(CONSTRAINT_KINDS));
    for (const [i, body] of bodies.entries()) {
      const c: Constraint = { id: 40 + i, body };
      const name = constraintName(docNames(p.s.doc), c);
      const text = constraintRefuseMessage(c, name);
      expect(text).toContain(name);
      expect(text).not.toMatch(/constraint\s*\(?#?\d/i);
      expect(name).not.toMatch(/constraint\s*\(?#?\d/i);
    }
  });

  it('the refusal a person sees when an edit would break a held line names it', () => {
    const p = parts();
    const held = execute(p.s, 'constraint.add', { body: { kind: 'length', target: p.line, value: 10 } } as never).session;
    expect(() =>
      execute(held, 'entity.transform', { ids: [p.line], transform: { kind: 'scale', center: { x: 0, y: 0 }, factor: 2 } } as never),
    ).toThrow(new RegExp(`This length is held at 10\\. Change or delete "Length 10: line ${p.line}" first\\.`));
  });
});

describe('marks', () => {
  it('are worked out once for a document object', () => {
    const s = add(createSession(newDocument()), rectangle(vec(0, 0), vec(10, 5)), true).s;
    const first = constraintMarks(s.doc);
    expect(first).toHaveLength(4);
    expect(constraintMarks(s.doc)).toBe(first);
  });
});
