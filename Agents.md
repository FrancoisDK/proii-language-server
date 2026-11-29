# Agents.md — PRO/II Syntax Highlighting Review Anchor

## Objective
Review `D:\Simulations\U400\U400.inp` syntax highlighting behavior against expected PRO/II grammar and semantic-token behavior.

## Expected behavior
1. Stream names in stream contexts (`FEED`, `PROD`/`PRODUCT`, `STRM=...`) should be semantically highlighted.
2. Unit IDs should only be treated as unit IDs at `UID=...` positions.
3. If a symbol exists as both stream and unit (e.g. `TGAS`, `HPMO`), context decides behavior:
   - `UID=TGAS` → unit
   - `FEED TGAS`, `STRM=TGAS`, `PRODUCT M=TGAS` → stream
4. Inline comments (`$`, `%`, `/*`) must own the rest of the line.

## Current evidence snapshot
- Parsed `U400.inp` with server parser + symbol table (latest cycle):
  - streams: 105
  - single-letter false streams (`M`, `V`, `L`, `W`, `S`, `D`, `B`): none
  - sample stream symbols:
    - `MRXP` references: 2 (defined at line 361)
    - `R2IN` references: 1 (defined at line 200)
    - `HPMO` references: 3 (defined at line 394)
- Selector handling fix validated:
  - `PROD M=MRXP` registers stream `MRXP`, not selector `M`
  - `PRODUCT V=TGAS, L=LIQ1` registers `TGAS`/`LIQ1`, not `V`/`L`
- EQUIREACTOR support validated:
  - `EQUIREACTOR` and `EQUREACTOR` both recognized as unit operations
  - Hover/docs/completions now include `EQUIREACTOR` using the equilibrium reactor dataset
- Numeric highlighting consistency (root cause + fix):
  - `#result-statement` was a global pattern matching ANY line starting with `digits,`,
    so numeric continuation lines (`1,15,1 / 17,999,1`) were scoped as RESULT
    descriptions (orange string) instead of `constant.numeric`.
  - Fixed with a `(?=[A-Za-z])` lookahead so only real RESULT description lines match.
  - Verified with a real TextMate tokenizer over all of `U400.inp`:
    856 standalone numeric values, 0 mis-scoped (remaining 6 are digits inside
    NAME descriptions such as `MIXER #1`, which is correct).
- Grammar regression tests added: `server/src/test/grammar.test.ts`
  - Uses `vscode-textmate` + `vscode-oniguruma` to tokenize real source.
  - Covers numeric consistency, comment ownership, and unit-op scoping.
  - Run with: `cd server && npm run test:jest -- src/test/grammar.test.ts`
- Phase selector hover added: `server/src/phaseHoverProvider.ts`
  - `M=` / `V=` / `L=` (also `W=`, `S=`) inside a PRODUCT/PROD specification.
  - Text: "Defined phases are mixed (`M`), vapor only (`V`), or liquid only (`L`)."
  - Selectors always belong to a PRODUCT/PROD statement, so the provider walks
    continuation markers (`&`, `/&`) backwards to find the owning statement and
    only fires for product statements (PROD, PRODUCT, OVHD, BTMS, FOVHD, ...).
  - Deliberately does NOT fire for basis qualifiers (`RATE(M)`, `FOVHD(M)`) or
    for `HOT`/`COLD` heat-exchanger stream assignments.
  - Verified on U400: 52 selectors fire, 12 correctly ignored (5 commented-out,
    1 source typo `PRODOCT`, 6 HOT/COLD assignments).
- Product/rate/fraction parameter hovers added to `server/src/data/parameters.ts`:
  - `DT` Temperature increase, `DTBB` Temperature below bubble point,
    `DTAD` Temperature above dew point, `DP` Pressure drop,
    `FACTOR` Feed co-factor, `DUTY` Net Enthalpy Increase,
    `FOVHD` Fraction overhead, `FBTMS` Fraction bottoms, `FPROD` Fraction product,
    `RBTMS` Rate Bottoms, `RPROD` Rate product,
    `XOVHD` Composition overhead, `XBTMS` Composition bottoms, `XPROD` Composition product.
  - All 14 added to the `#parameters` alternation in BOTH grammars so they scope
    as `variable.parameter.proii` instead of being colored as streams.
  - All 14 added to `PROII_KEYWORDS` in `streamTokenProvider.ts` so semantic
    tokens never treat them as stream names.
  - Tests: `server/src/test/productParameters.test.ts` (32 cases).
