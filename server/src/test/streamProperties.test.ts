/**
 * Tests for STREAM DATA property extraction.
 *
 * These cover the three bugs that made stream hovers empty for most streams:
 *   - `TEMP=55` parsed as a List, so the value was discarded
 *   - `RATE(W)=100` lost its basis qualifier and the whole parameter
 *   - `PROPERTY` / `TBP` / `SPGR` / `MW` / `LIGHTEND` were not recognised
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable } from '../symbolTable';
import { Validator } from '../validator';

function build(text: string): SymbolTable {
    const ast = new Parser(new Lexer(text).tokenize()).parse();
    const table = new SymbolTable();
    table.build(ast, text);
    return table;
}

function meta(text: string, stream: string) {
    return build(text).getStream(stream)?.metadata ?? {};
}

describe('Stream property extraction', () => {
    it('reads TEMP and PRES from a comma-separated parameter list', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=FOSF, TEMP=55, PRES=16.5
`, 'FOSF');
        expect(m.temp).toBe(55);
        expect(m.pres).toBe(16.5);
    });

    it('does not treat a single value followed by a parameter as a list', () => {
        // `TEMP=55, PRES=16.5` is two parameters, not a list of two values.
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=55, PRES=16.5
`, 'S1');
        expect(m.temp).toBe(55);
    });

    it('reads a genuine list value', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=55, PRES=16.5, COMP=1,100
`, 'S1');
        expect(m.temp).toBe(55);
        expect(m.pres).toBe(16.5);
    });

    it('reads RATE with a basis qualifier', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, RATE(W)=100
`, 'S1');
        expect(m.rate).toBe(100);
        expect(m.rateUnit).toBe('W');
    });

    it('reads RATE with basis and units', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, RATE(W,TM/D)=250
`, 'S1');
        expect(m.rate).toBe(250);
        expect(m.rateUnit).toBe('TM/D');
    });

    it('reads parameters across a continuation with a trailing comment', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=FOSF, TEMP=55, PRES=16.5,   & $ BL conditions
       RATE(W)=100 BLEND=FOSF ASSAY=LV
`, 'FOSF');
        expect(m.temp).toBe(55);
        expect(m.pres).toBe(16.5);
        expect(m.rate).toBe(100);
    });

    it('reads the long PROPERTY form', () => {
        const m = meta(`
STREAM DATA
  PROPERTY STRM=UCOF, TEMP=60, PRES=56
`, 'UCOF');
        expect(m.temp).toBe(60);
        expect(m.pres).toBe(56);
    });

    it('reads TBP, SPGR, MW and LIGHTEND statements', () => {
        const table = build(`
STREAM DATA
  PROP STRM=S1, TEMP=55
  TBP STRM=S1, DATA=0.5, 135
  SPGR STRM=S1, AVERAGE=0.847
  MW STRM=S1, AVERAGE=874
  LIGHTEND STRM=S1, RATE(W)=550E-4
`);
        const m = table.getStream('S1')?.metadata ?? {};
        expect(m.temp).toBe(55);
        expect(m.rate).toBeCloseTo(0.055, 6);
    });

    it('keeps the description alongside the properties', () => {
        const m = meta(`
STREAM DATA
NAME FOSF       ,FOSSIL FEED  ,            ,            /*
  PROP STRM=FOSF, TEMP=55, PRES=16.5
`, 'FOSF');
        expect(m.description).toBe('FOSSIL FEED');
        expect(m.temp).toBe(55);
    });

    it('leaves properties undefined when the statement has none', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, COMP=1,100
`, 'S1');
        expect(m.temp).toBeUndefined();
        expect(m.pres).toBeUndefined();
    });

    it('does not report assay statements as duplicate definitions', () => {
        const text = `
STREAM DATA
  PROP STRM=S1, TEMP=55
  TBP STRM=S1, DATA=0.5, 135
  SPGR STRM=S1, AVERAGE=0.847
  MW STRM=S1, AVERAGE=874
  LIGHTEND STRM=S1, RATE(W)=550E-4
`;
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        const table = new SymbolTable();
        table.build(ast, text);
        const errors = new Validator(ast, table, text).validate();
        expect(errors.filter(e => e.code === 'duplicate-definition')).toHaveLength(0);
    });

    it('still reports a genuinely repeated PROP statement', () => {
        const text = `
STREAM DATA
  PROP STRM=S1, TEMP=55
  PROP STRM=S1, TEMP=60
`;
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        const table = new SymbolTable();
        table.build(ast, text);
        const errors = new Validator(ast, table, text).validate();
        expect(errors.filter(e => e.code === 'duplicate-definition')).toHaveLength(1);
    });
});

describe('Composition statements', () => {
    function params(text: string) {
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        for (const section of ast.sections) {
            for (const stmt of section.statements) {
                if (stmt.type === 'StreamData') return (stmt as any).parameters;
            }
        }
        return [];
    }

    it('reads COMP(M) as a parameter of the preceding statement', () => {
        const list = params(`
STREAM DATA
  PROP STRM=S1, TEMP=90, PRES=58      & $ note
       COMP(M)= 1, 0.5 / 2, 0.5
`);
        const comp = list.find((p: any) => p.name.name === 'COMP');
        expect(comp).toBeDefined();
        expect(comp.qualifier).toBe('M');
    });

    it('reads a composition list that spans several & lines', () => {
        const list = params(`
STREAM DATA
  PROP STRM=S1, TEMP=90      & $ note
       COMP(M)= 1, 0.5 /& $ first
                2, 0.3 /& $ second
                3, 0.2
`);
        const comp = list.find((p: any) => p.name.name === 'COMP');
        expect(comp).toBeDefined();
        expect(comp.value.values.length).toBeGreaterThanOrEqual(6);
    });

    it('reads a bare COMP= list with no stream name', () => {
        const ast = new Parser(new Lexer(`
STREAM DATA
  COMP= 1, 0.4963 / 2, 0.4808 / 3, 0.029, NORMALIZE
`).tokenize()).parse();
        const section = ast.sections.find(s => s.sectionType === 'STREAM_DATA')!;
        const stmt = section.statements[0] as any;
        expect(stmt.keyword).toBe('COMP');
        expect(stmt.parameters[0].value.values.length).toBeGreaterThan(0);
    });

    it('keeps reading parameters after a continuation without a comma', () => {
        // `PRES=58      &` has no comma before the marker.
        const list = params(`
STREAM DATA
  PROP STRM=S1, TEMP=90, PRES=58      & $ note
       RATE(W)=25
`);
        expect(list.map((p: any) => p.name.name)).toEqual(['TEMP', 'PRES', 'RATE']);
    });

    it('reads a value that starts on the line after the equals sign', () => {
        const list = params(`
STREAM DATA
  PROP STRM=S1, TEMP=90, PRES=44,      &
       COMP=                           &
       1, 0.05 / 2, 13.2
`);
        const comp = list.find((p: any) => p.name.name === 'COMP');
        expect(comp).toBeDefined();
        expect(comp.value.values.length).toBe(4);
    });

    it('treats NORM as a trailer flag, not a list element', () => {
        const list = params(`
STREAM DATA
  PROP STRM=S1, RATE(W)=25, NORM      &
       COMP(M)= 2, 96.0
`);
        expect(list.map((p: any) => p.name.name)).toEqual(['RATE', 'COMP']);
    });

    it('reads two abutting assignments with no comma between them', () => {
        // `RATE(W)=1E-6 COMP(M)=1,100`
        const list = params(`
STREAM DATA
  PROP STRM=S1, TEMP=130, RATE(W)=1E-6 COMP(M)=1,100
`);
        expect(list.map((p: any) => p.name.name)).toEqual(['TEMP', 'RATE', 'COMP']);
    });
});

describe('Composition metadata', () => {
    it('records index/value pairs from a COMP list', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, COMP(M)= 1, 0.4963 / 2, 0.4808 / 3, 0.029
`, 'S1');
        expect(m.composition).toEqual([
            { index: 1, value: 0.4963 },
            { index: 2, value: 0.4808 },
            { index: 3, value: 0.029 }
        ]);
        expect(m.compositionBasis).toBe('M');
    });

    it('ignores a trailing NORMALIZE flag', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, COMP(WT)= 1, 100, NORMALIZE
`, 'S1');
        expect(m.composition).toEqual([{ index: 1, value: 100 }]);
        expect(m.compositionBasis).toBe('WT');
    });

    it('keeps composition when it follows other parameters', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=90, PRES=58      & $ note
       COMP(M)= 1, 0.5 / 2, 0.5
`, 'S1');
        expect(m.temp).toBe(90);
        expect(m.pres).toBe(58);
        expect(m.composition).toHaveLength(2);
    });
});

describe('Parameter qualifiers', () => {
    function params(text: string) {
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        for (const section of ast.sections) {
            for (const stmt of section.statements) {
                if (stmt.type === 'StreamData') return (stmt as any).parameters;
            }
        }
        return [];
    }

    it('records the qualifier on the parameter', () => {
        const list = params(`
STREAM DATA
  PROP STRM=S1, RATE(W)=100
`);
        const rate = list.find((p: any) => p.name.name === 'RATE');
        expect(rate.qualifier).toBe('W');
    });

    it('records a multi-part qualifier', () => {
        const list = params(`
STREAM DATA
  PROP STRM=S1, RATE(W,TM/D)=100
`);
        const rate = list.find((p: any) => p.name.name === 'RATE');
        expect(rate.qualifier).toBe('W,TM/D');
    });

    it('leaves the qualifier undefined for a plain parameter', () => {
        const list = params(`
STREAM DATA
  PROP STRM=S1, TEMP=55
`);
        const temp = list.find((p: any) => p.name.name === 'TEMP');
        expect(temp.qualifier).toBeUndefined();
    });
});
