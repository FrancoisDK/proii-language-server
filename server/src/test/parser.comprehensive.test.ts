/**
 * Comprehensive Parser Tests for PRO/II
 * Tests parsing of all major unit operation types and statements
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { TokenType } from '../types';

describe('Parser - Comprehensive Unit Operations', () => {
    describe('FLASH Unit', () => {
        test('parses basic FLASH unit with all parameters', () => {
            const input = `UNIT OPERATIONS
  FLASH UID F-1
    FEED INLET
    PROD V=VAPOR, L=LIQUID
    TEMP 100
    PRES 50
    ISOT YES`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
            const unitSection = ast.sections[0];
            expect(unitSection.sectionType).toBe('UNIT_OPERATIONS');
            expect(unitSection.statements.length).toBeGreaterThan(0);
        });

        describe('EQUIREACTOR Unit', () => {
            test('parses EQUIREACTOR as unit operation', () => {
                const input = `UNIT OPERATIONS
  EQUIREACTOR UID RX-1
        FEED FEED1
        PRODUCT V=V1`;

                const ast = new Parser(new Lexer(input).tokenize()).parse();
                const unitSection = ast.sections.find(s => s.sectionType === 'UNIT_OPERATIONS');
                expect(unitSection).toBeDefined();
                expect(unitSection?.statements.length).toBeGreaterThan(0);
            });
        });

        test('parses FLASH with multiple feeds', () => {
            const input = `UNIT OPERATIONS
  FLASH UID F-1
    FEED INLET1, INLET2
    PROD V=VAPOR, L=LIQUID`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
        });
    });

    describe('COLUMN Unit', () => {
        test('parses basic COLUMN with all parameters', () => {
            const input = `UNIT OPERATIONS
  COLUMN UID C-1
    NSTAGE 20
    FEED 10/INLET
    PROD D=DISTILLATE, B=BOTTOMS
    CONDENSER PARTIAL-V
    REBOILER KETTLE
    REFLUX 2.5
    DUTY 500000`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
        });

        test('parses COLUMN with multiple feeds at different stages', () => {
            const input = `UNIT OPERATIONS
  COLUMN UID C-1
    NSTAGE 30
    FEED 10/FEED1, 20/FEED2, 25/FEED3
    PROD D=TOP, B=BOTTOM
    REFLUX 3.0`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
        });
    });

    describe('HX Unit', () => {
        test('parses heat exchanger with hot/cold streams', () => {
            const input = `UNIT OPERATIONS
  HX UID HX-1
    FEED HOT-IN, COLD-IN
    PROD HOT-OUT, COLD-OUT
    DUTY 2.5E6
    DELT-MIN 10
    AREA 50`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
        });
    });

    describe('COMPRESSOR Unit', () => {
        test('parses compressor with efficiency', () => {
            const input = `UNIT OPERATIONS
  COMPRESSOR UID K-1
    FEED VAPOR-IN
    PROD VAPOR-OUT
    PRES 250
    EFF 0.75
    POLYTROPIC YES`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
        });
    });

    describe('PUMP Unit', () => {
        test('parses pump with head and efficiency', () => {
            const input = `UNIT OPERATIONS
  PUMP UID P-1
    FEED LIQUID-IN
    PROD LIQUID-OUT
    HEAD 100
    EFF 0.70
    NPSH 5`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
        });
    });

    describe('MIXER Unit', () => {
        test('parses mixer combining streams', () => {
            const input = `UNIT OPERATIONS
  MIXER UID M-1
    FEED STREAM1, STREAM2, STREAM3
    PROD MIXED`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
        });
    });

    describe('SPLITTER Unit', () => {
        test('parses splitter dividing stream', () => {
            const input = `UNIT OPERATIONS
  SPLITTER UID S-1
    FEED INLET
    PROD STREAM1, STREAM2
    FRAC 0.6, 0.4`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
        });
    });

    describe('Multi-line Statements', () => {
        test('parses statements with continuation character &', () => {
            const input = `UNIT OPERATIONS
  FLASH UID F-1 &
    FEED INLET &
    PROD V=VAPOR, L=LIQUID &
    TEMP 100 &
    PRES 50`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            // Should handle continuation properly
            expect(ast.sections.length).toBeGreaterThan(0);
        });
    });

    describe('Stream Data Section', () => {
        test('parses stream properties correctly', () => {
            const input = `STREAM DATA
  S1
    PROP IN
    COMP C1 C2
  S2
    PROP OUT
  S3
    PROP IN
    COMP C1=0.8, C2=0.2`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
            const streamSection = ast.sections[0];
            expect(streamSection.sectionType).toBe('STREAM_DATA');
        });
    });

    describe('Component Data Section', () => {
        test('parses component definitions', () => {
            const input = `COMPONENT DATA
  COMPONENT C1 / METHANE / &
    LIBID=2
    BANK=01
  COMPONENT C2 / ETHANE / &
    LIBID=3
    BANK=01`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
            const compSection = ast.sections[0];
            expect(compSection.sectionType).toBe('COMPONENT_DATA');
        });
    });

    describe('Thermodynamic Data Section', () => {
        test('parses thermodynamic method and set', () => {
            const input = `THERMODYNAMIC DATA
  METHOD SRK
  SET 1
  
COMPONENT DATA
  COMPONENT C1 / METHANE /
    LIBID=2`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
        });
    });

    describe('Print Section', () => {
        test('parses PRINT statements', () => {
            const input = `PRINT RESULTS`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
        });
    });

    describe('Edge Cases', () => {
        test('parses empty sections gracefully', () => {
            const input = `UNIT OPERATIONS`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
        });

        test('parses comments between statements', () => {
            const input = `STREAM DATA
  $ This is a comment
  S1 PROP(IN)
  % Another comment
  S2 PROP(OUT)

UNIT OPERATIONS
  $ Unit operations section
  FLASH UID F-1
    FEED S1
    PROD V=S2, L=S3`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThan(0);
        });

        test('parses complex PRO/II file with multiple sections', () => {
            const input = `**PROII SIMULATION**

COMPONENT DATA
  COMPONENT C1 / METHANE /
    LIBID=2
    BANK=01

STREAM DATA
  FEED1 PROP(IN) TEMP=25 PRES=101.325
  VAPOR PROP(OUT)
  LIQUID PROP(OUT)

THERMODYNAMIC DATA
  METHOD SRK
  SET 1

UNIT OPERATIONS
  FLASH UID FLASH1
    FEED FEED1
    PROD V=VAPOR, L=LIQUID
    TEMP 50
    PRES 101.325

PRINT RESULTS`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();

            expect(ast).toBeDefined();
            expect(ast.sections.length).toBeGreaterThanOrEqual(4);
        });
    });
});