- Diagnostics and completion added (validator + completion provider):
  - `undefined-stream` — a stream used in FEED/PROD/STRM but never declared in
    NAME or STREAM DATA. Reported at the first usage site.
  - `unknown-statement` — a misspelled statement keyword inside UNIT OPERATIONS
    (e.g. `PRODOCT` instead of `PRODUCT`). Only fires when the line has the
    shape `<keyword> <param>=`, so continuation lines and arithmetic are ignored.
  - `unknown-unit-operation` — a unit-op keyword not present in the
    `UNIT_OPERATIONS` dataset.
  - Stream-name completion in `FEED` / `PROD` / `PRODUCT` / `STRM=` / `REFS=`
    positions, sourced from the document symbol table and excluding names
    already used on the line.
  - Tests: `server/src/test/diagnostics.test.ts` (13 cases).
- Parser bugs fixed while implementing the above:
  - `FEED A, B, C` only registered `A`; the list loop now consumes every name.
  - FEED/PROD lists split across `&` continuation lines now parse fully
    (U400 line 368 `FEED FOSE, & UCOE, & EX70` previously yielded 1 feed, now 3).
  - A decimal in a FEED list (`FEED FOSL,1.0`) is a rate, not a stream name.
  - `PROP STRM=FOSF` / `COMP STRM=FOSF` took `STRM` as the stream name,
    producing 16 bogus duplicate-definition diagnostics on U400 (now 0).
  - `COMP(M)=` and `COMP= &` are composition parameters, not new stream
    statements.
  - U400 now validates with 0 false positives (71 unused-stream, 1
    downstream-reference).
- PRODUCT statement hover added (`parameters.ts` + `keywordDocs.ts`):
  - `PRODUCT` was missing entirely — only `PROD` existed.
  - Documents phase selectors (M/V/L/W/S), the advisory nature of the declared
    phase, and the per-unit-operation rules (FLASH V=/L=, SPLITTER same phase,
    COLUMN OVHD/BTMS/LDRAW/VDRAW with basis + estimated rate).
  - `OVHD` and `BTMS` added as column product statements.
  - Tests: 5 new cases in `productParameters.test.ts` (37 total).
- Document highlight + rename added (`server.ts`):
  - `documentHighlightProvider` — highlights every occurrence of the symbol
    under the cursor (declaration as Write, usages as Read).
  - `renameProvider` with `prepareProvider` — renames streams, units and
    components across the document. Keywords and phase selectors are rejected.
  - Both use a new `resolveSymbolAt()` helper that resolves overlap symbols by
    context: `UID=NAME` → unit, `FEED`/`PROD`/`STRM=` → stream.
  - This also fixed go-to-definition and find-references, which previously used
    the merged symbol map and therefore returned only 1 occurrence for overlap
    identifiers such as `HPMO`, `TGAS`, `MRXP` (now 3 each).
  - Tests: `server/src/test/highlightRename.test.ts` (6 cases).
- Document formatting added (`server/src/formatter.ts`):
  - `documentFormattingProvider` is now enabled (was `false`).
  - Aligns unit-op keywords to column 3, parameters to column 5, values to
    column 15 and trailing `$` comments to column 43 — the conventions measured
    from U400 (69 unit keywords at col 3, 326 params at col 5, 438 values at
    col 15, 252 comments at col 43).
  - Whitespace-only: never changes code or comment text.
  - Continuation lines (`&` / `/&`) keep their own indentation.
  - `KEYWORD=value` stays compact; only the indent is normalised.
  - Only the UNIT OPERATIONS section is aligned, matching the setting's intent.
  - Idempotent — a second pass produces zero edits.
  - New settings: `proii.format.valueColumn`, `proii.format.commentColumn`,
    `proii.format.alignComments`.
  - `alignColumnsOnSave` now actually runs the formatter via
    `vscode.executeFormatDocumentProvider`.
  - Tests: `server/src/test/formatter.test.ts` (11 cases).
- Required-parameter validation added (`validator.ts`):
  - `missing-required-parameter` — compares each unit operation's statements
    against `UNIT_OPERATIONS[...].parameters.required`.
  - Handles compound requirements (`"PRESSURE or PSPEC"` = either satisfies).
  - `PRODUCT` is satisfied by `PROD`, `OVHD` or `BTMS`; `PRESSURE` by `PRES`.
  - `UID`/`NAME` are detected on the unit-operation line itself
    (`MIXER UID=TGAS, NAME=...`), not only as separate statements.
  - Flash types (`ISOT`, `ADIA`, `BUBL`, `DEW`, `ISEN`) and `SPEC`/`COMP` are
    excluded from the unit-operation keyword set so they are not validated as
    units.
  - Blocks are reconstructed from document text because the AST `endLine`
    stops at the first non-FEED/PROD line.
  - U400 validates with 0 false positives (71 unused-stream, 1
    downstream-reference).
  - Tests: 10 new cases in `diagnostics.test.ts` (23 total).
