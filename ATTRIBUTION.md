# Attribution

Every third-party file, dependency or asset that ships to users is listed here with its author,
source and licence.

## Policy

- Shipped code and assets must be under a permissive licence: MIT, ISC, BSD-2-Clause,
  BSD-3-Clause, Apache-2.0, 0BSD, Zlib, CC0-1.0, Unlicense, BlueOak-1.0.0, OFL-1.1 (fonts), or
  MPL-2.0 for libraries used unmodified (Pyodide, from Phase 8).
- No GPL, AGPL, LGPL, SSPL or non-commercial licences, in shipped code or in build tools.
- No Autodesk iconography, screenshots, fonts (including SHX), hatch-pattern files, linetype
  files, templates or presets. No ArtCraft or CADCraft names, logos or artwork.
- ArchiLite's icons, hatch patterns, linetypes, title blocks and sample drawings are original
  work, drawn or defined in code.
- `scripts/license-gate.mjs` enforces the licence rules in CI.

## Shipped third-party material

| Item | Author | Source | Licence | Notes |
|---|---|---|---|---|
| B612 typeface (regular and bold, Latin subset, WOFF2) | The B612 Project Authors | [polarsys/b612](https://github.com/polarsys/b612), packaged as `@fontsource/b612` 5.3.0 | SIL Open Font License 1.1 | The interface typeface, designed for aircraft cockpit displays. Licence text shipped at `/licenses/B612-OFL-1.1.txt`. Unmodified; not sold on its own. |
| Pyodide 0.29.5 (CPython in WebAssembly) | Pyodide contributors | [pyodide/pyodide](https://github.com/pyodide/pyodide), packaged as `pyodide` 0.29.5 | Mozilla Public License 2.0 | Loaded only when a Python script runs, from `/pyodide/` on this origin. Used unmodified. Licence text shipped at `/licenses/Pyodide-MPL-2.0.txt`. |
| cadkit-wasm 0.5.4 | TNYCL and cadkit contributors | [TNYCL/cadkit](https://github.com/TNYCL/cadkit), packaged as `cadkit-wasm` 0.5.4 | MIT OR Apache-2.0 | DWG decoder, loaded only when a DWG is opened, from `/cadkit/` on this origin. Used unmodified. Taken under MIT: text shipped at `/licenses/cadkit-MIT.txt`, notice at `/licenses/cadkit-NOTICE.txt`. |
| Python 3.13.2 and its standard library | Python Software Foundation and contributors | [python/cpython](https://github.com/python/cpython/tree/v3.13.2), compiled into `pyodide` 0.29.5 | Python Software Foundation License Version 2 | Inside `pyodide.asm.wasm` and `python_stdlib.zip`. Licence text shipped at `/licenses/Python-3.13.2.txt`, with the notices for libffi, zlib, expat, libmpdec and other code inside Python. |
| Emscripten 4.0.9 runtime, musl, LLVM runtime libraries, bzip2 1.0.6 | Their authors | Compiled into `pyodide` 0.29.5 | MIT or NCSA; MIT; Apache-2.0 with LLVM exception; bzip2 licence | Inside `pyodide.asm.wasm`. Texts shipped at `/licenses/Pyodide-0.29.5-libraries.txt`. |

ArchiLite's icons are original line drawings defined in `src/ui/dom.ts`.

## Licence texts

| File | Origin |
|---|---|
| `LICENSE-APACHE` | Standard text of the Apache License, Version 2.0 (Apache Software Foundation), without the appendix. |
| `LICENSE-MIT` | Standard text of the MIT License. |
| `public/licenses/B612-OFL-1.1.txt` | The B612 copyright notice and the SIL Open Font License 1.1, copied unchanged from `@fontsource/b612`. |
| `public/licenses/Pyodide-MPL-2.0.txt` | The Mozilla Public License, version 2.0, which governs Pyodide. |
| `public/licenses/cadkit-NOTICE.txt` | cadkit's NOTICE (copyright and licence choice), copied unchanged from `cadkit-wasm`. |
| `public/licenses/cadkit-MIT.txt` | cadkit 0.5.4's MIT licence, and that of ACadSharp, whose code part of it is ported from. Both copied unchanged. |
| `public/licenses/Python-3.13.2.txt` | `LICENSE`, and the part of `Doc/license.rst` on incorporated software, copied unchanged from Python 3.13.2. |
| `public/licenses/Pyodide-0.29.5-libraries.txt` | The licence files of Emscripten 4.0.9, musl, LLVM compiler-rt and bzip2, copied unchanged. |

A new Pyodide version needs new texts: `tests/unit/licence-texts.test.ts` fails until they match.
