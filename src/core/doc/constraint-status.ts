/**
 * Constraint status (Phase 14): how much freedom the constrained geometry has left, which
 * objects are held, and which constraints repeat or fight others. Analysis only: it never
 * changes the document, and the solver in `constraints.ts` is unchanged.
 *
 * Method. Each constraint is one or two signed equations in the unknowns the solver moves:
 * line ends, polyline corners, circle and arc centres and radii. (Arc end angles and polyline
 * bulges are not unknowns, because the solver never moves them.) Derivatives are exact, by
 * forward differentiation. Geometry linked by constraints forms a group. A group's gradient
 * rows, each scaled to length 1, are taken in constraint id order and kept only if they add a
 * new direction (sparse elimination to reduced row echelon form). Unknowns minus rows kept is
 * the freedom left. An unknown is held when the rows kept pin it on its own; otherwise some
 * direction the constraints leave open moves it. The newer of two constraints that say the
 * same thing is the repeated one, as in SolidWorks.
 */
import { tolFor, type Arc, type Circle, type Segment, type Vec2 } from '../geom';
import { constraintEntityIds, residualOf, unmetConstraints, type Constraint, type ConstraintBody } from './constraints';
import type { Doc, Entity } from './model';
import { docEnv, resolveRef, type NoteEnv, type PointRef } from './notes';
import { onCurrentSheet } from './sheets';

/** A group with more unknowns than this is not analysed, so an edit stays fast. */
export const MAX_STATUS_UNKNOWNS = 400;

/** How held a constrained object is. Objects without constraints are not listed. */
export type HoldState = 'free' | 'held' | 'conflict' | 'unchecked';

/** `repeated`: adds nothing the older constraints do not already hold. `conflict`: not met. */
export type ConstraintState = 'fine' | 'repeated' | 'conflict';

export interface ConstraintStatus {
  /** Degrees of freedom left in the constrained geometry that was checked. */
  readonly freedom: number;
  readonly entities: ReadonlyMap<number, HoldState>;
  readonly constraints: ReadonlyMap<number, ConstraintState>;
  readonly conflicts: number;
  readonly repeated: number;
  /** Constrained objects in groups too large to check. */
  readonly unchecked: number;
}

const TOL = tolFor(1);

// ---------------------------------------------------------------------------------------------
// Numbers that carry their derivatives (forward differentiation).

type Grad = ReadonlyMap<number, number>;

interface Num {
  readonly v: number;
  readonly g: Grad;
}

interface P {
  readonly x: Num;
  readonly y: Num;
}

const NO_GRAD: Grad = new Map();

function lit(v: number): Num {
  return { v, g: NO_GRAD };
}

function mix(v: number, a: Num, ka: number, b: Num, kb: number): Num {
  const g = new Map<number, number>();
  for (const [i, d] of a.g) g.set(i, d * ka);
  for (const [i, d] of b.g) g.set(i, (g.get(i) ?? 0) + d * kb);
  return { v, g };
}

const ZERO = lit(0);
const plus = (a: Num, b: Num): Num => mix(a.v + b.v, a, 1, b, 1);
const minus = (a: Num, b: Num): Num => mix(a.v - b.v, a, 1, b, -1);
const times = (a: Num, b: Num): Num => mix(a.v * b.v, a, b.v, b, a.v);
const scale = (a: Num, k: number): Num => mix(a.v * k, a, k, ZERO, 0);
const quotient = (a: Num, b: Num): Num => mix(a.v / b.v, a, 1 / b.v, b, -a.v / (b.v * b.v));
/** The number made non-negative: its sign at this point is kept for the derivative. */
const magnitude = (a: Num): Num => (a.v < 0 ? scale(a, -1) : a);

function hypot(x: Num, y: Num): Num {
  const h = Math.hypot(x.v, y.v);
  const k = h === 0 ? 0 : 1 / h;
  return mix(h, x, x.v * k, y, y.v * k);
}

function atan2(y: Num, x: Num): Num {
  const r2 = x.v * x.v + y.v * y.v;
  const k = r2 === 0 ? 0 : 1 / r2;
  return mix(Math.atan2(y.v, x.v), y, x.v * k, x, -y.v * k);
}

// ---------------------------------------------------------------------------------------------
// Unknowns and the geometry built from them.

class Unknowns {
  private readonly index = new Map<string, number>();
  /** Entity id of each unknown. */
  readonly owner: number[] = [];

  constructor(entities: readonly Entity[]) {
    for (const e of entities) {
      const g = e.geom;
      const slots = g.kind === 'segment' ? ['s', 'e'] : g.kind === 'polyline' ? g.vertices.map((_, i) => `v${i}`) : ['c'];
      for (const s of slots) {
        this.add(e.id, `${s}.x`);
        this.add(e.id, `${s}.y`);
      }
      if (g.kind === 'circle' || g.kind === 'arc') this.add(e.id, 'r');
    }
  }

