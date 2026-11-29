/**
 * Tests for workspace symbol search (cross-file Ctrl+T).
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable, SymbolKind } from '../symbolTable';

const SOURCE = `COMPONENT DATA
LIBID 1,H2O/2,H2

STREAM DATA
NAME TGAS       ,TREAT GAS   ,            ,            /*
     HPMO       ,WASH WATER  ,HP MIXER    ,OUTLET      /*

UNIT OPERATIONS
MIXER UID=TGAS
  FEED A, B
  PROD M=TGAS
MIXER UID=HPMO
  FEED C
  PROD M=HPMO
`;

function buildTable(text: string) {
    const ast = new Parser(new Lexer(text).tokenize()).parse();
    const table = new SymbolTable();
    table.build(ast, text);
    return table;
}

/** Mirror of the server's workspace symbol search. */
function search(table: SymbolTable, query: string) {
    const q = (query || '').trim().toUpperCase();
    const out: Array<{ name: string; kind: SymbolKind; line: number }> = [];

    for (const sym of table.getAllSymbols()) {
        if (q && !sym.name.toUpperCase().includes(q)) continue;
        out.push({ name: sym.name, kind: sym.kind, line: sym.definedAt.line });
    }

    out.sort((a, b) => {
        const ap = a.name.toUpperCase().startsWith(q) ? 0 : 1;
        const bp = b.name.toUpperCase().startsWith(q) ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return a.name.localeCompare(b.name);
    });

    return out;
}

describe('Workspace symbols', () => {
    const table = buildTable(SOURCE);

    it('returns every symbol for an empty query', () => {
        const all = search(table, '');
        expect(all.length).toBeGreaterThan(0);
        expect(all.some(s => s.name === 'TGAS')).toBe(true);
        expect(all.some(s => s.name === 'H2O')).toBe(true);
    });

    it('finds a stream by name', () => {
        const results = search(table, 'TGAS');
        expect(results.some(r => r.name === 'TGAS' && r.kind === SymbolKind.STREAM)).toBe(true);
    });

    it('finds a unit by UID', () => {
        const results = search(table, 'HPMO');
        expect(results.some(r => r.name === 'HPMO' && r.kind === SymbolKind.UNIT)).toBe(true);
    });

    it('returns both kinds for an overlap identifier', () => {
        const results = search(table, 'TGAS');
        const kinds = results.filter(r => r.name === 'TGAS').map(r => r.kind);
        expect(kinds).toContain(SymbolKind.STREAM);
        expect(kinds).toContain(SymbolKind.UNIT);
    });

    it('finds components', () => {
        const results = search(table, 'H2O');
        expect(results.some(r => r.kind === SymbolKind.COMPONENT)).toBe(true);
    });

    it('is case insensitive', () => {
        expect(search(table, 'tgas').length).toBe(search(table, 'TGAS').length);
    });

    it('matches substrings, not just prefixes', () => {
        const results = search(table, 'PM');
        expect(results.some(r => r.name === 'HPMO')).toBe(true);
    });

    it('ranks prefix matches before substring matches', () => {
        const results = search(table, 'HP');
        const first = results[0];
        expect(first.name.toUpperCase().startsWith('HP')).toBe(true);
    });

    it('returns nothing for an unknown query', () => {
        expect(search(table, 'ZZZZZ')).toHaveLength(0);
    });

    it('reports the definition line for each symbol', () => {
        const results = search(table, 'H2O');
        expect(results[0].line).toBeGreaterThan(0);
    });
});
