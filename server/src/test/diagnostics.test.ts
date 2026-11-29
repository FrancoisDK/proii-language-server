/**
 * Tests for the diagnostics and completion features added on top of the
 * existing validator: undefined streams, unknown statements, and
 * stream-name completion.
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable } from '../symbolTable';
import { Validator } from '../validator';
import { isStreamNameContext, getStreamNameCompletions } from '../completionProvider';

function validate(text: string) {
    const ast = new Parser(new Lexer(text).tokenize()).parse();
    const symbolTable = new SymbolTable();
    symbolTable.build(ast, text);
    return new Validator(ast, symbolTable, text).validate();
}

describe('Undefined stream diagnostics', () => {
    it('flags a stream used in FEED but never defined', () => {
        const errors = validate(`
STREAM DATA
NAME FEED1      ,REAL FEED   ,            ,            /*

UNIT OPERATIONS
FLASH UID=F1
  FEED FEED1, TYPO1
  PROD M=PROD1
`);
        const undefinedStreams = errors.filter(e => e.code === 'undefined-stream');
        const names = undefinedStreams.map(e => e.message);

        expect(names.some(m => m.includes('TYPO1'))).toBe(true);
        expect(names.some(m => m.includes('PROD1'))).toBe(true);
        expect(names.some(m => m.includes('FEED1'))).toBe(false);
    });

    it('does not flag streams declared in the NAME section', () => {
        const errors = validate(`
STREAM DATA
NAME FEED1      ,REAL FEED   ,            ,            /*
     PROD1      ,PRODUCT     ,            ,            /*

UNIT OPERATIONS
FLASH UID=F1
  FEED FEED1
  PROD M=PROD1
`);
        expect(errors.filter(e => e.code === 'undefined-stream')).toHaveLength(0);
    });

    it('does not treat a decimal feed rate as a stream name', () => {
        const errors = validate(`
STREAM DATA
NAME FOSL       ,FOSSIL      ,            ,            /*

UNIT OPERATIONS
FLASH UID=F1
  FEED FOSL,1.0
  PROD M=P1
`);
        const names = errors
            .filter(e => e.code === 'undefined-stream')
            .map(e => e.message);
        expect(names.some(m => m.includes('1.0'))).toBe(false);
    });
});

describe('Multi-stream FEED parsing', () => {
    it('parses every stream in a comma-separated FEED list', () => {
        const text = `
UNIT OPERATIONS
FLASH UID=F1
  FEED A, B, C
  PROD M=P1
`;
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        const unit = ast.sections
            .flatMap(s => s.statements)
            .find((s: any) => s.type === 'UnitOperation') as any;

        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['A', 'B', 'C']);
    });

    it('parses a FEED list split across continuation lines', () => {
        const text = `
UNIT OPERATIONS
FLASH UID=F1
  FEED FOSE,                     & $ Fossil effluent
       UCOE,                     & $ UCO effluent
       EX70                        $ Treat gas
  PROD M=P1
`;
        const ast = new Parser(new Lexer(text).tokenize()).parse();
        const unit = ast.sections
            .flatMap(s => s.statements)
            .find((s: any) => s.type === 'UnitOperation') as any;

        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['FOSE', 'UCOE', 'EX70']);
    });
});

describe('Unknown statement diagnostics', () => {
    it('flags a misspelled PRODUCT keyword', () => {
        const errors = validate(`
UNIT OPERATIONS
PUMP UID=FPUM
  FEED FOSF
  PRODOCT L=FPOU
`);
        const unknown = errors.filter(e => e.code === 'unknown-statement');
        expect(unknown).toHaveLength(1);
        expect(unknown[0].message).toContain('PRODOCT');
    });

    it('does not flag legitimate statements', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PRODUCT M=P1
  OPER TEMP=100, PRES=50
  DEFINE PRES AS STRM=A PRES
`);
        expect(errors.filter(e => e.code === 'unknown-statement')).toHaveLength(0);
    });

    it('does not flag continuation lines or arithmetic', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A,                     &
       B
  DEFINE PRES AS STRM=A PRES  &
         MINUS 0.5
`);
        expect(errors.filter(e => e.code === 'unknown-statement')).toHaveLength(0);
    });
});

describe('Required parameter diagnostics', () => {
    const missing = (text: string) =>
        validate(text).filter(e => e.code === 'missing-required-parameter');

    it('flags a FLASH without PRODUCT', () => {
        const errors = missing(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
`);
        expect(errors).toHaveLength(1);
        expect(errors[0].message).toContain('PRODUCT');
    });

    it('flags a FLASH without FEED', () => {
        const errors = missing(`
UNIT OPERATIONS
FLASH UID=F1
  PRODUCT M=P1
`);
        expect(errors[0].message).toContain('FEED');
    });

    it('flags a FLASH without UID', () => {
        const errors = missing(`
UNIT OPERATIONS
FLASH
  FEED A
  PRODUCT M=P1
`);
        expect(errors[0].message).toContain('UID');
    });

    it('accepts a complete FLASH', () => {
        expect(missing(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PRODUCT M=P1
`)).toHaveLength(0);
    });

    it('accepts PROD as satisfying PRODUCT', () => {
        expect(missing(`
UNIT OPERATIONS
MIXER UID=M1
  FEED A, B
  PROD M=C
`)).toHaveLength(0);
    });

    it('accepts OVHD/BTMS as satisfying PRODUCT for a COLUMN', () => {
        expect(missing(`
UNIT OPERATIONS
COLUMN UID=C1
  PARAMETER NSTAGE=20
  FEED A
  PRODUCT OVHD(M)=D, BTMS(M)=B
  PRES=10
`)).toHaveLength(0);
    });

    it('flags a SPLITTER without SPEC', () => {
        const errors = missing(`
UNIT OPERATIONS
SPLITTER UID=S1
  FEED A
  PRODUCT M=P1, M=P2
`);
        expect(errors).toHaveLength(1);
        expect(errors[0].message).toContain('SPEC');
    });

    it('treats "PRESSURE or PSPEC" as an either/or requirement', () => {
        const errors = missing(`
UNIT OPERATIONS
COLUMN UID=C1
  PARAMETER NSTAGE=20
  FEED A
  PRODUCT OVHD(M)=D, BTMS(M)=B
`);
        expect(errors).toHaveLength(1);
        expect(errors[0].message).toContain('PRESSURE or PSPEC');
    });

    it('does not treat flash types as unit operations', () => {
        const errors = missing(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PRODUCT M=P1
  ISOT TEMP=100
  ADIA PRES=5
`);
        expect(errors).toHaveLength(0);
    });

    it('reports the unit-operation line, not a sub-statement', () => {
        const errors = missing(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
`);
        expect(errors[0].line).toBe(3);
    });
});

describe('FEED/PRODUCT list parsing', () => {
    function unitOf(text: string) {
        const ast = parse(text);
        for (const section of ast.sections) {
            for (const stmt of section.statements) {
                if (stmt.type === 'UnitOperation') return stmt as any;
            }
        }
        return null;
    }

    function parse(text: string) {
        return new Parser(new Lexer(text).tokenize()).parse();
    }

    it('reads every name in a comma-separated FEED list', () => {
        const unit = unitOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A, B, C
  PROD M=P
`);
        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['A', 'B', 'C']);
    });

    it('reads a FEED list split across & continuations', () => {
        const unit = unitOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A,                     & $ first
       B,                     & $ second
       C                        $ third
  PROD M=P
`);
        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['A', 'B', 'C']);
    });

    it('reads a FEED list split across /& continuations', () => {
        const unit = unitOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A,1                   /& $ first
       B, 8                     $ second
  PROD M=P
`);
        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['A', 'B']);
    });

    it('treats a rate after a stream name as a rate, not a stream', () => {
        const unit = unitOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A,1.0
  PROD M=P
`);
        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['A']);
    });

    it('parses PRODUCT OVHD(W)=S with a basis qualifier', () => {
        const unit = unitOf(`
UNIT OPERATIONS
COLUMN UID=C1
  FEED A
  PRODUCT OVHD(W) =D,100      &
          BTMS    =B
`);
        expect(unit.productStreams.map((p: any) => p.streamName.name)).toEqual(['D', 'B']);
    });

    it('records CONREACTOR as the producer of its product streams', () => {
        const source = `STREAM DATA
NAME F1, Feed
UNIT OPERATIONS
CONREACTOR UID=R1
  FEED F1
  RXCALC MODEL=METHANATION
  REACTION METHANATION
  CONVERSION 0.8, 0, 0
  PRODUCT M=P1
MIXER UID=M1
  FEED P1
  PRODUCT M=P2`;
        const ast = new Parser(new Lexer(source).tokenize()).parse();
        const table = new SymbolTable();
        table.build(ast, source);
        expect(table.getUnit('R1')?.metadata?.unitType).toBe('CONREACTOR');
        expect(table.getDefinitionLocations(table.getStream('P1')!)).toMatchObject([{ line: 9 }]);
        expect(validate(source).map(d => d.code)).not.toContain('unknown-unit-operation');
    });

    it('keeps the unit block open across PARAMETER, PSPEC and TSIZE', () => {
        const unit = unitOf(`
UNIT OPERATIONS
COLUMN UID=C1
  PARAMETER TRAY=8, IO=15
  FEED A,1                   /& $ feed
       B, 8                   $ steam
  PRODUCT OVHD(W) =D,100      &
          BTMS    =B
  PSPEC PTOP=1.0
  TSIZE SECTION=1,8, SIEVE
  PRINT PROPTABLE=PART
`);
        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['A', 'B']);
        expect(unit.productStreams.map((p: any) => p.streamName.name)).toEqual(['D', 'B']);
    });

    it('does not read a NAME description as a product stream', () => {
        const unit = unitOf(`
UNIT OPERATIONS
FLASH UID=F1, NAME=SOUR WATER FROM CHPS
  FEED A
  PROD M=P
`);
        expect(unit.productStreams.map((p: any) => p.streamName.name)).toEqual(['P']);
    });

    it('keeps the UNIT OPERATIONS section open across an indented PRINT', () => {
        const ast = parse(`
UNIT OPERATIONS
COLUMN UID=C1
  FEED A
  PRINT PROPTABLE=PART
  ESTIMATE MODEL=SIMPLE
FLASH UID=F1
  FEED B
  PROD M=C
`);
        const units: any[] = [];
        for (const section of ast.sections) {
            for (const stmt of section.statements) {
                if (stmt.type === 'UnitOperation') units.push(stmt);
            }
        }
        expect(units.map(u => u.uid.name)).toEqual(['C1', 'F1']);
    });

    it('parses HOT / COLD side streams on a heat exchanger', () => {
        const unit = unitOf(`
UNIT OPERATIONS
HX UID=E1
  HOT  FEED=HHPL M=HFXO
  COLD FEED=FPOU M=FHXO
`);
        expect(unit.feedStreams.map((f: any) => f.streamName.name)).toEqual(['HHPL', 'FPOU']);
        expect(unit.productStreams.map((p: any) => p.streamName.name)).toEqual(['HFXO', 'FHXO']);
    });

    it('never registers punctuation as a stream name', () => {
        const unit = unitOf(`
UNIT OPERATIONS
HX UID=E1
  HOT  FEED=HHPL M=HFXO
`);
        const names = [
            ...unit.feedStreams.map((f: any) => f.streamName.name),
            ...unit.productStreams.map((p: any) => p.streamName.name)
        ];
        expect(names).not.toContain('=');
    });

    it('parses CALC, CONTROLLER and PIPE as unit operations', () => {
        const ast = parse(`
UNIT OPERATIONS
CALC UID=K1
  DEFINE X AS 1
CONTROLLER UID=TC1
  SPEC STRM=A TEMP VALUE=0
PIPE UID=P1
  FEED A
  PRODUCT M=B
`);
        const units: any[] = [];
        for (const section of ast.sections) {
            for (const stmt of section.statements) {
                if (stmt.type === 'UnitOperation') units.push(stmt);
            }
        }
        expect(units.map(u => u.statementType)).toEqual(['CALC', 'CONTROLLER', 'PIPE']);
    });
});

describe('Stream name completion', () => {    it('detects a FEED position', () => {
        expect(isStreamNameContext('  FEED ', 7)).toBe(true);
        expect(isStreamNameContext('  FEED A, ', 10)).toBe(true);
    });

    it('detects a PROD position with a phase selector', () => {
        expect(isStreamNameContext('  PROD M=', 9)).toBe(true);
        expect(isStreamNameContext('  PRODUCT V=', 12)).toBe(true);
    });

    it('detects a STRM= position', () => {
        expect(isStreamNameContext('  DEFINE PRES AS STRM=', 23)).toBe(true);
    });

    it('rejects non-stream positions', () => {
        expect(isStreamNameContext('  TEMP=', 7)).toBe(false);
        expect(isStreamNameContext('  FLASH UID=', 12)).toBe(false);
    });

    it('returns defined streams sorted, excluding already-used names', () => {
        const items = getStreamNameCompletions(['ZETA', 'ALPHA', 'BETA'], ['ALPHA']);
        expect(items.map(i => i.label)).toEqual(['BETA', 'ZETA']);
        expect(items[0].kind).toBeDefined();
    });
});
