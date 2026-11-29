/**
 * Tests for product/rate/fraction parameter hover documentation.
 */

import { PARAMETERS } from '../data/parameters';
import { getColumnReportHover, getRichKeywordHover, getTraySizingHover } from '../keywordHoverProvider';

it.each([
    ['    PRINT PROPTABLE=PART', 'PROPTABLE', 'enthalpy flows'],
    ['    PRINT PROPTABLES=BRIEF', 'PROPTABLES', 'volumetric flow rates'],
    ['    PRINT PROPTABLE=PART', 'PART', 'actual densities'],
    ['    PRINT PROPTABLES= & $ report level\n          ALL', 'ALL', 'standard densities']
])('documents the report level in %s', (source, keyword, expected) => {
    const lines = source.split('\n');
    const line = lines.length - 1;
    expect(getColumnReportHover(lines, line, lines[line].indexOf(keyword), keyword)?.contents)
        .toMatchObject({ value: expect.stringContaining(expected) });
});

it('does not interpret another PRINT setting or a comment as a column report level', () => {
    const line = '    PRINT INPUT=ALL $ PROPTABLE=PART';
    expect(getColumnReportHover([line], 0, line.indexOf('ALL'), 'ALL')).toBeNull();
    expect(getColumnReportHover([line], 0, line.indexOf('PART'), 'PART')).toBeNull();
});

it.each([
    ['    TSIZE SECTION=1,14, VALVE $ sizing'],
    ['    TSIZE SECTION=1,14, & $ sizing\n      VALVE, DMIN=3'],
    ['    TRATE VALVE, DIAMETER(TRAY,IN)=24']
])('documents the valve tray option in %s', source => {
    const lines = source.split('\n');
    const line = lines.length - 1;
    const hover = getTraySizingHover(lines, line, lines[line].indexOf('VALVE'), 'VALVE');
    expect(hover?.contents).toMatchObject({ value: expect.stringContaining('Selects valve trays') });
});

it('identifies VALVE as a tray valve qualifier in tray rating', () => {
    const line = '  TRATE V1, THICKNESS(VALVE,GAUGE)=16';
    const hover = getTraySizingHover([line], 0, line.indexOf('VALVE'), 'VALVE');
    expect(hover?.contents).toMatchObject({ value: expect.stringContaining('Tray valve qualifier') });
});

it.each([
    ['  TSIZE SECTION(2)=1,14, VALVE', 'SECTION', 'top and bottom trays'],
    ['  TSIZE SECTION=1,14, & $ more\n        PASSES=4', 'PASSES', '1, 2, or 4 passes'],
    ['  TRATE V4, PASSES=5', 'PASSES', '1 through 5 passes'],
    ['  TRATE V4, SPACING(TRAY,IN)=24', 'SPACING', '610 mm'],
    ['  TSIZE DPCALC=0', 'DPCALC', 'without updating the pressure profile'],
    ['  TRATE V1, DIAMETER(TRAY,IN)=24', 'V1', 'synonymous with `VALVE`'],
    ['  TRATE V4, DIAMETER(TRAY,IN)=24', 'V4', '10 gauge'],
    ['  TSIZE SIEVE', 'SIEVE', 'perforations'],
    ['  TSIZE CAP', 'CAP', 'bubble-cap']
])('documents tray settings in %s', (source, keyword, expected) => {
    const lines = source.split('\n');
    const line = lines.length - 1;
    const hover = getTraySizingHover(lines, line, lines[line].indexOf(keyword), keyword);
    expect(hover?.contents).toMatchObject({ value: expect.stringContaining(expected) });
});

it('does not use tray SECTION documentation in another statement', () => {
    const line = '  PACKING SECTION=1,14';
    expect(getTraySizingHover([line], 0, line.indexOf('SECTION'), 'SECTION')).toBeNull();
});

it('does not replace valve unit documentation or interpret a commented option', () => {
    expect(getTraySizingHover(['  VALVE UID=V1'], 0, 2, 'VALVE')).toBeNull();
    const line = '  TSIZE SECTION=1,14 $ VALVE';
    expect(getTraySizingHover([line], 0, line.indexOf('VALVE'), 'VALVE')).toBeNull();
    expect(hoverText('VALVE')).toContain('Pressure');
});

const hoverText = (word: string): string => {
    const hover = getRichKeywordHover(word);
    return hover ? ((hover.contents as any).value as string) : '';
};

it.each([
    ['TEFF', 'trayno, value'],
    ['CEFF', 'trayno, i, value'],
    ['CEFF', 'interpolates efficiencies between specified trays'],
    ['CEFF', 'Condensers and reboilers always use 1.0'],
    ['EFACTOR', 'EFACTOR 0.925'],
    ['DPCOL', 'Total column pressure drop']
])('documents %s for column inputs', (keyword, expected) => {
    expect(hoverText(keyword)).toContain(expected);
});

it.each(['OPER', 'OPERATION'])('documents operating conditions under %s', keyword => {
    expect(hoverText(keyword)).toContain('OPER EFF=70, PRES=62.0');
    expect(hoverText(keyword)).toContain('OPER HTEMP(C)=150');
});

it('describes HTEMP as the hot-side outlet temperature', () => {
    expect(hoverText('HTEMP')).toContain('Hot-side outlet temperature of a heat exchanger');
});

it.each([
    ['U', 'Overall heat transfer coefficient'],
    ['AREA', 'Effective heat transfer area'],
    ['XOPTION', 'mark the unit **Not Solved** if a temperature crossover is detected'],
    ['COUNTER', 'opposite directions'],
    ['COUNTERCURRENT', 'default for two-sided heat exchangers'],
    ['COCURRENT', 'same direction'],
    ['CONFIGURATION', 'FT=0.9'],
    ['FT', 'Do not enter it with either `TPASS` or `SPASS`'],
    ['TPASS', 'Except for `TPASS=SPASS=1`'],
    ['SPASS', 'the defaults are `TPASS=2` and `SPASS=1`']
])('documents %s for heat exchangers', (keyword, expected) => {
    expect(hoverText(keyword)).toContain(expected);
});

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
