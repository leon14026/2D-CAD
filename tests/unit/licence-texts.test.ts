import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The Python runtime is served from this site, so its licence texts are too (ATTRIBUTION.md). */
describe('licence texts for the Python runtime', () => {
  const json = (path: string) => JSON.parse(readFileSync(resolve(path), 'utf8'));
  const pyodide = json('node_modules/pyodide/package.json').version as string;
  const python = json('node_modules/pyodide/pyodide-lock.json').info.python as string;

  it.each([
    ['Pyodide', 'Pyodide-MPL-2.0.txt', 'Mozilla Public License Version 2.0'],
    ['Python', `Python-${python}.txt`, 'PYTHON SOFTWARE FOUNDATION LICENSE VERSION 2'],
    ['the libraries inside Pyodide', `Pyodide-${pyodide}-libraries.txt`, 'Emscripten authors'],
  ])('has the text for %s, for the version in use', (_name, file, words) => {
    const path = resolve('public/licenses', file);
    expect(existsSync(path), `missing ${path}; see ATTRIBUTION.md`).toBe(true);
    expect(readFileSync(path, 'utf8')).toContain(words);
    expect(readFileSync(resolve('ATTRIBUTION.md'), 'utf8')).toContain(file);
  });
});