  get size(): number {
    return this.owner.length;
  }

  private add(id: number, slot: string): void {
    this.index.set(`${id}:${slot}`, this.owner.length);
    this.owner.push(id);
  }

  num(id: number, slot: string, v: number): Num {
    return { v, g: new Map([[this.index.get(`${id}:${slot}`) as number, 1]]) };
  }

  point(id: number, slot: string, p: Vec2): P {
    return { x: this.num(id, `${slot}.x`, p.x), y: this.num(id, `${slot}.y`, p.y) };
  }
}

type Line = readonly [P, P];

interface Round {
  readonly c: P;
  readonly r: Num;
}

function geomOf(env: NoteEnv, id: number): Entity['geom'] {
  return (env.entity(id) as Entity).geom;
}

function lineOf(u: Unknowns, env: NoteEnv, id: number): Line {
  const g = geomOf(env, id) as Segment;
  return [u.point(id, 's', g.start), u.point(id, 'e', g.end)];
}

function roundOf(u: Unknowns, env: NoteEnv, id: number): Round {
  const g = geomOf(env, id) as Circle | Arc;
  return { c: u.point(id, 'c', g.center), r: u.num(id, 'r', g.radius) };
}

function pointOf(u: Unknowns, env: NoteEnv, ref: PointRef): P {
  const at = resolveRef(env, ref);
  if (ref.kind === 'free') return { x: lit(at.x), y: lit(at.y) };
  const g = geomOf(env, ref.id);
  if (g.kind === 'segment') {
    if (ref.kind !== 'mid') return u.point(ref.id, ref.kind === 'end' && ref.end === 'end' ? 'e' : 's', at);
    const [s, e] = lineOf(u, env, ref.id);
    return { x: scale(plus(s.x, e.x), 0.5), y: scale(plus(s.y, e.y), 0.5) };
  }
  if (g.kind === 'polyline') {
    const index = ref.kind === 'vertex' ? ref.index : ref.kind === 'end' && ref.end === 'end' ? g.vertices.length - 1 : 0;
    return u.point(ref.id, `v${index}`, at);
  }
  const round = roundOf(u, env, ref.id);
  if (ref.kind === 'center') return round.c;
  // The end or middle of an arc: the centre plus the radius along an angle the solver keeps.
  const a = g as Arc;
  const t = ref.kind === 'mid' ? a.start + a.sweep / 2 : ref.kind === 'end' && ref.end === 'end' ? a.start + a.sweep : a.start;
  return { x: plus(round.c.x, scale(round.r, Math.cos(t))), y: plus(round.c.y, scale(round.r, Math.sin(t))) };
}

function along(line: Line): P {
  return { x: minus(line[1].x, line[0].x), y: minus(line[1].y, line[0].y) };
}

function lengthOf(line: Line): Num {
  const d = along(line);
  return hypot(d.x, d.y);
}

/** The constraint's equations, each zero when it is met. The body must be valid here. */
function equations(u: Unknowns, env: NoteEnv, b: ConstraintBody): Num[] {
  const pt = (ref: PointRef) => pointOf(u, env, ref);
  switch (b.kind) {
    case 'coincident': {
      const [a, c] = [pt(b.a), pt(b.b)];
      return [minus(a.x, c.x), minus(a.y, c.y)];
    }
    case 'horizontal':
      return [minus(pt(b.a).y, pt(b.b).y)];
    case 'vertical':
      return [minus(pt(b.a).x, pt(b.b).x)];
    case 'distance': {
      const [a, c] = [pt(b.a), pt(b.b)];
      const dx = minus(c.x, a.x);
      const dy = minus(c.y, a.y);
      const span = b.axis === 'x' ? magnitude(dx) : b.axis === 'y' ? magnitude(dy) : hypot(dx, dy);
      return [minus(span, lit(b.value))];
    }
    case 'fix': {
      const a = pt(b.a);
      return [minus(a.x, lit(b.p.x)), minus(a.y, lit(b.p.y))];
    }
    case 'midpoint': {
      const a = pt(b.a);
      const [s, e] = lineOf(u, env, b.of);
      return [minus(a.x, scale(plus(s.x, e.x), 0.5)), minus(a.y, scale(plus(s.y, e.y), 0.5))];
    }
    case 'parallel':
    case 'perpendicular':
    case 'angle': {
      const la = lineOf(u, env, b.a);
      const lb = lineOf(u, env, b.b);
      const da = along(la);
      const db = along(lb);
      const cross = minus(times(da.x, db.y), times(da.y, db.x));
      const dot = plus(times(da.x, db.x), times(da.y, db.y));
      if (b.kind === 'angle') return [minus(atan2(magnitude(cross), dot), lit(b.value))];
      return [quotient(b.kind === 'parallel' ? cross : dot, times(lengthOf(la), lengthOf(lb)))];
    }
    case 'equal':
      return [minus(lengthOf(lineOf(u, env, b.a)), lengthOf(lineOf(u, env, b.b)))];
    case 'concentric': {
      const [a, c] = [roundOf(u, env, b.a).c, roundOf(u, env, b.b).c];
      return [minus(a.x, c.x), minus(a.y, c.y)];
    }
    case 'tangent':
      return [tangent(u, env, b.a, b.b)];
    case 'radius':
      return [minus(roundOf(u, env, b.target).r, lit(b.value))];
    case 'length':
      return [minus(lengthOf(lineOf(u, env, b.target)), lit(b.value))];
  }
}

