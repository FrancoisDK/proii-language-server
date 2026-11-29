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

describe('Distillation curves', () => {
    function stmt(text: string, keyword: string) {
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        for (const section of ast.sections) {
            for (const s of section.statements) {
                const kw = (s as any).keyword || (s as any).statementType;
                if (String(kw).toUpperCase() === keyword && s.type === 'StreamData') return s as any;
            }
        }
        return undefined;
    }

    it('reads a TBP curve written as pct, value pairs', () => {
        const s = stmt(`
STREAM DATA
  TBP STRM=UCOF, DATA= 0.5, 495 / 5, 542 / 10, 566 / 50, 607
`, 'TBP');
        const data = s.parameters.find((p: any) => p.name.name === 'DATA');
        expect(data.value.values.map((v: any) => v.value)).toEqual([0.5, 495, 5, 542, 10, 566, 50, 607]);
    });

    it('crosses /& continuations inside a curve', () => {
        const s = stmt(`
STREAM DATA
  TBP STRM=UCOF, DATA=0.5, 495       /&
                        5, 542       /&
                       10, 566
`, 'TBP');
        const data = s.parameters.find((p: any) => p.name.name === 'DATA');
        expect(data.value.values).toHaveLength(6);
    });

    it('records the curve type and options', () => {
        const s = stmt(`
STREAM DATA
  TBP STRM=S1, DATA= 10, 120 / 50, 200, D1160, TEMP=C, PRESSURE(MMHG)=760
`, 'TBP');
        const names = s.parameters.map((p: any) => p.name.name);
        expect(names).toContain('DATA');
        expect(names).toContain('D1160');
        expect(names).toContain('TEMP');
        expect(names).toContain('PRESSURE');
    });

    it('recognises D86 as a curve statement', () => {
        const s = stmt(`
STREAM DATA
  D86 STRM=S1, DATA= 10, 120 / 90, 300
`, 'D86');
        expect(s).toBeDefined();
        const data = s.parameters.find((p: any) => p.name.name === 'DATA');
        expect(data.value.values).toHaveLength(4);
    });

    it('reads a LIGHTEND composition list', () => {
        const s = stmt(`
STREAM DATA
  LIGHTEND STRM=UCOF, COMPOSITION(WT)= 1, 100 / 2, 50, NORMALIZE
`, 'LIGHTEND');
        const comp = s.parameters.find((p: any) => p.name.name === 'COMPOSITION');
        expect(comp.qualifier).toBe('WT');
        expect(comp.value.values.length).toBeGreaterThanOrEqual(4);
    });
});

describe('Boiling curve metadata', () => {
    function meta(text: string, stream: string) {
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        const table = new SymbolTable();
        table.build(ast, text);
        return table.getStream(stream)?.metadata ?? {};
    }

    it('builds percentage/value points from a TBP statement', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=90
  TBP STRM=S1, DATA= 10, 120 / 50, 200 / 90, 300
`, 'S1');
        expect(m.boilingCurve?.type).toBe('TBP');
        expect(m.boilingCurve?.points).toEqual([
            { percent: 10, value: 120 },
            { percent: 50, value: 200 },
            { percent: 90, value: 300 }
        ]);
    });

    it('defaults the basis to liquid volume', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=90
  TBP STRM=S1, DATA= 10, 120 / 90, 300
`, 'S1');
        expect(m.boilingCurve?.basis).toBe('LV');
    });

    it('takes the basis from ASSAY on the PROPERTY statement', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=60, ASSAY=WT
  TBP STRM=S1, DATA= 0.5, 495 / 99.5, 724
`, 'S1');
        expect(m.boilingCurve?.basis).toBe('WT');
    });

    it('forces a weight basis for D2887 data', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=60
  D2887 STRM=S1, DATA= 10, 120 / 90, 300
`, 'S1');
        expect(m.boilingCurve?.type).toBe('D2887');
        expect(m.boilingCurve?.basis).toBe('WT');
    });

    it('reads the pressure option', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=60
  TBP STRM=S1, DATA= 10, 120 / 90, 300, PRESSURE(MMHG)= 760
`, 'S1');
        expect(m.boilingCurve?.pressure).toBe(760);
    });

    it('reads AVERAGE from an SPGR statement', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=55, PRES=16.5
  SPGR STRM=S1, AVERAGE=0.847
`, 'S1');
        expect(m.gravity?.type).toBe('SPGR');
        expect(m.gravity?.average).toBe(0.847);
    });

    it('reads an SPGR gravity curve from DATA', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=55
  SPGR STRM=S1, AVERAGE=0.85, DATA= 10, 0.82 / 50, 0.85 / 90, 0.88
`, 'S1');
        expect(m.gravity?.average).toBe(0.85);
        expect(m.gravity?.points).toHaveLength(3);
        expect(m.gravity?.points?.[1]).toEqual({ percent: 50, value: 0.85 });
    });

    it('reads STREAM from an SPGR statement', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=55
  SPGR STRM=S1, AVERAGE=0.85, STREAM=SRC
`, 'S1');
        expect(m.gravity?.stream).toBe('SRC');
    });

    it('ignores a bare SPGR with no data', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=55
  SPGR STRM=S1
`, 'S1');
        expect(m.gravity).toBeUndefined();
    });

    it('reads an MW curve with AVERAGE', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=60
  MW STRM=S1, DATA= 10, 120 / 50, 200 / 90, 300, AVERAGE=180
`, 'S1');
        expect(m.mwCurve?.points).toEqual([
            { percent: 10, value: 120 },
            { percent: 50, value: 200 },
            { percent: 90, value: 300 }
        ]);
        expect(m.mwCurve?.average).toBe(180);
    });

    it('keeps AVERAGE out of the MW data list', () => {
        const text = `
STREAM DATA
  PROP STRM=S1, TEMP=60
  MW STRM=S1, DATA= 10, 120 / 50, 200 / 90, 300, AVERAGE=180
`;
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        const section = ast.sections.find(s => s.sectionType === 'STREAM_DATA')!;
        const stmt = section.statements.find(s => (s as any).keyword === 'MW') as any;
        const data = stmt.parameters.find((p: any) => p.name.name === 'DATA');
        expect(data.value.values).toHaveLength(6);
        expect(stmt.parameters.map((p: any) => p.name.name)).toEqual(['DATA', 'AVERAGE']);
    });

    it('reads MW AVERAGE on its own', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=60
  MW STRM=S1, AVERAGE=874
`, 'S1');
        expect(m.mwCurve?.average).toBe(874);
        expect(m.mwCurve?.points).toEqual([]);
    });

    it('reads an API gravity statement', () => {
        const m = meta(`
STREAM DATA
  PROP STRM=S1, TEMP=55
  API STRM=S1, AVERAGE=45
`, 'S1');
        expect(m.gravity?.type).toBe('API');
        expect(m.gravity?.average).toBe(45);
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
