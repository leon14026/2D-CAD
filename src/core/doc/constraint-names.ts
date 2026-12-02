/**
 * Plain-words names for constraints, the list of them on a sheet, and the fixes on offer for
 * ones that repeat another or conflict. Nothing here changes a document.
 */
import { radToDeg } from '../geom';
import type { Constraint } from './constraints';
import type { Entity, Doc } from './model';
import type { Note, PointRef } from './notes';

/** Where names are looked up: a document, or a draft in the middle of a command. */
export interface NameSource {
  entity(id: number): Entity | undefined;
  note(id: number): Note | undefined;
}

export function docNames(doc: Doc): NameSource {
  return { entity: (id) => doc.entities.get(id), note: (id) => doc.notes.get(id) };
}

const sourceOf = (src: NameSource | Doc): NameSource => ('entity' in src ? src : docNames(src));

/** A number as a person would write it: at most 3 decimals, no trailing zeros, never "-0". */
function num(value: number): string {
  return String(Number(value.toFixed(3)));
}

/** "line 3", "circle 4": what an object is and the id shown in the selection panel. */
export function entityName(src: NameSource | Doc, id: number): string {
  const e = sourceOf(src).entity(id);
  if (!e) return 'a deleted object';
  switch (e.geom.kind) {
    case 'segment':
      return `line ${id}`;
    case 'circle':
      return `circle ${id}`;
    case 'arc':
      return `arc ${id}`;
    case 'polyline':
      return `polyline ${id}`;
  }
}

/** "line 3 start", "the centre of circle 4": a point a constraint holds. */
export function pointName(src: NameSource | Doc, ref: PointRef): string {
  const doc = sourceOf(src);
  switch (ref.kind) {
    case 'free':
      return `the point ${num(ref.p.x)}, ${num(ref.p.y)}`;
    case 'end':
      return `${entityName(doc, ref.id)} ${ref.end}`;
    case 'vertex':
      return `${entityName(doc, ref.id)} corner ${ref.index + 1}`;
    case 'mid':
      return `the middle of ${entityName(doc, ref.id)}`;
    case 'center':
      return `the centre of ${entityName(doc, ref.id)}`;
  }
}

/** Two points as one phrase. The two ends of one line read as that line. */
function pairName(doc: NameSource, a: PointRef, b: PointRef, joiner: string): string {
  if (a.kind === 'end' && b.kind === 'end' && a.id === b.id && a.end !== b.end) return entityName(doc, a.id);
  if (a.kind === 'vertex' && b.kind === 'vertex' && a.id === b.id) {
    const lo = Math.min(a.index, b.index) + 1;
    const hi = Math.max(a.index, b.index) + 1;
    return `${entityName(doc, a.id)} corners ${lo} and ${hi}`;
  }
  return `${pointName(doc, a)} ${joiner} ${pointName(doc, b)}`;
}

/** What a constraint is and what it holds, such as "Horizontal: line 3". Never a bare number. */
export function constraintName(src: NameSource | Doc, c: Constraint): string {
  const doc = sourceOf(src);
  const b = c.body;
  const two = (x: number, y: number) => `${entityName(doc, x)} and ${entityName(doc, y)}`;
  const note = c.note !== undefined ? doc.note(c.note) : undefined;
  switch (b.kind) {
    case 'coincident':
      return `Coincident: ${pointName(doc, b.a)} and ${pointName(doc, b.b)}`;
    case 'horizontal':
      return `Horizontal: ${pairName(doc, b.a, b.b, 'and')}`;
    case 'vertical':
      return `Vertical: ${pairName(doc, b.a, b.b, 'and')}`;
    case 'distance': {
      const word = b.axis === 'x' ? 'Horizontal distance' : b.axis === 'y' ? 'Vertical distance' : 'Distance';
      return `${word} ${num(b.value)}: ${pairName(doc, b.a, b.b, 'to')}`;
    }
    case 'fix':
      return `Fixed at ${num(b.p.x)}, ${num(b.p.y)}: ${pointName(doc, b.a)}`;
    case 'midpoint':
      return `Midpoint: ${pointName(doc, b.a)} at the middle of ${entityName(doc, b.of)}`;
    case 'parallel':
      return `Parallel: ${two(b.a, b.b)}`;
    case 'perpendicular':
      return `Perpendicular: ${two(b.a, b.b)}`;
    case 'equal':
      return `Equal length: ${two(b.a, b.b)}`;
    case 'concentric':
      return `Concentric: ${two(b.a, b.b)}`;
    case 'tangent':
      return `Tangent: ${two(b.a, b.b)}`;
    case 'radius':
      return note?.body.kind === 'diameter'
        ? `Diameter ${num(b.value * 2)}: ${entityName(doc, b.target)}`
        : `Radius ${num(b.value)}: ${entityName(doc, b.target)}`;
    case 'length':
      return `Length ${num(b.value)}: ${entityName(doc, b.target)}`;
    case 'angle':
      return `Angle ${num(radToDeg(b.value))}°: ${two(b.a, b.b)}`;
  }
}

