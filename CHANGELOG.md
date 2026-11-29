# Changelog

All notable changes to the PRO/II Language Server extension.

## [1.0.4] — 2026-11-29

### Fixed

- **`COMP(M)=` composition was dropped entirely.** `COMP` was not treated as a
  parameter keyword, so the composition list was discarded.
- **A continuation without a preceding comma ended the statement.**
  `PROP STRM=S1, TEMP=90, PRES=58      & $ note` has no comma before the
  marker, so every parameter after it was lost.
- **Composition lists split across `&` lines kept only their first pair.**
- **Bare `COMP= 1, 0.5 / 2, 0.5` lists** (no stream name) are now parsed,
  matching the manual's `COMP(M)= 1, value / 2, value / ..., NORMALIZE` form.

## [1.0.3] — 2026-11-29

### Fixed

- **COMPONENT DATA was truncated to 10 components.** The LIBID list stopped at
  the first `&` continuation when the line ended with a bare name
  (`.../10,NC4/&`), and at `BANK=` when that statement shared the line. U400
  now registers all **29** components instead of 10.
- **Component library IDs were off by one.** The leading number in
  `LIBID 1,H2O/2,H2` is the first component's ID, not a header, so `H2O` was
  recorded as libid 2.
- **`1,H2O` was not parsed.** The list uses `libid,NAME` as well as
  `NAME/libid`; only the latter was handled.

### Added

- **`invalid-component-index` diagnostic.** Component indices are checked
  against the number of components defined, covering `COMP=`, `COMP(M)=`,
  `CPCT(...)` and `CRATE(...)`. Values in scientific notation and trailing
  arithmetic multipliers are correctly ignored.

## [1.0.2] — 2026-11-29

### Fixed

- Stream properties were empty for most streams:
  - `TEMP=55` was parsed as a list rather than a number, so the value was
    discarded.
  - `RATE(W)=100` lost its basis qualifier and the whole parameter.
  - Continuation handlers did not skip trailing comments, so everything after
    the first `& $ comment` was lost.
  - `PROPERTY`, `TBP`, `SPGR`, `MW` and `LIGHTEND` were not recognised.
  - Assay statements were reported as duplicate definitions.

## [1.0.1] — 2026-11-29

### Changed

- `proii.format.convertTabsToSpacesOnSave` removed. Tabs are always expanded on
  save, because a tab is one character but occupies several columns and would
  shift every column after it.

## [1.0.0] — 2026-11-29

First release of the Language Server Protocol implementation.

### Language support

- Syntax highlighting for `.inp`, `.std`, `.out`, `.sdf`, `.p2i`
- Code snippets for FLASH, COLUMN, HX, PUMP, COMPRESSOR, REACTOR and more
- Semantic tokens for stream names, unit IDs and name descriptions

### Hover documentation

- Unit operations with types, required/optional parameters, examples and notes
- Thermodynamic methods with suited-for, range and when-to-avoid guidance
- Parameters with units, typical ranges and practical tips
- Product specifications including phase selectors and the rate/fraction family
- Streams with description, temperature, pressure, rate and phase
- Components with LIBID index and name

### Navigation

- Go-to-definition for streams, units and components
- Find all references
- Document highlight
- Rename with prepare support
- Document symbols (Outline)
- Workspace symbols across open documents

Context-aware symbol resolution: an identifier that is both a unit and a stream
resolves correctly depending on whether it appears at `UID=` or in a
`FEED` / `PROD` / `STRM=` position.

### Diagnostics

- `unknown-unit-operation`, `unknown-statement`
- `missing-required-parameter` with compound requirement support
- `undefined-stream`, `unused-stream`
- `duplicate-definition`, `duplicate-unit`
- `downstream-reference`
- `disconnected-flowsheet`, `unit-without-feed`, `unit-without-product`
- `unconsumed-product`, `missing-source`, `recycle-stream` (opt-in)

### Flowsheet analysis

- Connectivity via union-find over shared streams
- Recycle detection via Tarjan strongly-connected components
- Calculation blocks excluded from reported components but still connect units

### Editing

- Completion for keywords, snippets, sections, parameters, methods and stream
  names in stream positions
- Signature help for basis qualifiers (`RATE`, `PRES`, `TEMP`, `OVHD`, `COMP`,
  `CEFF`, `CPCT`, `SRXSTR`, and the rate/fraction family)
- Whitespace-only document formatting aligned to columns 3 / 5 / 15 / 43
- Folding ranges for sections, unit blocks, statements and comment banners
- Selection ranges: word → line → statement → unit → section → document
- Code lens for unit summaries and stream usage (off by default)
- Inlay hints for stream descriptions and unit types (off by default)
- 80-column limiter with quick fixes

### Parser

- Multi-stream `FEED` / `PRODUCT` lists, including `&` and `/&` continuations
- Phase selectors (`M=`, `V=`, `L=`, `W=`, `S=`) distinguished from stream names
- `PRODUCT OVHD(W)=SOVD` basis qualifiers
- `HOT` / `COLD` heat-exchanger side streams
- `CALC`, `CONTROLLER`, `PIPE`, `HCURVE` recognised as unit operations
- Section headers recognised only at column 0, so an indented `PRINT`
  sub-statement no longer truncates the UNIT OPERATIONS section
- NAME block terminates correctly, so `FORMAT` property lists are not
  registered as streams

### Known limitations

- `READ`, `OUTPUT` and `FORMAT` statements are skipped
- Rename and find-references are document-scoped
- Workspace symbols search open documents only
- No numeric range validation
- `UIDD=` style typos are swallowed as parameters rather than reported