- Workspace symbols added (`server.ts`):
  - `workspaceSymbolProvider` is now enabled (was `false`).
  - Cross-file `Ctrl+T` search over every open document's symbol table.
  - Case-insensitive substring match, with prefix matches ranked first.
  - Overlap identifiers (`TGAS`, `HPMO`) appear once per kind (unit + stream).
  - Detail column shows the unit type, component name, or stream description.
  - U400: 133 symbols (102 streams, 21 units, 10 components).
  - Tests: `server/src/test/workspaceSymbols.test.ts` (10 cases).
- Code lens added (`server/src/codeLensProvider.ts`):
  - Unit operations show `TYPE · N feeds · M products` above the unit line.
  - Stream declarations show `N uses · DESCRIPTION`.
  - Counts come from the AST (`feedStreams`/`productStreams`) because unit
    symbols only carry a `definition` reference — the feed/product contexts
    live on the stream symbols.
  - Informational only (empty command id), so lenses never modify the file.
  - U400: 52 lenses (21 unit, 31 stream).
  - Tests: `server/src/test/codeLens.test.ts` (10 cases).
- Flowsheet graph added (`server/src/flowsheetGraph.ts`):
  - `buildFlowsheetGraph` — unit → feeds/products, plus stream → producers/consumers.
  - `findConnectedComponents` — union-find over shared streams. Calculation
    blocks (`STCALC`, `CALCULATOR`, `CALC`) are excluded because they have no
    process connections by design.
  - `findRecycleStreams` — Tarjan SCC. A stream is a recycle only when its
    producer and consumer share a strongly-connected component, i.e. the stream
    lies on a cycle. The earlier "consumer can reach producer" test reported
    every stream in a large connected flowsheet.
  - `analyseFlowsheet(ast, options)` — issue codes:
    `disconnected-flowsheet`, `unit-without-feed`, `unit-without-product`,
    `unconsumed-product`, `missing-source`, `recycle-stream`.
  - Stream-level checks are opt-in: final products are legitimately unconsumed,
    fresh feeds legitimately unproduced, and tear streams are normal.
  - Wired into `Validator.validate()` via `validateFlowsheet()`.
  - Settings: `proii.validation.checkFlowsheet` (default `true`),
    `checkUnconsumedProducts`, `checkMissingSources`, `checkRecycles`
    (default `false`).
  - U400: 21 units, 30 produced streams, 30 consumed, 1 connected component
    (16 process units), 15 recycle streams on one genuine loop, 0 default
    diagnostics.
  - Tests: `server/src/test/flowsheetGraph.test.ts` (21 cases).
- Parser fix — `/&` continuation in FEED/PRODUCT lists:
  - `FEED SFEE,1                   /& $ Liquid feed` followed by
    `LPS, 8` was not recognised as a continuation, so the unit block ended at
    the next newline and `PRODUCT OVHD(W) =SOVD,100 &` / `BTMS =SBOT` were
    never parsed. `STRP` reported `prods: []`.
  - `consumeStreamListSeparator()` now accepts `/` as well as `,`, consumes an
    optional rate/fraction after the stream name, and then crosses `&` or `/&`
    continuations.
  - Side effect: `FEED SFEE,1` no longer registers `1` as a stream name
    (U400 numeric stream names went from 1 to 0).
  - All 21 U400 units now parse their feeds and products; only the two
    `CALCULATOR` blocks have none, which is correct.
  - Tests: 7 new cases in `diagnostics.test.ts` (`FEED/PRODUCT list parsing`).
- Statement scanner added (`server/src/statementScanner.ts`):
  - Line-oriented view of a deck: sections, unit blocks, statements, continuations.
  - Exists because the AST's `endLine` stops at the first non-FEED/PROD line.
  - **Section headers are recognised only at column 0.** This is essential:
    `PRINT` is both a section header and a unit-operation sub-statement.
  - A continuation line is never a unit start, even when it begins with a unit
    keyword (`DEFINE FEED(2) AS 1.0 MINUS & / CALC=HDST R(17)`).
  - A unit keyword must be followed by whitespace, so `CALC=HDST` is a
    parameter assignment, not a unit start.
  - Block extents exclude trailing blank and comment-only lines, so a folded
    unit does not swallow the comment banner that follows it.
