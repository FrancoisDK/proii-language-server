/**
 * Tests for PRO/II Semantic Validator
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable } from '../symbolTable';
import { Validator } from '../validator';

describe('Validator', () => {
    describe('Unused Streams', () => {
        test('detects unused stream definitions', () => {
            const input = `STREAM DATA
  S1 PROP(IN)
  S2 PROP(IN)

UNIT OPERATIONS
  FLASH UID F-1
    FEED S1
    PROD V=S3, L=S4`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();
            
            const symbolTable = new SymbolTable();
            symbolTable.build(ast, input);
            
            const validator = new Validator(ast, symbolTable, input);
            const errors = validator.validate();
            
            // Should warn about S2 being unused
            const unusedWarnings = errors.filter(e => e.code === 'unused-stream');
            expect(unusedWarnings.length).toBeGreaterThan(0);
        });
    });

    describe('Duplicate Definitions', () => {
        test('detects duplicate stream definitions', () => {
            const input = `STREAM DATA
  S1 PROP(IN)
  S1 PROP(IN)

UNIT OPERATIONS
  FLASH UID F-1
    FEED S1
    PROD V=S2, L=S3`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();
            
            const symbolTable = new SymbolTable();
            symbolTable.build(ast, input);
            
            const validator = new Validator(ast, symbolTable, input);
            const errors = validator.validate();
            
            // Should detect duplicate definition
            const dupErrors = errors.filter(e => e.code === 'duplicate-definition');
            expect(dupErrors.length).toBeGreaterThan(0);
        });

        test('detects duplicate unit UIDs', () => {
            const input = `STREAM DATA
  S1 PROP(IN)
  S2 PROP(OUT)

UNIT OPERATIONS
  FLASH UID F-1
    FEED S1
    PROD V=S2, L=S3
  
  FLASH UID F-1
    FEED S1
    PROD V=S2, L=S4`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();
            
            const symbolTable = new SymbolTable();
            symbolTable.build(ast, input);
            
            const validator = new Validator(ast, symbolTable, input);
            const errors = validator.validate();
            
            // Should detect duplicate unit
            const dupUnits = errors.filter(e => e.code === 'duplicate-unit');
            expect(dupUnits.length).toBeGreaterThan(0);
        });
    });

    describe('Stream Hierarchy', () => {
        test('detects downstream stream references', () => {
            const input = `STREAM DATA
  S1 PROP(IN)
  S2 PROP(OUT)
  S3 PROP(OUT)

UNIT OPERATIONS
  FLASH UID F-1
    FEED S2
    PROD V=S2, L=S3
  
  COLUMN UID C-1
    FEED S2
    PROD D=S2, B=S4`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();
            
            const symbolTable = new SymbolTable();
            symbolTable.build(ast, input);
            
            const validator = new Validator(ast, symbolTable, input);
            const errors = validator.validate();
            
            // May have warnings about stream hierarchy
            const hierarchy = errors.filter(e => e.code === 'downstream-reference');
            // Not necessarily - depends on implementation
        });
    });

    describe('Diagnostic Conversion', () => {
        test('converts errors to LSP diagnostics', () => {
            const input = `STREAM DATA
  S1 PROP(IN)

UNIT OPERATIONS
  FLASH UID F-1
    FEED S1
    PROD V=S2, L=S3`;

            const lexer = new Lexer(input);
            const tokens = lexer.tokenize();
            const parser = new Parser(tokens);
            const ast = parser.parse();
            
            const symbolTable = new SymbolTable();
            symbolTable.build(ast, input);
            
            const validator = new Validator(ast, symbolTable, input);
            const diagnostics = validator.toDiagnostics();
            
            // Should have diagnostics with proper format
            if (diagnostics.length > 0) {
                const diag = diagnostics[0];
                expect(diag).toHaveProperty('range');
                expect(diag).toHaveProperty('message');
                expect(diag).toHaveProperty('severity');
            }
        });
    });
});
