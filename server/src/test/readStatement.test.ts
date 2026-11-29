/**
 * Tests for READ statement resolution.
 *
 * The cases mirror the worked example on manual p. 35, where the input file is
 * named C1.DAT:
 *
 *   READ SOUR      → SOUR.DAT
 *   READ .THR      → C1.THR
 *   READ SOUR.THR  → SOUR.THR
 *   READ C1.DAT    → error, the input file cannot read itself
 */

import { resolveReadName, findReadReferences } from '../readStatement';

describe('READ file-name rules', () => {
    const input = 'C1.DAT';

    it('defaults an omitted extension to the input file extension', () => {
        expect(resolveReadName('SOUR', input).resolved).toBe('SOUR.DAT');
    });

    it('defaults an omitted prefix to the input file prefix', () => {
        expect(resolveReadName('.THR', input).resolved).toBe('C1.THR');
    });

    it('keeps a fully qualified name unchanged', () => {
        expect(resolveReadName('SOUR.THR', input).resolved).toBe('SOUR.THR');
    });

    it('flags a statement that names the input file itself', () => {
        expect(resolveReadName('C1.DAT', input).selfReference).toBe(true);
    });

    it('does not flag a different file as a self reference', () => {
        expect(resolveReadName('SOUR', input).selfReference).toBe(false);
    });

    it('is case insensitive when detecting a self reference', () => {
        expect(resolveReadName('c1.dat', input).selfReference).toBe(true);
    });

    it('keeps a directory prefix', () => {
        expect(resolveReadName('lib/SOUR', input).resolved).toBe('lib/SOUR.DAT');
    });

    it('applies the prefix rule inside a directory', () => {
        expect(resolveReadName('lib/.THR', input).resolved).toBe('lib/C1.THR');
    });

    it('handles an input file with no extension', () => {
        expect(resolveReadName('SOUR', 'C1').resolved).toBe('SOUR');
    });

    it('handles a dotted input file name', () => {
        expect(resolveReadName('.THR', 'U400.INP').resolved).toBe('U400.THR');
    });
});

describe('READ statement discovery', () => {
    it('finds a READ statement and its file name range', () => {
        const refs = findReadReferences('TITLE\nREAD SOUR.DAT\nSTREAM DATA\n');
        expect(refs).toHaveLength(1);
        expect(refs[0].written).toBe('SOUR.DAT');
        expect(refs[0].line).toBe(1);
        expect(refs[0].startCharacter).toBe(5);
        expect(refs[0].endCharacter).toBe(13);
    });

    it('finds an indented READ statement', () => {
        const refs = findReadReferences('  READ SOUR\n');
        expect(refs).toHaveLength(1);
        expect(refs[0].startCharacter).toBe(7);
    });

    it('ignores a commented-out READ statement', () => {
        const refs = findReadReferences('$ READ SOUR.DAT\n');
        expect(refs).toHaveLength(0);
    });

    it('ignores a READ that is not the first word on the line', () => {
        const refs = findReadReferences('PRINT READ=ALL\n');
        expect(refs).toHaveLength(0);
    });

    it('finds several READ statements', () => {
        const refs = findReadReferences('READ A\nREAD B\nREAD C\n');
        expect(refs.map(r => r.written)).toEqual(['A', 'B', 'C']);
    });

    it('is case insensitive', () => {
        const refs = findReadReferences('read SOUR.DAT\n');
        expect(refs).toHaveLength(1);
    });
});