- **Parser bug — indented `PRINT` truncated the whole UNIT OPERATIONS section:**
  - `PRINT PROPTABLE=PART` at line 473 of U400 is indented (column 5) and is a
    `STRP` sub-statement, but `isNextSection()` matched `TokenType.PRINT`
    regardless of column. The section ended at line 473 and **47 of 68 units
    were never parsed**.
  - Fixed by requiring `column === 1` in `isNextSection()`.
  - U400 went from 21 parsed units to 60, then to 69 after the next fix.
- **Parser bug — `CALC`, `CONTROLLER` and `PIPE` were not unit operations:**
  - They exist in the `UNIT_OPERATIONS` dataset but had no `TokenType`, so the
    lexer emitted `IDENTIFIER` and `isUnitOperationType()` rejected them.
  - Added `TokenType.CALC`, `TokenType.CONTROLLER`, `TokenType.PIPE` plus
    keyword mappings and `isUnitOperationType()` entries.
  - U400 now parses all 69 units.
- **Parser bug — `HOT` / `COLD` side streams were lost:**
  - Heat exchangers declare their streams as `HOT FEED=HHPL M=HFXO` and
    `COLD FEED=FPOU M=FHXO`, not with FEED / PRODUCT.
  - Added `isHxSideStatement()` / `isHxSideKey()`; `FEED=` is the side inlet and
    `M=` / `V=` / `L=` is the side outlet.
  - `FEED` is a lexer keyword, so the key check must accept `TokenType.FEED`
    as well as `IDENTIFIER`.
- **Parser bug — punctuation registered as a stream name:**
  - `HOT FEED=HHPL` produced a stream literally named `=`.
  - `parseStreamReference()` now rejects punctuation via `isPunctuation()`.
    It deliberately still accepts keyword tokens, because a stream may be named
    `FEED` or `TEMP`.
- **Symbol-table bug — the NAME block never closed:**
  - `inStreamNameSection` stayed true for the rest of the file, so the
    `FORMAT IDNO=GEN, TITLE=..., LINE, TC, CPRATIO` property list registered
    `LINE`, `TC` and `CPRATIO` as streams.
  - Fixed: blank and comment-only lines are skipped, a matching
    `NAME ,desc` line continues the block, and any other statement ends it.
  - U400 streams: 103 → 100 (the 3 bogus names removed).
- **Flowsheet graph corrections:**
  - `CONNECTIONLESS_UNITS` now also covers `CONTROLLER` and `HCURVE`.
  - Connectionless units are excluded from *reported* components but still
    participate in the union-find, because a `STCALC` that turns `R1OU` into
    `R2IN` is a real link. Excluding them from the union split the flowsheet
    into 8 spurious islands.
  - `HCURVE` added to the unit-operation dataset (it was missing, producing an
    `unknown-unit-operation` diagnostic).
  - `PRODUCT` requirement is satisfied by `HOT` / `COLD` for heat exchangers.
  - U400: 1 connected component (41 units), 1 disconnected unit (`FPUM`, caused
    by the `PRODOCT` typo), 29 recycle streams.
- Folding ranges added (`server/src/foldingProvider.ts`):
  - Sections, unit blocks, multi-line statements, and runs of 3+ comment lines.
  - U400: 150 ranges (146 region, 4 comment).
- Selection ranges added (`server/src/selectionRangeProvider.ts`):
  - word → line → statement → unit block → section → document.
  - The chain is built outermost-first and linked so the returned node is the
    innermost range and `parent` walks outwards.
- Inlay hints added (`server/src/inlayHintProvider.ts`):
  - Stream descriptions on FEED / PROD / PRODUCT / OVHD / BTMS lines.
  - Unit type next to a unit UID when it differs from the keyword.
  - Suppressed on lines that already carry a `$` comment.
  - U400: 98 hints.
  - Settings: `proii.inlayHints.streamDescriptions`, `.unitTypes`,
    `.maxDescriptionLength`.
