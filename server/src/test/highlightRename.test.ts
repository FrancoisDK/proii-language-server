/**
 * Tests for document highlight and rename support.
 *
 * The key behaviour is context-aware symbol resolution: an identifier can be
 * both a stream and a unit (e.g. `HPMO`), and the surrounding text decides
 * which one is meant.
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable, SymbolKind } from '../symbolTable';

const SOURCE = `STREAM DATA
NAME HPMO       ,WASH WATER  ,HP MIXER    ,OUTLET      /*

UNIT OPERATIONS
MIXER UID=HPMO
  FEED HHPV, HPWW
  PROD M=HPMO
FLASH UID=F1
  FEED HPMO
  PROD M=P1
`;

function buildTable(text: string) {
    const ast = new Parser(new Lexer(text).tokenize()).parse();
    const table = new SymbolTable();
    table.build(ast, text);
    return table;
}

/** Mirror of the server's resolveSymbolAt(). */
function resolveAt(table: SymbolTable, lines: string[], lineIdx: number, charIdx: number) {
    const lineText = lines[lineIdx] || '';
    let s = charIdx;
    let e = charIdx;
    while (s > 0 && /[A-Za-z0-9_-]/.test(lineText[s - 1])) s--;
    while (e < lineText.length && /[A-Za-z0-9_-]/.test(lineText[e])) e++;
    const word = lineText.substring(s, e);
    if (!word) return null;

    const before = lineText.substring(0, charIdx).toUpperCase();
    const isUnitUid = /\bUID\s*=\s*[A-Z0-9_-]*$/.test(before);
    const isStreamContext =
        /\b(FEED|PROD|PRODUCT|STRM|REFS)\s*[=]?\s*(?:[MVLWS]\s*=\s*)?[A-Z0-9_-]*$/.test(before);

    let symbol;
    if (isUnitUid) symbol = table.getUnit(word);
    else if (isStreamContext) symbol = table.getStream(word);
    if (!symbol) symbol = table.getSymbol(word);

    return symbol ? { word, symbol } : null;
}

function occurrences(symbol: any): number[] {
    const seen = new Set<string>();
    const lines: number[] = [];
    const add = (line: number, col?: number) => {
        const key = `${line - 1}:${(col || 1) - 1}`;
        if (seen.has(key)) return;
        seen.add(key);
        lines.push(line);
    };
    add(symbol.definedAt.line, symbol.definedAt.column);
    for (const ref of symbol.references) add(ref.line, ref.column);
    return lines;
}

describe('Document highlight / rename symbol resolution', () => {
    const lines = SOURCE.split('\n');
    const table = buildTable(SOURCE);

    const colOf = (lineIdx: number, word: string) =>
        (lines[lineIdx] || '').toUpperCase().indexOf(word.toUpperCase());

    it('resolves UID= to the unit', () => {
        const idx = lines.findIndex(l => /UID=HPMO/.test(l));
        const r = resolveAt(table, lines, idx, colOf(idx, 'HPMO'));
        expect(r?.symbol.kind).toBe(SymbolKind.UNIT);
    });

    it('resolves PROD M= to the stream', () => {
        const idx = lines.findIndex(l => /PROD\s+M=HPMO/.test(l));
        const r = resolveAt(table, lines, idx, colOf(idx, 'HPMO'));
        expect(r?.symbol.kind).toBe(SymbolKind.STREAM);
    });

    it('resolves FEED to the stream', () => {
        const idx = lines.findIndex(l => /FEED\s+HPMO/.test(l));
        const r = resolveAt(table, lines, idx, colOf(idx, 'HPMO'));
        expect(r?.symbol.kind).toBe(SymbolKind.STREAM);
    });

    it('gives the stream all of its occurrences, not just the declaration', () => {
        const idx = lines.findIndex(l => /PROD\s+M=HPMO/.test(l));
        const r = resolveAt(table, lines, idx, colOf(idx, 'HPMO'));
        const occ = occurrences(r!.symbol);

        // NAME declaration + PROD + FEED
        expect(occ.length).toBeGreaterThanOrEqual(3);
        expect(occ).toContain(2);   // NAME line
        expect(occ).toContain(idx + 1);
    });

    it('prefers a producing statement for Peek Definition in an indented unit section', () => {
        const source = `STREAM DATA
NAME HPMO       ,WASH WATER  ,HP MIXER    ,OUTLET      /*
     FRESH      ,FRESH FEED  ,INLET                   /*
 UNIT OPERATIONS
MIXER UID=HPMO
  FEED FRESH
  PRODUCT M=HPMO
    PRINT PROPTABLE=PART
STCALC UID=SECOND
  BTMS M=HPMO
FLASH UID=F1
  FEED FRESH, & $ more feeds
       HPMO`;
        const table = buildTable(source);
        const stream = table.getStream('HPMO')!;
        expect(stream.references).toContainEqual({ line: 2, column: 6, context: 'definition' });
        expect(stream.references).toContainEqual({ line: 13, column: 8, context: 'feed' });
        expect(table.getDefinitionLocations(stream)).toMatchObject([
            { line: 7, column: 13 }, { line: 10, column: 10 }
        ]);
        expect(table.getDefinitionLocations(table.getUnit('HPMO')!)).toMatchObject([{ line: 5, column: 11 }]);
        expect(table.getDefinitionLocations(table.getStream('FRESH')!)).toMatchObject([{ line: 3 }]);
    });

    it('keeps the unit and stream as distinct symbols', () => {
        const unit = table.getUnit('HPMO');
        const stream = table.getStream('HPMO');
        expect(unit).toBeDefined();
        expect(stream).toBeDefined();
        expect(unit).not.toBe(stream);
        expect(unit!.kind).toBe(SymbolKind.UNIT);
        expect(stream!.kind).toBe(SymbolKind.STREAM);
    });

    it('falls back to the merged symbol outside stream/UID contexts', () => {
        const idx = lines.findIndex(l => /^NAME HPMO/.test(l));
        const r = resolveAt(table, lines, idx, colOf(idx, 'HPMO'));
        expect(r).not.toBeNull();
        expect(r!.word).toBe('HPMO');
    });
});
