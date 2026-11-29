/**
 * Tests for product/rate/fraction parameter hover documentation.
 */

import { PARAMETERS } from '../data/parameters';
import { getRichKeywordHover } from '../keywordHoverProvider';

const hoverText = (word: string): string => {
    const hover = getRichKeywordHover(word);
    return hover ? ((hover.contents as any).value as string) : '';
};

describe('Product and rate parameter documentation', () => {
    const expected: Array<[string, string]> = [
        ['DT', 'Temperature increase'],
        ['DTBB', 'Temperature below bubble point'],
        ['DTAD', 'Temperature above dew point'],
        ['DP', 'Pressure drop'],
        ['FACTOR', 'Feed co-factor'],
        ['DUTY', 'Net Enthalpy Increase'],
        ['FOVHD', 'Fraction overhead'],
        ['FBTMS', 'Fraction bottoms'],
        ['FPROD', 'Fraction product'],
        ['RBTMS', 'Rate Bottoms'],
        ['RPROD', 'Rate product'],
        ['XOVHD', 'Composition overhead'],
        ['XBTMS', 'Composition bottoms'],
        ['XPROD', 'Composition product']
    ];

    test.each(expected)('%s is documented as "%s"', (name, description) => {
        expect(PARAMETERS[name]).toBeDefined();
        expect(PARAMETERS[name].description).toBe(description);
    });

    test.each(expected)('%s produces a hover containing its description', (name, description) => {
        const text = hoverText(name);
        expect(text).toContain(name);
        expect(text).toContain(description);
    });

    it('is case insensitive', () => {
        expect(hoverText('fovhd')).toContain('Fraction overhead');
        expect(hoverText('rprod')).toContain('Rate product');
    });

    it('documents the fraction family as dimensionless', () => {
        for (const name of ['FOVHD', 'FBTMS', 'FPROD']) {
            expect(PARAMETERS[name].units.join(' ')).toMatch(/Dimensionless/i);
        }
    });

    it('documents the rate family with a rate basis', () => {
        for (const name of ['RBTMS', 'RPROD']) {
            expect(PARAMETERS[name].units.join(' ')).toMatch(/Rate basis/i);
        }
    });

    it('documents the composition family with a composition basis', () => {
        for (const name of ['XOVHD', 'XBTMS', 'XPROD']) {
            expect(PARAMETERS[name].units.join(' ')).toMatch(/Basis/i);
        }
    });
});

describe('PRODUCT statement documentation', () => {
    it('documents PRODUCT as a product stream specification', () => {
        expect(PARAMETERS['PRODUCT']).toBeDefined();
        expect(PARAMETERS['PRODUCT'].description).toMatch(/product stream specification/i);
    });

    it('produces a PRODUCT hover with phase selectors and syntax', () => {
        const text = hoverText('PRODUCT');
        expect(text).toContain('PRODUCT');
        expect(text).toContain('M = mixed');
        expect(text).toContain('V = vapor only');
        expect(text).toContain('L = liquid only');
        expect(text).toContain('OVHD');
        expect(text).toContain('BTMS');
    });

    it('explains that the declared phase is advisory', () => {
        expect(PARAMETERS['PRODUCT'].tip).toMatch(/advisory/i);
    });

    it('documents OVHD and BTMS as column product statements', () => {
        expect(PARAMETERS['OVHD'].description).toMatch(/overhead/i);
        expect(PARAMETERS['BTMS'].description).toMatch(/bottoms/i);
        expect(hoverText('OVHD')).toContain('Overhead');
        expect(hoverText('BTMS')).toContain('Bottoms');
    });

    it('keeps PROD and PRODUCT as separate entries', () => {
        expect(PARAMETERS['PROD']).toBeDefined();
        expect(PARAMETERS['PRODUCT']).toBeDefined();
        expect(PARAMETERS['PROD'].description).not.toBe(PARAMETERS['PRODUCT'].description);
    });
});