- Signature help added (`server/src/signatureHelpProvider.ts`):
  - Fires inside basis qualifiers: `RATE(W,TM/D)`, `PRES(BAR)`, `TEMP(3)`,
    `OVHD(W)`, `COMP(M)`, `CEFF(VAPORIZATION)`, `CPCT(W,1,2)`,
    `SRXSTR(SWR,FOSE,FOSE)`, `DIAM(MM)`, `LENGTH(M)`, and the rate/fraction
    family (`FOVHD`, `FBTMS`, `FPROD`, `ROVHD`, `RBTMS`, `RPROD`, `XOVHD`,
    `XBTMS`, `XPROD`).
  - A numeric first argument to `TEMP` / `PRES` / `FEED` is described as a
    tray or stage index; a symbolic one as a basis.
  - `connection.languages.inlayHint.on(...)` is the correct registration for
    inlay hints in vscode-languageserver 9.x — there is no `onInlayHint`.
- Composition (`COMP=`) parsing and metadata:
  - **`COMP` is now extracted into stream metadata.** `COMP(M)= 1, 0.4963 / 2, 0.4808`
    is stored as `composition: [{index, value}]` plus `compositionBasis` (`M`,
    `WT`, `V`, `L`), and the stream hover shows the first 12 pairs.
  - **A value may start on the line after the equals sign.** `COMP= &` followed
    by `1, 5.9E-02 / 2, 13.2` previously stored the literal token `&` as the
    value. `parseValue()` now calls a new `skipContinuations()` first.
  - **`NORM` closes a value, it does not continue a list.** `RATE(W)=25, NORM &`
    used to swallow the rest of the statement because `isListStart()` saw a
    comma and an identifier. `TRAILING_FLAGS` (`NORM`, `NORMALIZE`, `CALC`,
    `BLEND`, `AVERAGE`, ...) are now excluded, and `skipTrailerFlags()` consumes
    them between parameters.
  - **Two assignments may abut with no comma.** `RATE(W)=1E-6 COMP(M)=1,100`
    lost `COMP`. The parameter loops now continue when `canStartParameter()`
    reports `NAME=` or `NAME(qual)=` at the cursor.
  - U400: streams with a composition 0 → 8; diagnostics unchanged at 24.
  - Tests: 8 new cases in `streamProperties.test.ts` (composition metadata,
    continuation value, trailer flags, abutting parameters) and 2 in
    `symbolHoverProvider.test.ts` (summary + truncation).

