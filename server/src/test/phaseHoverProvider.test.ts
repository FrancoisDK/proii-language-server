/**
 * Tests for the phase selector hover (M=, V=, L= in PRODUCT/PROD specs).
 */

import { getPhaseSelectorHover, findOwningStatement } from '../phaseHoverProvider';

const hoverText = (hover: ReturnType<typeof getPhaseSelectorHover>): string =>
    hover ? ((hover.contents as any).value as string) : '';

describe('Phase Selector Hover', () => {
    describe('findOwningStatement', () => {
        it('returns the keyword on the same line', () => {
            const lines = ['    PROD      M=ELM1'];
            expect(findOwningStatement(lines, 0)).toBe('PROD');
        });

        it('follows continuation markers back to the statement', () => {
            const lines = [
                '    FOVHD     16,16,0                  /& $ HCl to HCLR',
                "              1,15,1 / 17,999,1           $ All other comp's to DHCL"
            ];
            expect(findOwningStatement(lines, 1)).toBe('FOVHD');
        });

        it('follows plain & continuations', () => {
            const lines = [
                '    PRODUCT   M=MIX1, &',
                '              V=VAP1'
            ];
            expect(findOwningStatement(lines, 1)).toBe('PRODUCT');
        });

        it('does not cross a non-continued line', () => {
            const lines = [
                '    FEED      CHPW',
                '    PROD      M=ELM1'
            ];
            expect(findOwningStatement(lines, 1)).toBe('PROD');
        });
    });

    describe('PRODUCT / PROD specifications', () => {
        it('describes M as mixed', () => {
            const lines = ['    PROD      M=ELM1'];
            const hover = getPhaseSelectorHover(lines, 0, 'M', 14);
            const text = hoverText(hover);

            expect(hover).not.toBeNull();
            expect(text).toContain('Phase selector: M');
            expect(text).toContain('Mixed');
            expect(text).toContain(
                'Defined phases are mixed (`M`), vapor only (`V`), or liquid only (`L`).'
            );
        });

        it('describes V as vapor only', () => {
            const lines = ['    PRODUCT   V=VAP1'];
            const text = hoverText(getPhaseSelectorHover(lines, 0, 'V', 14));
            expect(text).toContain('Vapor only');
        });

        it('describes L as liquid only', () => {
            const lines = ['    PRODUCT   L=LIQ1'];
            const text = hoverText(getPhaseSelectorHover(lines, 0, 'L', 14));
            expect(text).toContain('Liquid only');
        });

        it('works on a continuation line of a PRODUCT statement', () => {
            const lines = [
                '    PRODUCT   M=MIX1, &',
                '              V=VAP1'
            ];
            const text = hoverText(getPhaseSelectorHover(lines, 1, 'V', 14));
            expect(text).toContain('Vapor only');
        });

        it('works for OVHD/BTMS product statements', () => {
            const lines = ['    OVHD      M=DHCL'];
            const text = hoverText(getPhaseSelectorHover(lines, 0, 'M', 14));
            expect(text).toContain('Mixed');
        });
    });

    describe('non-product contexts are ignored', () => {
        it('ignores basis qualifiers such as RATE(M)', () => {
            const lines = ['    RESULT    ID=UCOF-RATE    STRM=UCOF RATE(W,TM/D)'];
            expect(getPhaseSelectorHover(lines, 0, 'W', 44)).toBeNull();
        });

        it('ignores FOVHD(M) basis qualifier', () => {
            const lines = ['    FOVHD(M)  1,1,0 / 3,999,0'];
            expect(getPhaseSelectorHover(lines, 0, 'M', 10)).toBeNull();
        });

        it('ignores a selector letter that is not followed by =', () => {
            const lines = ['    PROD      MIX1'];
            expect(getPhaseSelectorHover(lines, 0, 'M', 14)).toBeNull();
        });

        it('ignores selectors outside a product statement', () => {
            const lines = ['    FEED      M=FEED1'];
            expect(getPhaseSelectorHover(lines, 0, 'M', 14)).toBeNull();
        });

        it('ignores unknown letters', () => {
            const lines = ['    PROD      X=THING'];
            expect(getPhaseSelectorHover(lines, 0, 'X', 14)).toBeNull();
        });
    });
});
