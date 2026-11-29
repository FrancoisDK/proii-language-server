/**
 * Tests for the statement scanner and the three providers built on it:
 * folding ranges, selection ranges and inlay hints.
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable } from '../symbolTable';
import {
    scanDocument,
    sectionHeaderType,
    isUnitStart,
    stripComment,
    endsWithContinuation,
    findUnitAtLine,
    findSectionAtLine,
    findStatementAtLine
} from '../statementScanner';
import { getFoldingRanges } from '../foldingProvider';
import { getSelectionRanges } from '../selectionRangeProvider';
import { getInlayHints } from '../inlayHintProvider';

function symbolsOf(text: string): SymbolTable {
    const ast = new Parser(new Lexer(text).tokenize()).parse();
    const table = new SymbolTable();
    table.build(ast, text);
    return table;
}

describe('Statement scanner', () => {
    it('strips $, % and /* comments but respects quotes', () => {
        expect(stripComment('TEMP=100 $ note')).toBe('TEMP=100 ');
        expect(stripComment('TEMP=100 % note')).toBe('TEMP=100 ');
        expect(stripComment('TEMP=100 /* note')).toBe('TEMP=100 ');
        expect(stripComment("NAME='A $ B'")).toBe("NAME='A $ B'");
    });

    it('detects trailing and leading continuations', () => {
        expect(endsWithContinuation('FEED A,   & $ note')).toBe(true);
        expect(endsWithContinuation('FEED A,   /& $ note')).toBe(true);
        expect(endsWithContinuation('FEED A')).toBe(false);
    });

    it('recognises section headers only at column 0', () => {
        expect(sectionHeaderType('UNIT OPERATIONS')).toBe('UNIT_OPERATIONS');
        expect(sectionHeaderType('COMPONENT DATA')).toBe('COMPONENT_DATA');
        expect(sectionHeaderType('END')).toBe('END');
        // An indented PRINT is a unit-operation sub-statement.
        expect(sectionHeaderType('    PRINT     PROPTABLE=PART')).toBeNull();
        expect(sectionHeaderType('  PRINT       INPUT=COMPONENT')).toBeNull();
    });

    it('recognises unit starts but not continuation lines', () => {
        expect(isUnitStart('  FLASH       UID=F1')).toBe(true);
        expect(isUnitStart('  COLUMN      UID=C1')).toBe(true);
        // A continuation line that happens to begin with a unit keyword.
        expect(isUnitStart('              CALC=HDST R(17)')).toBe(false);
        expect(isUnitStart('    FEED      A')).toBe(false);
    });

    it('keeps the unit block open across an indented PRINT', () => {
        const doc = scanDocument(`
UNIT OPERATIONS
  COLUMN UID=C1
    FEED A
    PRINT PROPTABLE=PART
    ESTIMATE MODEL=SIMPLE
  FLASH UID=F1
    FEED B
    PROD M=C
`);
        const units = doc.sections.find(s => s.type === 'UNIT_OPERATIONS')!.units;
        expect(units.map(u => u.uid)).toEqual(['C1', 'F1']);
        expect(units[0].statements.map(s => s.keyword)).toEqual(['FEED', 'PRINT', 'ESTIMATE']);
    });

    it('joins continuation lines into one statement', () => {
        const doc = scanDocument(`
UNIT OPERATIONS
  FLASH UID=F1
    FEED A,                     & $ first
         B                        $ second
    PROD M=C
`);
        const unit = doc.sections[0].units[0];
        const feed = unit.statements.find(s => s.keyword === 'FEED')!;
        expect(feed.line).toBe(4);
        expect(feed.endLine).toBe(5);
    });

    it('does not let a unit swallow the comment banner that follows it', () => {
        const doc = scanDocument(`
UNIT OPERATIONS
  FLASH UID=F1
    FEED A
    PROD M=B
$------------ NEXT SECTION --------
  FLASH UID=F2
    FEED B
    PROD M=C
`);
        const units = doc.sections[0].units;
        expect(units[0].endLine).toBe(5);
        expect(units[1].line).toBe(7);
    });

    it('finds the unit, section and statement at a line', () => {
        const doc = scanDocument(`
UNIT OPERATIONS
  FLASH UID=F1
    FEED A
    PROD M=B
`);
        expect(findUnitAtLine(doc, 4)?.uid).toBe('F1');
        expect(findSectionAtLine(doc, 4)?.type).toBe('UNIT_OPERATIONS');
        expect(findStatementAtLine(doc, 4)?.keyword).toBe('FEED');
    });
});

describe('Folding ranges', () => {
    const text = `
COMPONENT DATA
  LIBID 1,H2O/2,H2

UNIT OPERATIONS
  FLASH UID=F1
    FEED A,                     & $ first
         B
    PROD M=C
  FLASH UID=F2
    FEED C
    PROD M=D
`;

    it('folds sections and unit blocks', () => {
        const ranges = getFoldingRanges(text);
        // COMPONENT DATA (line 2) and UNIT OPERATIONS (line 5) both fold.
        expect(ranges.some(r => r.startLine === 1)).toBe(true);
        expect(ranges.some(r => r.startLine === 4)).toBe(true);
    });

    it('folds a multi-line statement', () => {
        const ranges = getFoldingRanges(text);
        // FEED A, & / B spans lines 7-8 (0-based 6-7).
        expect(ranges.some(r => r.startLine === 6 && r.endLine === 7)).toBe(true);
    });

    it('folds runs of three or more comment lines', () => {
        const ranges = getFoldingRanges(`$ one
$ two
$ three
$ four
UNIT OPERATIONS
`);
        const comment = ranges.find(r => r.kind === 'comment');
        expect(comment).toBeDefined();
        expect(comment!.startLine).toBe(0);
        expect(comment!.endLine).toBe(3);
    });

    it('does not fold a two-line comment run', () => {
        const ranges = getFoldingRanges(`$ one
$ two
UNIT OPERATIONS
`);
        expect(ranges.some(r => r.kind === 'comment')).toBe(false);
    });

    it('returns no ranges for an empty document', () => {
        expect(getFoldingRanges('')).toEqual([]);
    });
});

describe('Selection ranges', () => {
    const text = `UNIT OPERATIONS
  FLASH UID=F1
    FEED A
    PROD M=B
`;

    it('expands word → line → unit → section → document', () => {
        const [range] = getSelectionRanges(text, [{ line: 2, character: 10 }]);

        const chain: string[] = [];
        let current = range;
        while (current) {
            chain.push(`${current.range.start.line}-${current.range.end.line}`);
            current = current.parent!;
        }

        // word (2), line (2), unit block (1-3), section (0-3), document (0-4)
        expect(chain[0]).toBe('2-2');
        expect(chain).toContain('1-3');
        expect(chain).toContain('0-3');
        expect(chain[chain.length - 1]).toBe('0-4');
    });

    it('starts at the identifier under the cursor', () => {
        const [range] = getSelectionRanges(text, [{ line: 2, character: 10 }]);
        expect(range.range.start.character).toBe(9);
        expect(range.range.end.character).toBe(10);
    });

    it('handles multiple positions', () => {
        const ranges = getSelectionRanges(text, [
            { line: 2, character: 10 },
            { line: 3, character: 10 }
        ]);
        expect(ranges).toHaveLength(2);
    });
});

describe('Inlay hints', () => {
    const text = `STREAM DATA
NAME FEED1      ,REAL FEED   ,            ,            /*
     PROD1      ,PRODUCT     ,            ,            /*

UNIT OPERATIONS
FLASH UID=F1
  FEED FEED1
  PROD M=PROD1
`;

    const fullRange = { start: { line: 0, character: 0 }, end: { line: 100, character: 0 } };

    it('shows the stream description on a FEED line', () => {
        const hints = getInlayHints(text, symbolsOf(text), fullRange);
        const labels = hints.map(h => h.label);
        expect(labels.some(l => String(l).includes('REAL FEED'))).toBe(true);
    });

    it('shows the stream description on a PROD line', () => {
        const hints = getInlayHints(text, symbolsOf(text), fullRange);
        const labels = hints.map(h => String(h.label));
        expect(labels.some(l => l.includes('PRODUCT'))).toBe(true);
    });

    it('does not annotate a line that already has a comment', () => {
        const annotated = `STREAM DATA
NAME FEED1      ,REAL FEED   ,            ,            /*

UNIT OPERATIONS
FLASH UID=F1
  FEED FEED1                  $ already annotated
  PROD M=PROD1
`;
        const hints = getInlayHints(annotated, symbolsOf(annotated), fullRange);
        const feedHint = hints.find(h => h.position.line === 5);
        expect(feedHint).toBeUndefined();
    });

    it('respects the range it is given', () => {
        const hints = getInlayHints(text, symbolsOf(text), {
            start: { line: 0, character: 0 },
            end: { line: 2, character: 0 }
        });
        expect(hints.every(h => h.position.line <= 2)).toBe(true);
    });

    it('truncates long descriptions', () => {
        const long = `STREAM DATA
NAME FEED1      ,A VERY LONG DESCRIPTION THAT GOES ON AND ON,  ,  /*

UNIT OPERATIONS
FLASH UID=F1
  FEED FEED1
  PROD M=FEED1
`;
        const hints = getInlayHints(long, symbolsOf(long), fullRange, {
            streamDescriptions: true,
            unitTypes: false,
            maxDescriptionLength: 12
        });
        expect(hints.length).toBeGreaterThan(0);
        expect(String(hints[0].label).trim().endsWith('…')).toBe(true);
    });

    it('can be disabled per hint kind', () => {
        const none = getInlayHints(text, symbolsOf(text), fullRange, {
            streamDescriptions: false,
            unitTypes: false,
            maxDescriptionLength: 40
        });
        expect(none).toEqual([]);
    });
});