- Assay curve statements (`TBP`, `D86`, `D1160`, `D2887`, `SPGR`, `LIGHTEND`):
  - **Curves carried no data at all.** `TBP STRM=UCOF, DATA= 0.5, 495 / 5, 542`
    parsed to a statement with `parameters: []`. `parseCurveData()` now reads the
    raw `pct, value` pair list and `parseCurveOptions()` reads the trailing
    options, matching the manual (p. 133):
    `TBP or DATA= pct, value / pct, value / ..., D1160 {TEMP= K or C or R or F,
    STREAM= sid}, {PRESSURE(MMHG)= 760.0}`.
  - `LIST_KEYWORDS` also covers `D86`, `D1160`, `D2887`, `D86C`, `SIMDIST`,
    `ASTM`, `LIGHTEND`, `SPGR` and `WATSONK`. They are ordinary identifiers to
    the lexer, so they are matched by text.
  - **`D86`/`D2887` were read as a stream name.** `parseStreamStatement()`
    consumed the keyword as the stream name and then failed. The leading
    identifier is now checked against `LIST_KEYWORDS` first.
  - **`DATA` was not a parameter keyword**, so `TBP STRM=S1, DATA= ...` stopped
    at the entry name.
  - **`STREAM=`, `PRESSURE(MMHG)` and `TEMPERATURE` were rejected.** `STREAM`,
    `PRESSURE` and `TEMPERATURE` are lexer keywords, so `parseParameter()` and
    `canStartParameter()` now accept them.
  - **`PRESSURE(MMHG)=760` was eaten as a list element.** `isListStart()` now
    skips a parenthesised qualifier before deciding.
  - **`LIGHTEND`** keeps its own shape: `COMPOSITION(M or WT or LV or GV)=
    i, value / ..., {RATE/FRACTION/PERCENT/MATCH/NOMATCH}, {STREAM= sid,
    NORMALIZE}`. `COMPOSITION` is in `LIST_ENTRY_NAMES` alongside `DATA`.
  - **`SPGR`** follows the gravity form (manual pp. 128, 135):
    `API or AVERAGE= value, {STREAM= sid}, SPGR or {DATA= pct, value / ...}
    WATSONK`. `AVERAGE` is required and `DATA` is optional, so a bare `SPGR`
    with no data contributes nothing.
  - **`ASSAY` on the owning `PROPERTY` statement sets the curve basis**:
    `LV` by default, `WT` when `ASSAY=WT` is written, and forced to `WT` for
    `D2887` (manual p. 132).
  - Stream metadata gains `boilingCurve {type, basis, points, temperatureUnit,
    pressure}` and `gravity {type, average, stream, points}`. Hover renders the
    curve as a `% distilled` / `Boiling point` table truncated to 12 points and
    summarises gravity as `avg 0.847` / `n-point curve` / `from SRC`.
  - **`MW`** carries a molecular-weight curve (manual p. 136):
    `MW DATA= pct, value / ..., {AVERAGE= value, STREAM= sid}`. `DATA` is
    required when the statement is used; `AVERAGE` and `STREAM` are optional.
  - **`API` and `WATSONK`** join `SPGR` as gravity statements.
  - **Keyword docs added for `MW`, `API`, `WATSONK`, `STRM`, `REFSTREAM` and
    `REFS`.** `STRM` is the four-character abbreviation of `STREAM` (manual
    p. 26: "most keywords may be abbreviated to the first four characters"),
    and `REFSTREAM`/`REFS` is the reference-stream entry (manual p. 147) whose
    source stream supplies missing data — `COMPOSITION`, `PHASE` and
    `LFRACTION` may not be given on a target stream.
  - **`READ` and `TITLE` documented** (manual pp. 34-35, 50, 53). `READ`
    inserts sections of a remote data file at the statement location; when the
    extension is omitted it defaults to the input file extension (`.DAT`) and
    when the prefix is omitted the input file prefix is assumed. `TITLE` is
    always the first statement of an input file.
  - **`READ` is now resolved, not just documented** (`server/src/readStatement.ts`).
    `resolveReadName()` implements the three file-name rules and the
    self-reference rule; `findReadReferences()` locates each statement and the
    exact range of its file name. The manual's worked example for an input file
    named `C1.DAT` reproduces exactly:
    `READ SOUR` → `SOUR.DAT`, `READ .THR` → `C1.THR`,
    `READ SOUR.THR` → `SOUR.THR`, `READ C1.DAT` → self-reference error.
  - `onDocumentLinks` makes the file name clickable and resolves it relative to
    the deck; the `self-referencing-read` diagnostic reports a file that reads
    itself. `Validator` gained a `documentUri` constructor argument so it can
    compare against the input file name.
  - Tests: `server/src/test/readStatement.test.ts` (16 cases).
  - **`OUTPUT` and `FORMAT` documented** (manual pp. 160-162, 177-178). Up to
    20 `OUTPUT` reports, each with a required `FORMAT=` entry and an optional
    `STREAMS=` list; up to 10 user-defined `FORMAT` statements, which produce
    no output on their own.
  - U400: streams with a curve 0 → 2, with gravity 0 → 2, with an MW curve
    0 → 1. Diagnostics unchanged at 24.
  - Tests: 5 new cases in `streamProperties.test.ts` (MW curve, AVERAGE kept
    out of the data list, MW AVERAGE alone, API gravity).

- U400 final state: 20 diagnostics, all traceable to one real typo.
  - `PRODOCT` (line 669) should be `PRODUCT`. It causes 5 of the 20:
    `unknown-statement`, `missing-required-parameter`, `unit-without-product`,
    `disconnected-flowsheet`, and `undefined-stream FPOU`.
  - The other 15 are 13 genuinely unused streams plus 2 downstream references.
- Extension icon added:
  - `proii.png` at the repo root, 256×256, derived from
    `D:\pyScripts\proii-vscode-extension\PRO_II.png` (the icon the old
    extension shows in the Extensions view).
  - The source is 388×434 and non-square; the logo content sits at
    x 23..363, y 72..341, so a 388×388 square crop centred on the logo was
    taken at y=12 and resized to 256×256 with high-quality bicubic.
  - Wired in three places, all required:
    1. `package.json` → `"icon": "proii.png"`
    2. `build-vsix.ps1` → added to the root-file copy list
    3. `build-vsix.ps1` → `Microsoft.VisualStudio.Services.Icons.Default`
       asset in `extension.vsixmanifest`
  - Verified inside the built VSIX: `extension/proii.png` (84 KB) plus the
    manifest asset entry, and present in the installed extension directory.
