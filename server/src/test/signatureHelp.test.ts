/**
 * Tests for signature help on PRO/II basis qualifiers.
 */

import { getSignatureHelp, findQualifierAt } from '../signatureHelpProvider';

describe('findQualifierAt', () => {
    it('finds the qualifier whose parentheses contain the cursor', () => {
        const line = '    RESULT ID=X STRM=UCOF RATE(W,TM/D)';
        const found = findQualifierAt(line, line.indexOf('W') + 1);
        expect(found).not.toBeNull();
        expect(found!.name).toBe('RATE');
        expect(found!.argIndex).toBe(0);
    });

    it('reports the argument index after a comma', () => {
        const line = 'RATE(W,TM/D)';
        const found = findQualifierAt(line, line.indexOf('TM') + 1);
        expect(found!.argIndex).toBe(1);
    });

    it('returns null outside parentheses', () => {
        expect(findQualifierAt('TEMP=100', 8)).toBeNull();
    });

    it('returns null when the parenthesis is already closed', () => {
        expect(findQualifierAt('RATE(W) VALUE=1', 15)).toBeNull();
    });
});

describe('Signature help', () => {
    function help(line: string, at: number) {
        return getSignatureHelp(line, at);
    }

    it('describes RATE with basis and units', () => {
        const line = 'RATE(W,TM/D)';
        const result = help(line, line.indexOf('W') + 1);
        expect(result).not.toBeNull();
        expect(result!.signatures[0].label).toBe('RATE(basis, units)');
        expect(result!.activeParameter).toBe(0);
    });

    it('advances the active parameter after a comma', () => {
        const line = 'RATE(W,TM/D)';
        const result = help(line, line.indexOf('TM') + 1);
        expect(result!.activeParameter).toBe(1);
    });

    it('describes PRES units', () => {
        const line = 'PRES(BAR)=5';
        const result = help(line, 8);
        expect(result!.signatures[0].label).toBe('PRES(units)');
    });

    it('describes a numeric TEMP argument as a tray index', () => {
        const line = 'DEFINE TEMP(3) AS CALC=HDST R(11)';
        const result = help(line, line.indexOf('3') + 1);
        expect(result!.signatures[0].label).toBe('TEMP(index)');
    });

    it('describes a unit TEMP argument as a basis', () => {
        const line = 'TEMP(C)=100';
        const result = help(line, line.indexOf('C') + 1);
        expect(result!.signatures[0].label).toBe('TEMP(basis)');
    });

    it('describes OVHD basis', () => {
        const line = 'PRODUCT OVHD(W) =SOVD,100';
        const result = help(line, line.indexOf('W') + 1);
        expect(result!.signatures[0].label).toBe('OVHD(basis)');
    });

    it('describes CEFF basis', () => {
        const line = 'CEFF(VAPORIZATION)';
        const result = help(line, 8);
        expect(result!.signatures[0].label).toBe('CEFF(basis)');
    });

    it('describes CPCT with three arguments', () => {
        const line = 'CPCT(W,1,2)';
        const result = help(line, line.indexOf('2') + 1);
        expect(result!.signatures[0].label).toBe('CPCT(basis, component, component)');
        expect(result!.activeParameter).toBe(2);
    });

    it('describes SRXSTR with reaction and streams', () => {
        const line = 'SRXSTR(SWR,FOSE,FOSE)';
        const result = help(line, line.indexOf('FOSE') + 1);
        expect(result!.signatures[0].label).toBe('SRXSTR(reaction, stream, stream)');
    });

    it('describes a numeric FEED argument as a tray index', () => {
        const line = 'DEFINE FEED(1) AS 1.0 DIVIDE 19';
        const result = help(line, line.indexOf('1') + 1);
        expect(result!.signatures[0].label).toBe('FEED(index)');
    });

    it('returns null for an unknown qualifier', () => {
        expect(help('SOMETHING(X)', 11)).toBeNull();
    });

    it('returns null outside parentheses', () => {
        expect(help('TEMP=100', 8)).toBeNull();
    });
});
