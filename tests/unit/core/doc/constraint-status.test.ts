import { describe, expect, it } from 'vitest';
import {
  constraintStatus,
  constraintStatusLine,
  createSession,
  execute,
  MAX_STATUS_UNKNOWNS,
  newDocument,
  saveDocument,
  type ConstraintBody,
  type ConstraintStatus,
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

function constrain(s: Session, body: ConstraintBody): Session {
  return execute(s, 'constraint.add', { body } as never).session;
}

/** Adds a constraint straight to the document, without solving: for conflicts and odd cases. */
function forced(doc: Doc, id: number, body: ConstraintBody): Doc {
  return { ...doc, constraints: new Map([...doc.constraints, [id, { id, body }]]) };
}

function dimension(s: Session, a: PointRef, b: PointRef, orient: 'horizontal' | 'vertical'): Session {
  return execute(s, 'note.add', { body: { kind: 'linear', orient, a, b, at: { x: 50, y: -10 }, style: 'ISO' } } as never).session;
}

function freedom(doc: Doc): number {
  return constraintStatus(doc).freedom;
}

/** A 100 × 50 tool rectangle: corners (0,0), (100,0), (100,50), (0,50), four presets. */
function plate(): { s: Session; id: number } {
  return add(createSession(newDocument()), rectangle(vec(0, 0), vec(100, 50)), true);
}

describe('degrees of freedom, worked by hand', () => {
  it('a line with nothing on it is not counted; a fixed start leaves 2', () => {
    const { s, id } = add(createSession(newDocument()), segment(vec(0, 0), vec(10, 0)));
    expect(constraintStatus(s.doc)).toEqual({
      freedom: 0,
      entities: new Map(),
      constraints: new Map(),
      conflicts: 0,
      repeated: 0,
      unchecked: 0,
    });
    expect(constraintStatusLine(constraintStatus(s.doc))).toBeNull();
    const fixed = constrain(s, { kind: 'fix', a: E(id, 'start'), p: { x: 0, y: 0 } });
    expect(freedom(fixed.doc)).toBe(2);
    expect(constraintStatus(fixed.doc).entities.get(id)).toBe('free');
    const both = constrain(fixed, { kind: 'fix', a: E(id, 'end'), p: { x: 10, y: 0 } });
    expect(freedom(both.doc)).toBe(0);
    expect(constraintStatus(both.doc).entities.get(id)).toBe('held');
  });

  it('a tool rectangle: 4, then 2 with a width and a height, then 0 with a fixed corner', () => {
    const { s, id } = plate();
    expect(freedom(s.doc)).toBe(4);
    expect(constraintStatusLine(constraintStatus(s.doc))).toEqual({ text: '4 degrees of freedom left', tone: 'free' });
    const sized = dimension(dimension(s, V(id, 0), V(id, 1), 'horizontal'), V(id, 1), V(id, 2), 'vertical');
    expect(freedom(sized.doc)).toBe(2);
    const held = constrain(sized, { kind: 'fix', a: V(id, 0), p: { x: 0, y: 0 } });
    const st = constraintStatus(held.doc);
    expect(st.freedom).toBe(0);
    expect(st.entities.get(id)).toBe('held');
    expect([...st.constraints.values()].every((c) => c === 'fine')).toBe(true);
    expect(constraintStatusLine(st)).toEqual({ text: 'Fully held', tone: 'held' });
  });

  it('a circle with a radius leaves 2; two concentric circles with both radii and one centre fixed leave 0', () => {
    let { s, id: a } = add(createSession(newDocument()), circle(vec(5, 5), 3));
    s = constrain(s, { kind: 'radius', target: a, value: 3 });
    expect(freedom(s.doc)).toBe(2);
    const r = add(s, circle(vec(5, 5), 7));
    s = constrain(r.s, { kind: 'concentric', a, b: r.id });
    s = constrain(s, { kind: 'radius', target: r.id, value: 7 });
    expect(freedom(s.doc)).toBe(2);
    s = constrain(s, { kind: 'fix', a: C(a), p: { x: 5, y: 5 } });
    expect(freedom(s.doc)).toBe(0);
    expect(constraintStatus(s.doc).entities.get(r.id)).toBe('held');
  });

  it('a group that is held and one line that is free count separately', () => {
    let { s, id } = add(createSession(newDocument()), segment(vec(0, 0), vec(10, 0)));
    s = constrain(s, { kind: 'fix', a: E(id, 'start'), p: { x: 0, y: 0 } });
    s = constrain(s, { kind: 'fix', a: E(id, 'end'), p: { x: 10, y: 0 } });
    const other = add(s, segment(vec(0, 5), vec(10, 6)));
    s = constrain(other.s, { kind: 'length', target: other.id, value: Math.hypot(10, 1) });
    const st = constraintStatus(s.doc);
    expect(st.freedom).toBe(3);
    expect(st.entities.get(id)).toBe('held');
    expect(st.entities.get(other.id)).toBe('free');
    expect(constraintStatusLine(st)).toEqual({ text: '3 degrees of freedom left', tone: 'free' });
  });
});

describe('each kind removes the freedom worked out by hand', () => {
  /** Two loose lines (8 unknowns): A from (0,0) to (10,0), B from (2,3) to (6,8). */
  function twoLines() {
    const a = add(createSession(newDocument()), segment(vec(0, 0), vec(10, 0)));
    const b = add(a.s, segment(vec(2, 3), vec(6, 8)));
    return { doc: b.s.doc, a: a.id, b: b.id };
  }
  /** A line (4) and a circle (3): line (0,0)–(10,0), circle centre (5,4) radius 4. */
  function lineAndCircle() {
    const l = add(createSession(newDocument()), segment(vec(0, 0), vec(10, 0)));
    const c = add(l.s, circle(vec(5, 4), 4));
    return { doc: c.s.doc, l: l.id, c: c.id };
  }

  it.each<[string, (x: ReturnType<typeof twoLines>) => ConstraintBody, number]>([
    ['coincident', (x) => ({ kind: 'coincident', a: E(x.a, 'end'), b: E(x.b, 'start') }), 6],
    ['horizontal', (x) => ({ kind: 'horizontal', a: E(x.b, 'start'), b: E(x.b, 'end') }), 7],
    ['vertical', (x) => ({ kind: 'vertical', a: E(x.b, 'start'), b: E(x.b, 'end') }), 7],
    ['distance', (x) => ({ kind: 'distance', a: E(x.a, 'end'), b: E(x.b, 'start'), value: 5 }), 7],
    ['distance in x', (x) => ({ kind: 'distance', a: E(x.a, 'end'), b: E(x.b, 'start'), value: 8, axis: 'x' }), 7],
    ['distance in y', (x) => ({ kind: 'distance', a: E(x.b, 'end'), b: E(x.a, 'start'), value: 8, axis: 'y' }), 7],
    ['fix', (x) => ({ kind: 'fix', a: E(x.b, 'end'), p: { x: 6, y: 8 } }), 6],
    ['midpoint', (x) => ({ kind: 'midpoint', a: E(x.b, 'start'), of: x.a }), 6],
    ['parallel', (x) => ({ kind: 'parallel', a: x.a, b: x.b }), 7],
    ['perpendicular', (x) => ({ kind: 'perpendicular', a: x.a, b: x.b }), 7],
    ['equal', (x) => ({ kind: 'equal', a: x.a, b: x.b }), 7],
    ['angle', (x) => ({ kind: 'angle', a: x.a, b: x.b, value: Math.atan2(5, 4) }), 7],
    ['angle, turning the other way', (x) => ({ kind: 'angle', a: x.b, b: x.a, value: Math.atan2(5, 4) }), 7],
    ['length', (x) => ({ kind: 'length', target: x.b, value: Math.hypot(4, 5) }), 7],
  ])('%s', (_name, body, left) => {
    const x = twoLines();
    expect(freedom(forced(x.doc, 99, { kind: 'fix', a: E(x.a, 'start'), p: { x: 0, y: 0 } }))).toBe(2);
    const doc = forced(forced(x.doc, 99, { kind: 'fix', a: E(x.a, 'start'), p: { x: 0, y: 0 } }), 100, body(x));
    const fixedFirst = 2;
    expect(freedom(doc) + fixedFirst).toBe(left);
  });

  it('concentric circles, a radius, and tangency of a line and a circle either way round', () => {
    const c1 = add(createSession(newDocument()), circle(vec(0, 0), 2));
    const c2 = add(c1.s, circle(vec(0, 0), 5));
    expect(freedom(forced(c2.s.doc, 99, { kind: 'concentric', a: c1.id, b: c2.id }))).toBe(4);
    expect(freedom(forced(c2.s.doc, 99, { kind: 'radius', target: c1.id, value: 2 }))).toBe(2);
    const x = lineAndCircle();
    expect(freedom(forced(x.doc, 99, { kind: 'tangent', a: x.l, b: x.c }))).toBe(6);
    expect(freedom(forced(x.doc, 99, { kind: 'tangent', a: x.c, b: x.l }))).toBe(6);
    expect(constraintStatus(forced(x.doc, 99, { kind: 'tangent', a: x.c, b: x.l })).constraints.get(99)).toBe('fine');
  });

  it('tangent circles, touching outside and inside', () => {
    const a = add(createSession(newDocument()), circle(vec(0, 0), 2));
    const out = add(a.s, circle(vec(5, 0), 3));
    const st = constraintStatus(forced(out.s.doc, 99, { kind: 'tangent', a: a.id, b: out.id }));
    expect(st.freedom).toBe(5);
    expect(st.constraints.get(99)).toBe('fine');
    const inside = add(a.s, circle(vec(1, 0), 3));
    const st2 = constraintStatus(forced(inside.s.doc, 99, { kind: 'tangent', a: a.id, b: inside.id }));
    expect(st2.freedom).toBe(5);
    expect(st2.constraints.get(99)).toBe('fine');
    const inside2 = add(a.s, circle(vec(-0.5, 0), 1.5));
    expect(freedom(forced(inside2.s.doc, 99, { kind: 'tangent', a: a.id, b: inside2.id }))).toBe(5);
  });

  it('points on arcs and polylines: centres, ends, middles and corners', () => {
    const ar = add(createSession(newDocument()), arc(vec(0, 0), 10, 0, Math.PI / 2));
    const pl = add(ar.s, polyline([vec(10, 0), vec(20, 0), vec(20, 10)], false));
    const ln = add(pl.s, segment(vec(0, 10), vec(-10, 10)));
    const doc = ln.s.doc;
    // arc 3 + open polyline 6 + line 4 = 13 unknowns once linked.
    const linked = forced(forced(doc, 98, { kind: 'coincident', a: E(ar.id, 'start'), b: E(pl.id, 'start') }), 99, { kind: 'coincident', a: E(ar.id, 'end'), b: E(ln.id, 'start') });
    expect(freedom(linked)).toBe(9);
    expect(freedom(forced(linked, 100, { kind: 'horizontal', a: M(ar.id), b: E(pl.id, 'end') }))).toBe(8);
    expect(freedom(forced(linked, 100, { kind: 'vertical', a: V(pl.id, 1), b: M(ln.id) }))).toBe(8);
    expect(freedom(forced(linked, 100, { kind: 'fix', a: C(ar.id), p: { x: 0, y: 0 } }))).toBe(7);
    expect(constraintStatus(linked).constraints.get(99)).toBe('fine');
  });
});

describe('repeated and conflicting constraints', () => {
  it('a second width that says the same thing is the repeated one; a different width conflicts', () => {
    const { s, id } = plate();
    const once = dimension(s, V(id, 0), V(id, 1), 'horizontal');
    const twice = dimension(once, V(id, 3), V(id, 2), 'horizontal');
    const st = constraintStatus(twice.doc);
    const ids = [...st.constraints.keys()];
    expect(st.constraints.get(ids[ids.length - 2] as number)).toBe('fine');
    expect(st.constraints.get(ids[ids.length - 1] as number)).toBe('repeated');
    expect(st.repeated).toBe(1);
    expect(st.conflicts).toBe(0);
    expect(st.freedom).toBe(3);
    expect(constraintStatusLine(st)).toEqual({ text: '3 degrees of freedom left. 1 constraint repeats another', tone: 'free' });

    const fight = forced(once.doc, 500, { kind: 'distance', a: V(id, 3), b: V(id, 2), value: 90, axis: 'x' });
    const bad = constraintStatus(fight);
    expect(bad.constraints.get(500)).toBe('conflict');
    expect(bad.entities.get(id)).toBe('conflict');
    expect(constraintStatusLine(bad)).toEqual({ text: '1 constraint conflicts', tone: 'conflict' });
    const worse = forced(fight, 501, { kind: 'distance', a: V(id, 0), b: V(id, 3), value: 7, axis: 'y' });
    expect(constraintStatusLine(constraintStatus(worse))?.text).toBe('2 constraints conflict');
    const repeatedTwice = forced(twice.doc, 502, { kind: 'horizontal', a: V(id, 0), b: V(id, 1) });
    expect(constraintStatusLine(constraintStatus(repeatedTwice))?.text).toBe('3 degrees of freedom left. 2 constraints repeat others');
  });

  it('a constraint on missing geometry, or on no geometry at all, is reported and stays apart', () => {
    const { s, id } = add(createSession(newDocument()), segment(vec(0, 0), vec(1, 0)));
    const gone = constraintStatus(forced(s.doc, 99, { kind: 'length', target: 1234, value: 1 }));
    expect(gone.constraints.get(99)).toBe('conflict');
    expect(gone.entities.size).toBe(0);
    const wrongKind = constraintStatus(forced(s.doc, 99, { kind: 'radius', target: id, value: 1 }));
    expect(wrongKind.constraints.get(99)).toBe('conflict');
    expect(wrongKind.entities.get(id)).toBe('conflict');
    const nothing = constraintStatus(forced(s.doc, 99, { kind: 'distance', a: F(1, 1), b: F(1, 1), value: 0 }));
    expect(nothing.constraints.get(99)).toBe('repeated');
    expect(nothing.freedom).toBe(0);
  });

  it('a group too large to check is counted as not checked, and a conflict in it still shows', () => {
    let s = createSession(newDocument());
    const ids: number[] = [];
    const n = Math.floor(MAX_STATUS_UNKNOWNS / 4) + 1;
    for (let i = 0; i < n; i++) {
      const r = add(s, segment(vec(i, 0), vec(i + 1, 0)));
      s = r.s;
      ids.push(r.id);
    }
    let doc = s.doc;
    for (let i = 1; i < n; i++) doc = forced(doc, 10_000 + i, { kind: 'coincident', a: E(ids[i - 1] as number, 'end'), b: E(ids[i] as number, 'start') });
    const st = constraintStatus(doc);
    expect(st.unchecked).toBe(n);
    expect(st.freedom).toBe(0);
    expect(st.entities.get(ids[0] as number)).toBe('unchecked');
    expect(constraintStatusLine(st)).toEqual({ text: `Held where checked. ${n} objects not checked (too many linked constraints)`, tone: 'free' });
    const broken = constraintStatus(forced(doc, 20_000, { kind: 'length', target: ids[0] as number, value: 5 }));
    expect(broken.entities.get(ids[0] as number)).toBe('conflict');
    expect(broken.constraints.get(20_000)).toBe('conflict');
    expect(broken.constraints.get(10_001)).toBe('fine');
  });

  it('works on the current sheet only, never changes the document, and is worked out once', () => {
    const { s } = plate();
    const before = saveDocument(s.doc);
    const first = constraintStatus(s.doc);
    expect(constraintStatus(s.doc)).toBe(first);
    expect(saveDocument(s.doc)).toBe(before);
    const other = execute(s, 'sheet.add', { name: 'Sheet 2' } as never).session;
    const moved = execute(other, 'sheet.setCurrent', { name: 'Sheet 2' } as never).session;
    expect(constraintStatus(moved.doc).constraints.size).toBe(0);
  });
});

describe('the status line', () => {
  const base: ConstraintStatus = { freedom: 0, entities: new Map(), constraints: new Map([[1, 'fine']]), conflicts: 0, repeated: 0, unchecked: 0 };
  it('uses singular and plural words', () => {
    expect(constraintStatusLine({ ...base, freedom: 1 })?.text).toBe('1 degree of freedom left');
    expect(constraintStatusLine({ ...base, repeated: 1 })?.text).toBe('Fully held. 1 constraint repeats another');
    expect(constraintStatusLine({ ...base, freedom: 2, unchecked: 3 })?.text).toBe('2 degrees of freedom left. 3 objects not checked (too many linked constraints)');
  });
});