- Inline annotation toggles added:
  - The screenshot annotations come from **two** features, both now switchable:
    - **Code lens** — `FLASH · 1 feed · 3 products` above a unit line and
      `1 use · DESCRIPTION` above a stream declaration.
    - **Inlay hints** — the description appended after a stream name on a
      FEED / PROD line.
  - `proii.codeLens.enabled` defaults to **false** (the lenses are noisy in a
    dense deck); `showUnitSummary` / `showStreamUsage` default to true and only
    apply when the master switch is on.
  - `proii.inlayHints.enabled` defaults to **false** (inline descriptions are
    noisy in a dense deck), with `streamDescriptions` and `unitTypes` as
    sub-switches that only apply when the master switch is on.
  - Both handlers now read the config and return `[]` when disabled, so the
    server stops computing them entirely.
  - VS Code's own `editor.codeLens` and `editor.inlayHints.enabled` settings
    also work and are the quickest way to hide them without touching the
    extension.
- Release 1.0.0 packaging:
  - Version set to `1.0.0` in `package.json` and as the `build-vsix.ps1`
    default.
  - README rewritten: removed the stale v1.x / Marketplace links, documented
    every implemented feature, the full diagnostic table, settings, commands,
    architecture and known limitations.
  - `CHANGELOG.md` added (required by `vsce`).
  - `.vscodeignore` added.
  - **VSIX size 32.35 MB → 1.04 MB.** The package was shipping `typescript`
    twice (65 MB each), plus `@babel`, `ts-jest`, `jest`, `handlebars`,
    `uglify-js` and `@types`. `build-vsix.ps1` now passes a `$DevPackages`
    exclusion list to robocopy.
  - Robocopy `/XD` paths are relative to the **source** directory, so the
    exclusions must be bare package names (`typescript`), not
    `node_modules/typescript` — the latter silently matched nothing.
  - Only 9 runtime packages remain: `vscode-languageclient`,
    `vscode-languageserver`, `-protocol`, `-types`, `-textdocument`,
    `vscode-jsonrpc` (client + server copies).
  - Verified by driving the installed server over stdio with a real LSP
    `initialize` request — it responds with a 776-byte result.
- Tab conversion made unconditional:
  - `proii.format.convertTabsToSpacesOnSave` **removed**. It was unreachable
    whenever `alignColumnsOnSave` was on (the handler returned early after
    running the formatter), so it could not be honoured.
  - Detab is now documented as a guarantee, not a setting: a tab is one
    character but occupies several columns, so a single tab shifts every
    column after it and breaks PRO/II's fixed-column alignment.
  - `formatDocument()` expands tabs on **every** line before any other logic,
    in all sections and on continuation / blank / comment lines.
  - The client save handler is now just `formatOnSave` — no dead tab branch.
  - README documents this under **Features → Tabs are always converted to
    spaces on save** (a `###` heading, so it appears in the Marketplace
    details section alongside the other features).
  - Tests: 4 new cases in `formatter.test.ts` (15 total) covering all-section
    detab, continuation/comment detab, mid-line tab realignment and custom
    `tabSize`.
- STREAM DATA property extraction fixed (closes the gap against v1.x):
  - **`TEMP=55` was parsed as a `List`, not a `Number`.** `isListStart()`
    returned true whenever the next token was a comma, so
    `TEMP=55, PRES=16.5` became a one-element list and
    `extractPropertiesFromParameters()` — which only handled `Number` —
    discarded the value. `isListStart()` now looks past the comma: a list
    needs another *value*, not a parameter name.
  - **`RATE(W)=100` lost the whole parameter.** `parseParameter()` did not
    consume the basis qualifier, so `consume(EQUALS)` failed and the
    parameter was dropped. Added `consumeParameterQualifier()` and a
    `qualifier` field on `ParameterNode`; `rateUnit` is now populated from it.
  - **Continuation handlers did not skip comments.** `& $ BL conditions`
    left a COMMENT token before the NEWLINE, so the parameter loop broke and
    everything after the first continuation was lost. Three handlers now skip
    comments on both sides of `consumeNewlines()`.
  - **`PROPERTY`, `TBP`, `SPGR`, `MW`, `LIGHTEND` were not recognised.**
    Added `TokenType`s and keyword mappings; `parseStreamStatement()` accepts
    them and records the written keyword on `StreamDataNode.keyword`.
  - **Assay statements were reported as duplicate definitions.** `TBP`,
    `SPGR`, `MW` and `LIGHTEND` on the same stream are normal, so
    `validateDuplicateDefinitions()` now only counts `PROP` / `PROPERTY` /
    `COMP`.
  - U400: streams with a temperature 7 → 16, with a pressure 15 → 16, with a
    rate 0 → 5. Diagnostics stayed at 24 (no new false positives).
  - Tests: `server/src/test/streamProperties.test.ts` (15 cases).