function isRound(env: NoteEnv, id: number): boolean {
  const k = geomOf(env, id).kind;
  return k === 'circle' || k === 'arc';
}

function tangent(u: Unknowns, env: NoteEnv, a: number, b: number): Num {
  if (isRound(env, a) && isRound(env, b)) {
    const A = roundOf(u, env, a);
    const B = roundOf(u, env, b);
    const d = hypot(minus(A.c.x, B.c.x), minus(A.c.y, B.c.y));
    const outside = Math.abs(d.v - (A.r.v + B.r.v)) <= Math.abs(d.v - Math.abs(A.r.v - B.r.v));
    return minus(d, outside ? plus(A.r, B.r) : magnitude(minus(A.r, B.r)));
  }
  const [round, line] = isRound(env, a) ? [roundOf(u, env, a), lineOf(u, env, b)] : [roundOf(u, env, b), lineOf(u, env, a)];
  const d = along(line);
  const cross = minus(times(d.x, minus(round.c.y, line[0].y)), times(d.y, minus(round.c.x, line[0].x)));
  return minus(magnitude(quotient(cross, lengthOf(line))), round.r);
}

// ---------------------------------------------------------------------------------------------
// Rank and freedom: sparse rows kept in reduced row echelon form.

type Row = Map<number, number>;

function norm(row: Row): number {
  let s = 0;
  for (const d of row.values()) s += d * d;
  return Math.sqrt(s);
}

/** target += k × source, dropping entries that come out exactly zero. */
function addScaled(target: Row, k: number, source: Row): void {
  for (const [c, d] of source) {
    const v = (target.get(c) ?? 0) + k * d;
    if (v === 0) target.delete(c);
    else target.set(c, v);
  }
}

/**
 * The rows kept so far, in reduced row echelon form: each row has a pivot unknown with value 1
 * that no other row has. A new row first loses its part along the rows kept; if what is left
 * is longer than TOL it is kept, pivoting on its largest entry.
 */
class Rows {
  private readonly rows: Row[] = [];
  private readonly pivots: number[] = [];
  private readonly pivotOf = new Map<number, number>();

  get count(): number {
    return this.rows.length;
  }

  keep(g: Grad): boolean {
    const row: Row = new Map();
    for (const [c, d] of g) if (d !== 0) row.set(c, d);
    const n0 = norm(row);
    if (n0 === 0) return false;
    for (const [c, d] of row) row.set(c, d / n0);
    for (const c of [...row.keys()]) {
      const j = this.pivotOf.get(c);
      if (j === undefined) continue;
      addScaled(row, -(row.get(c) ?? 0), this.rows[j] as Row);
      row.delete(c);
    }
    if (norm(row) <= TOL) return false;
    let pivot = -1;
    let best = 0;
    for (const [c, d] of row) {
      if (Math.abs(d) > best) {
        best = Math.abs(d);
        pivot = c;
      }
    }
    const k = row.get(pivot) as number;
    for (const [c, d] of row) row.set(c, d / k);
    row.set(pivot, 1);
    for (const other of this.rows) {
      const f = other.get(pivot);
      if (f === undefined) continue;
      addScaled(other, -f, row);
      other.delete(pivot);
    }
    this.pivotOf.set(pivot, this.rows.length);
    this.pivots.push(pivot);
    this.rows.push(row);
    return true;
  }

  /**
   * The unknowns the rows hold: a pivot whose row has nothing else on it (within TOL). Any other
   * unknown has a direction the constraints leave open.
   */
  held(): Set<number> {
    const out = new Set<number>();
    this.rows.forEach((row, j) => {
      const p = this.pivots[j] as number;
      let rest = 0;
      for (const [c, d] of row) if (c !== p) rest += d * d;
      if (Math.sqrt(rest) <= TOL) out.add(p);
    });
    return out;
  }
}

// ---------------------------------------------------------------------------------------------
// The analysis.

interface Group {
  readonly entities: Entity[];
  readonly constraints: Constraint[];
}

