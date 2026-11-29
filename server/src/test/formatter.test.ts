/**
 * Tests for the PRO/II document formatter.
 *
 * Formatting is whitespace-only, so the critical guarantees are:
 *   - no code or comment text is ever lost
 *   - the result is idempotent
 *   - continuation lines keep their own indentation
 */

import { TextDocument } from 'vscode-languageserver-textdocument';
import { formatDocument, DEFAULT_FORMAT_OPTIONS } from '../formatter';

function apply(text: string, options = {}): string {
    const doc = TextDocument.create('file:///t.inp', 'proii', 1, text);
    const edits = formatDocument(doc, options);
    const lines = text.split('\n');
    for (const e of edits) lines[e.range.start.line] = e.newText;
    return lines.join('\n');
}

const MESSY = [
    'COMPONENT DATA',
    'LIBID 1,H2O/2,H2',
    '',
    'UNIT OPERATIONS',
    'MIXER UID=M1, NAME=TEST MIXER',
    'FEED A,B',
    'PROD M=C',
    'FLASH UID=F1',
    '   FEED      A,                     & $ first',
    '             B                        $ second',
    '   PRODUCT   V=V1, L=L1',
    '   TEMP=100, PRES=50',
    '   ISO',
    'PRINT',
    'END'
].join('\n');

describe('Document formatter', () => {
    it('aligns unit operation keywords to column 3', () => {
        const out = apply(MESSY);
        expect(out).toContain('  MIXER       UID=M1');
        expect(out).toContain('  FLASH       UID=F1');
    });

    it('aligns parameters to column 5 and values to column 15', () => {
        const out = apply(MESSY);
        expect(out).toContain('    FEED      A,B');
        expect(out).toContain('    PROD      M=C');
        expect(out).toContain('    PRODUCT   V=V1, L=L1');
    });

    it('aligns unit sub-statements and keeps formatting after an indented PRINT', () => {
        const source = [
            ' UNIT OPERATIONS', 'FLASH UID=F1', 'FEED A', 'PROD M=B',
            '  ISOT TEMP=190', '  ADIA', '  ADIAB DP=0',
            '  SPEC STRM=B &', '             VALUE=1', '    PRINT PROPTABLE=PART',
            'FLASH UID=F2', '  METHOD SET=SRK', 'PRINT INPUT=COMPONENT', 'FORMAT IDNO=GEN', 'END'
        ].join('\n');
        const expected = [
            ' UNIT OPERATIONS', '  FLASH       UID=F1', '    FEED      A', '    PROD      M=B',
            '    ISOT      TEMP=190', '    ADIA', '    ADIAB     DP=0',
            '    SPEC      STRM=B &', '             VALUE=1', '    PRINT     PROPTABLE=PART',
            '  FLASH       UID=F2', '    METHOD    SET=SRK', 'PRINT INPUT=COMPONENT', 'FORMAT IDNO=GEN', 'END'
        ].join('\n');
        expect(apply(source)).toBe(expected);
        expect(apply(expected)).toBe(expected);
    });

    it('leaves KEYWORD=value compact', () => {
        const out = apply(MESSY);
        expect(out).toContain('    TEMP=100, PRES=50');
        expect(out).not.toContain('TEMP=     100');
    });

    it('preserves continuation lines and their comments', () => {
        const out = apply(MESSY);
        expect(out).toContain('             B                        $ second');
    });

    it('never loses comment text', () => {
        const out = apply(MESSY);
        expect(out).toContain('$ first');
        expect(out).toContain('$ second');
    });

    it('does not touch sections outside UNIT OPERATIONS', () => {
        const out = apply(MESSY);
        expect(out).toContain('LIBID 1,H2O/2,H2');
        expect(out).toContain('COMPONENT DATA');
        expect(out).toContain('PRINT');
        expect(out).toContain('END');
    });

    it('is idempotent', () => {
        const once = apply(MESSY);
        const twice = apply(once);
        expect(twice).toBe(once);
    });

    it('expands tabs', () => {
        const out = apply('UNIT OPERATIONS\n\tMIXER UID=M1\n');
        expect(out).not.toContain('\t');
        expect(out).toContain('  MIXER       UID=M1');
    });

    it('expands tabs in every section, not just UNIT OPERATIONS', () => {
        const out = apply([
            'COMPONENT DATA',
            '\tLIBID 1,H2O/2,H2',
            'STREAM DATA',
            '\tPROP STRM=FOSF, TEMP=55',
            '\t\tRATE(W)=100',
            'THERMODYNAMIC DATA',
            '\tMETHOD SET=SRK-LP',
            'UNIT OPERATIONS',
            '\tFLASH UID=F1',
            ''
        ].join('\n'));

        expect(out).not.toContain('\t');
        expect(out).toContain('    LIBID 1,H2O/2,H2');
        expect(out).toContain('    PROP STRM=FOSF, TEMP=55');
        expect(out).toContain('        RATE(W)=100');
        expect(out).toContain('    METHOD SET=SRK-LP');
    });

    it('expands tabs on continuation and comment lines', () => {
        const out = apply([
            'UNIT OPERATIONS',
            '  FLASH UID=F1',
            '    FEED A,\t& $ first',
            '\t\tB',
            '\t$ a comment line',
            ''
        ].join('\n'));

        expect(out).not.toContain('\t');
    });

    it('realigns values after expanding a mid-line tab', () => {
        // A tab used to reach the value column must not shift the columns.
        const out = apply([
            'UNIT OPERATIONS',
            '  FLASH\tUID=F1',
            '    FEED\tA',
            '    PROD\tM=B',
            ''
        ].join('\n'));

        const lines = out.split('\n');
        expect(lines[1].indexOf('UID=')).toBe(14); // 0-based → column 15
        expect(lines[2].indexOf('A')).toBe(14);
        expect(lines[3].indexOf('M=')).toBe(14);
    });

    it('honours a custom tabSize when expanding tabs', () => {
        const out = apply('COMPONENT DATA\n\tLIBID 1,H2O\n', { tabSize: 2 });
        expect(out).toContain('  LIBID 1,H2O');
    });

    it('respects custom column settings', () => {
        const out = apply(MESSY, {
            unitStartColumn: 1,
            parameterStartColumn: 3,
            valueColumn: 20
        });
        expect(out).toContain('MIXER');
        expect(out).toMatch(/^MIXER\s+UID=M1/m);
    });

    it('leaves an already-formatted deck unchanged', () => {
        const formatted = apply(MESSY);
        const doc = TextDocument.create('file:///t.inp', 'proii', 1, formatted);
        expect(formatDocument(doc)).toHaveLength(0);
    });

    it('exposes sensible defaults', () => {
        expect(DEFAULT_FORMAT_OPTIONS.unitStartColumn).toBe(3);
        expect(DEFAULT_FORMAT_OPTIONS.parameterStartColumn).toBe(5);
        expect(DEFAULT_FORMAT_OPTIONS.valueColumn).toBe(15);
        expect(DEFAULT_FORMAT_OPTIONS.commentColumn).toBe(43);
    });
});