- COMPONENT DATA parsing fixed:
  - **The LIBID list truncated at 10 components.** The loop broke when a line
    ended with a bare name plus a slash (`.../10,NC4/&`) because only a comma
    was accepted as a separator, and it also broke at `BANK=` when that
    statement shared the line. U400 went from 10 to **29** components.
  - **Library IDs were off by one.** The leading number in `LIBID 1,H2O/2,H2`
    is the first component's ID, not a header — the old code skipped it.
  - **`1,H2O` was not parsed.** The list uses `libid,NAME` as well as
    `NAME/libid`; `parseComponent()` now handles both.
  - `invalid-component-index` diagnostic added: indices in `COMP=`,
    `COMP(M)=`, `CPCT(...)` and `CRATE(...)` are checked against the component
    count. Scientific notation (`5.9E-02`) and trailing arithmetic
    (`COMP=2 TIMES 100`) are correctly ignored — the first attempt produced 47
    false positives by matching digits inside exponents.
  - Tests: `server/src/test/components.test.ts` (14 cases).
- Composition statements fixed:
  - **`COMP(M)=` was dropped entirely.** `COMP` was not in `isParameterKeyword()`,
    so `parseParameter()` returned null and the composition was lost.
  - **A continuation without a preceding comma ended the statement.**
    `PROP STRM=S1, TEMP=90, PRES=58      & $ note` has no comma before the
    marker, so the parameter loop broke. The loop now continues on either a
    comma or a continuation marker.
  - **`parseList()` did not cross continuations**, so a composition list split
    over several `&` lines kept only its first pair. It now crosses markers and
    separators in any order.
  - **Bare `COMP= 1, 0.5 / 2, 0.5` lists** (no stream name) are parsed by
    `parseCompositionList()`, matching the manual's
    `COMP(M)= 1, value / 2, value / ..., NORMALIZE` form (p. 525).
  - Sanitized U400: streams with a rate 5 → 7; diagnostics unchanged at 24.
  - Tests: 4 new cases in `streamProperties.test.ts` (19 total).

## Update cycle protocol
For every update:
1. Edit grammar/server/client files.
2. Build:
   - `npm run compile`
3. Validate:
   - `cd server && npm test`
4. Package:
   - `.\build-vsix.ps1`
5. Reload:
   - Reinstall VSIX and reload VS Code window.

## Notes
- Copilot extension reload is not the same as VS Code window reload; semantic-token behavior requires VS Code window reload after installing the updated VSIX.
- **Packaging must ship the runtime dependency closure, never a denylist.**
  `build-vsix.ps1` previously excluded a hand-written `$DevPackages` list that
  also contained `minimatch` and `semver`. Both are runtime dependencies of
  `vscode-languageclient` (`lib/common/diagnostic.js` requires `minimatch`;
  `lib/node/main.js` requires `semver/functions/parse` and
  `semver/functions/satisfies`), so the packaged client threw
  `Cannot find module 'minimatch'` during activation. The extension host logged
  `Activating extension francois-de-klerk.proii-language-server failed`, the
  language client never started, and **hover plus every other LSP feature
  silently stopped working** — the server itself was fine.
  - The script now computes the closure from each side's `package.json`
    (`Get-RuntimeClosure`) and excludes every top-level `node_modules` entry
    outside it (`Get-NodeModulesExcludes`), then asserts the staged closure is
    complete (`Assert-RuntimeClosureStaged`).
  - Client closure: `vscode-languageclient`, `vscode-languageserver-protocol`,
    `vscode-jsonrpc`, `vscode-languageserver-types`, `minimatch`, `semver`,
    `brace-expansion`, `balanced-match` (8).
  - Server closure: `vscode-languageserver`, `vscode-languageserver-protocol`,
    `vscode-languageserver-textdocument`, `vscode-jsonrpc`,
    `vscode-languageserver-types` (5).
  - Regression check: walk the `require()` graph of
    `client/out/extension.js` and `server/out/server.js` in the built VSIX and
    confirm every specifier resolves (1.0.1 left 3 unresolved; 1.0.2 resolves
    all 222 modules). The extension host log at
    `%APPDATA%\Code\logs\<session>\window1\exthost\exthost.log` is the fastest
    way to confirm activation succeeded.
  - Symptom to remember: **if hover stops working after a packaging change, read
    the exthost log before touching the server** — a client-side activation
    failure looks identical to a broken hover provider.
