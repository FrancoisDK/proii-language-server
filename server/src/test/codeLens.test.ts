/**
 * Tests for the code lens provider.
 */

import { TextDocument } from 'vscode-languageserver-textdocument';
import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable } from '../symbolTable';
import { buildCodeLenses } from '../codeLensProvider';

const SOURCE = `STREAM DATA
NAME FEED1      ,REAL FEED   ,            ,            /*
     PROD1      ,PRODUCT     ,            ,            /*

UNIT OPERATIONS
MIXER UID=M1
  FEED FEED1, FEED2
  PROD M=PROD1
FLASH UID=F1
  FEED PROD1
  PRODUCT V=V1, L=L1
`;

function lensesFor(text: string, options = {}) {
    const doc = TextDocument.create('file:///t.inp', 'proii', 1, text);
    const ast = new Parser(new Lexer(text).tokenize()).parse();
    const table = new SymbolTable();
    table.build(ast, text);
    return buildCodeLenses(doc, table, ast, options);
}

describe('Code lens', () => {
    it('annotates each unit operation with feed and product counts', () => {
        const lenses = lensesFor(SOURCE);
        const titles = lenses.map(l => l.command!.title);

        expect(titles).toContain('MIXER · 2 feeds · 1 product');
        expect(titles).toContain('FLASH · 1 feed · 2 products');
    });

    it('uses singular wording for one feed / one product', () => {
        const lenses = lensesFor(SOURCE);
        const mixer = lenses.find(l => l.command!.title.startsWith('MIXER'));
        expect(mixer!.command!.title).toContain('2 feeds');
        expect(mixer!.command!.title).toContain('1 product');
        expect(mixer!.command!.title).not.toContain('1 products');
    });

    it('annotates stream declarations with usage counts', () => {
        const lenses = lensesFor(SOURCE);
        const titles = lenses.map(l => l.command!.title);
        expect(titles.some(t => /^\d+ uses? · REAL FEED/.test(t))).toBe(true);
    });

    it('includes the stream description when available', () => {
        const lenses = lensesFor(SOURCE);
        const titles = lenses.map(l => l.command!.title);
        expect(titles.some(t => t.includes('REAL FEED'))).toBe(true);
    });

    it('places the lens on the unit-operation line', () => {
        const lenses = lensesFor(SOURCE);
        const mixer = lenses.find(l => l.command!.title.startsWith('MIXER'));
        const lines = SOURCE.split('\n');
        expect(lines[mixer!.range.start.line]).toContain('MIXER UID=M1');
    });

    it('can disable unit summaries', () => {
        const lenses = lensesFor(SOURCE, { showUnitSummary: false });
        expect(lenses.some(l => /feeds?/.test(l.command!.title))).toBe(false);
    });

    it('can disable stream usage', () => {
        const lenses = lensesFor(SOURCE, { showStreamUsage: false });
        expect(lenses.some(l => /uses?/.test(l.command!.title))).toBe(false);
    });

    it('returns no lenses when both options are disabled', () => {
        const lenses = lensesFor(SOURCE, {
            showUnitSummary: false,
            showStreamUsage: false
        });
        expect(lenses).toHaveLength(0);
    });

    it('produces no lenses without an AST', () => {
        const doc = TextDocument.create('file:///t.inp', 'proii', 1, SOURCE);
        const ast = new Parser(new Lexer(SOURCE).tokenize()).parse();
        const table = new SymbolTable();
        table.build(ast, SOURCE);
        const lenses = buildCodeLenses(doc, table, null, { showStreamUsage: false });
        expect(lenses).toHaveLength(0);
    });

    it('lenses are informational (no command id)', () => {
        const lenses = lensesFor(SOURCE);
        expect(lenses.length).toBeGreaterThan(0);
        for (const lens of lenses) {
            expect(lens.command!.command).toBe('');
        }
    });
});
