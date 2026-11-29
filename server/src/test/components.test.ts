/**
 * Tests for COMPONENT DATA parsing and component-index validation.
 *
 * The LIBID list is written as `libid,NAME/libid,NAME/...` and may continue
 * across `&` lines, end with a bare name, and be followed by `BANK=` on the
 * same line. All of those shapes previously truncated the list.
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable } from '../symbolTable';
import { Validator } from '../validator';

function build(text: string) {
    const ast = new Parser(new Lexer(text).tokenize()).parse();
    const table = new SymbolTable();
    table.build(ast, text);
    return { ast, table };
}

function components(text: string) {
    return [...build(text).table.getComponents().keys()];
}

function errors(text: string) {
    const { ast, table } = build(text);
    return new Validator(ast, table, text).validate();
}

describe('COMPONENT DATA parsing', () => {
    it('reads a simple libid,name list', () => {
        expect(components(`
COMPONENT DATA
  LIBID 1,H2O/2,H2/3,N2
`)).toEqual(['H2O', 'H2', 'N2']);
    });

    it('reads a list that continues across & lines', () => {
        expect(components(`
COMPONENT DATA
  LIBID 1,H2O/2,H2/3,N2/4,H2S/&
        5,NH3/6,C1
`)).toEqual(['H2O', 'H2', 'N2', 'H2S', 'NH3', 'C1']);
    });

    it('continues when the line ends with a bare name and a slash', () => {
        // `.../10,NC4/&` — the libid of the next entry is on the next line.
        expect(components(`
COMPONENT DATA
  LIBID 1,H2O/2,H2/3,NC4/&
        4,IC5/5,NC5
`)).toEqual(['H2O', 'H2', 'NC4', 'IC5', 'NC5']);
    });

    it('stops the list at BANK=', () => {
        expect(components(`
COMPONENT DATA
  LIBID 1,H2O/2,H2/3,N2,&
        BANK=SIMSCI,PROCESS,SHLB=NONE
`)).toEqual(['H2O', 'H2', 'N2']);
    });

    it('reads a long multi-line list without truncating', () => {
        const list = components(`
COMPONENT DATA
  LIBID 1,H2O/2,H2/3,N2/4,H2S/5,NH3/6,C1/7,C2/8,C3/9,IC4/10,NC4/&
        11,IC5/12,NC5/13,NC6/14,CO/15,CO2/16,HCL/&
        17,NC7/18,NC8/19,NC9/20,NC10,&
        BANK=SIMSCI,PROCESS,SHLB=NONE
`);
        expect(list).toHaveLength(20);
        expect(list[0]).toBe('H2O');
        expect(list[19]).toBe('NC10');
    });

    it('records the libid for each component', () => {
        const { table } = build(`
COMPONENT DATA
  LIBID 1,H2O/2,H2
`);
        expect(table.getComponents().get('H2O')?.metadata?.libid).toBe(1);
        expect(table.getComponents().get('H2')?.metadata?.libid).toBe(2);
    });
});

describe('Component index validation', () => {
    const base = `
COMPONENT DATA
  LIBID 1,H2O/2,H2/3,N2

STREAM DATA
  PROP STRM=S1, TEMP=55

UNIT OPERATIONS
  FLASH UID=F1
    FEED S1
    PROD M=S2
`;

    it('accepts an index within range', () => {
        const list = errors(base + '    COMP=2\n');
        expect(list.filter(e => e.code === 'invalid-component-index')).toHaveLength(0);
    });

    it('flags an index past the end of the list', () => {
        const list = errors(base + '    COMP=9\n');
        const bad = list.filter(e => e.code === 'invalid-component-index');
        expect(bad).toHaveLength(1);
        expect(bad[0].message).toContain('9');
    });

    it('flags index 0', () => {
        const list = errors(base + '    COMP=0\n');
        expect(list.filter(e => e.code === 'invalid-component-index')).toHaveLength(1);
    });

    it('reads index/value pairs and ignores the values', () => {
        // `COMP=1,100` is component 1 with value 100 — not component 100.
        const list = errors(base + '    COMP=1,100\n');
        expect(list.filter(e => e.code === 'invalid-component-index')).toHaveLength(0);
    });

    it('ignores scientific notation values', () => {
        const list = errors(base + '    COMP=1,5.902515853E-02\n');
        expect(list.filter(e => e.code === 'invalid-component-index')).toHaveLength(0);
    });

    it('ignores a trailing arithmetic multiplier', () => {
        // `COMP=2 TIMES 100` — 100 is a multiplier, not a component.
        const list = errors(base + '    COMP=2 TIMES 100\n');
        expect(list.filter(e => e.code === 'invalid-component-index')).toHaveLength(0);
    });

    it('checks indices inside CPCT qualifiers', () => {
        const list = errors(base + '    CPCT(W,1,9)\n');
        const bad = list.filter(e => e.code === 'invalid-component-index');
        expect(bad).toHaveLength(1);
        expect(bad[0].message).toContain('9');
    });

    it('does nothing when no components are defined', () => {
        const list = errors(`
UNIT OPERATIONS
  FLASH UID=F1
    FEED A
    PROD M=B
    COMP=99
`);
        expect(list.filter(e => e.code === 'invalid-component-index')).toHaveLength(0);
    });
});