function groupsOf(doc: Doc, list: readonly Constraint[]): Group[] {
  const parent = new Map<number, number>();
  const root = (x: number): number => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r) as number;
    return r;
  };
  const idsOf = (c: Constraint) => constraintEntityIds(c).filter((id) => doc.entities.has(id));
  for (const c of list) {
    const ids = idsOf(c);
    for (const id of ids) if (!parent.has(id)) parent.set(id, id);
    for (let i = 1; i < ids.length; i++) parent.set(root(ids[i] as number), root(ids[0] as number));
  }
  const groups = new Map<number, Group>();
  const groupOf = (key: number): Group => {
    let g = groups.get(key);
    if (!g) {
      g = { entities: [], constraints: [] };
      groups.set(key, g);
    }
    return g;
  };
  for (const id of [...parent.keys()].sort((a, b) => a - b)) groupOf(root(id)).entities.push(doc.entities.get(id) as Entity);
  // A constraint that holds no existing entity gets a group of its own (no unknowns).
  for (const c of list) {
    const ids = idsOf(c);
    groupOf(ids.length > 0 ? root(ids[0] as number) : -c.id).constraints.push(c);
  }
  return [...groups.values()];
}

function analyse(doc: Doc): ConstraintStatus {
  const env = docEnv(doc);
  const list = [...doc.constraints.values()].filter((c) => onCurrentSheet(doc, c)).sort((a, b) => a.id - b.id);
  const unmet = new Set(unmetConstraints(doc).map((x) => x.id));
  const entities = new Map<number, HoldState>();
  const constraints = new Map<number, ConstraintState>();
  let freedom = 0;
  let unchecked = 0;

  for (const group of groupsOf(doc, list)) {
    const u = new Unknowns(group.entities);
    const touched = new Set<number>();
    for (const c of group.constraints) if (unmet.has(c.id)) for (const id of constraintEntityIds(c)) touched.add(id);

    if (u.size > MAX_STATUS_UNKNOWNS) {
      for (const c of group.constraints) constraints.set(c.id, unmet.has(c.id) ? 'conflict' : 'fine');
      for (const e of group.entities) entities.set(e.id, touched.has(e.id) ? 'conflict' : 'unchecked');
      unchecked += group.entities.length;
      continue;
    }

    const rows = new Rows();
    for (const c of group.constraints) {
      let eqs: Num[] = [];
      try {
        residualOf(env, c.body);
        eqs = equations(u, env, c.body);
      } catch {
        // Geometry that cannot take this constraint: it is not met, so it shows as a conflict.
      }
      let adds = eqs.length > 0;
      for (const eq of eqs) if (!rows.keep(eq.g)) adds = false;
      constraints.set(c.id, unmet.has(c.id) ? 'conflict' : adds ? 'fine' : 'repeated');
    }
    freedom += u.size - rows.count;

    const held = rows.held();
    const free = new Set<number>();
    for (let i = 0; i < u.size; i++) if (!held.has(i)) free.add(u.owner[i] as number);
    for (const e of group.entities) entities.set(e.id, touched.has(e.id) ? 'conflict' : free.has(e.id) ? 'free' : 'held');
  }

  let conflicts = 0;
  let repeated = 0;
  for (const s of constraints.values()) {
    if (s === 'conflict') conflicts += 1;
    if (s === 'repeated') repeated += 1;
  }
  return { freedom, entities, constraints, conflicts, repeated, unchecked };
}

const CACHE = new WeakMap<Doc, ConstraintStatus>();

/** The status of the constraints on the current sheet. Worked out once per document. */
export function constraintStatus(doc: Doc): ConstraintStatus {
  const known = CACHE.get(doc);
  if (known) return known;
  const s = analyse(doc);
  CACHE.set(doc, s);
  return s;
}

export type StatusTone = 'held' | 'free' | 'conflict';

/** One line for the status bar, or null when the sheet has no constraints. */
export function constraintStatusLine(s: ConstraintStatus): { readonly text: string; readonly tone: StatusTone } | null {
  if (s.constraints.size === 0) return null;
  const parts: string[] = [];
  let tone: StatusTone;
  if (s.conflicts > 0) {
    parts.push(s.conflicts === 1 ? '1 constraint conflicts' : `${s.conflicts} constraints conflict`);
    tone = 'conflict';
  } else if (s.freedom > 0) {
    parts.push(s.freedom === 1 ? '1 degree of freedom left' : `${s.freedom} degrees of freedom left`);
    tone = 'free';
  } else {
    parts.push(s.unchecked > 0 ? 'Held where checked' : 'Fully held');
    tone = s.unchecked > 0 ? 'free' : 'held';
  }
  if (s.repeated > 0) parts.push(s.repeated === 1 ? '1 constraint repeats another' : `${s.repeated} constraints repeat others`);
  if (s.unchecked > 0) parts.push(`${s.unchecked} objects not checked (too many linked constraints)`);
  return { text: parts.join('. '), tone };
}
