# DWG fixtures (Phase 10)

Two DWG files of the four shapes in `shapes.ts`, written by another program and then
committed. CI only reads them; it does not install a DWG writer.

Geometry (millimetres, y up):

- Line from (0, 0) to (100, 0).
- Circle centre (50, 40), radius 10.
- Arc centre (0, 0), radius 20, start 0, sweep π/2 (ends at (0, 20)).
- Closed polyline (0, 0) → (30, 0) bulge 1 → (30, 20) → (0, 20).

Versions:

- `shapes-ac1015.dwg` — AC1015 (2000).
- `shapes-ac1027.dwg` — AC1027 (2013).

## Where they came from

Both were written from an empty document by `make-fixtures.cs` with
[ACadSharp](https://github.com/DomCR/ACadSharp) (MIT, Copyright (c) 2021 Albert Domenech),
commit `7a10fa3516e88af79794a40c11a3e02b3eb7f549`, on 26 December 2026. No drawing by anyone
else was used as a starting point, so the files are ArchiLite's own, under its licence.
ACadSharp is not a dependency of this repository and is not shipped.

Never commit a DWG saved from, or built on, someone else's drawing: a DWG carries the rest of
that file with it. `tests/unit/io/dwg.test.ts` refuses a fixture that names Autodesk software.

## To rebuild (not part of `npm run ci`)

Needs the .NET SDK 9 or newer.

1. Make a console project that references ACadSharp, with `make-fixtures.cs` as its program.
2. Run it with the two output paths: `dotnet run -- shapes-ac1015.dwg shapes-ac1027.dwg`.
3. Run `npx vitest run tests/unit/io/dwg.test.ts`. The import has to match `shapes.ts` to
   1e-6 mm.
