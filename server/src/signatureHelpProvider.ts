/**
 * PRO/II Signature Help
 *
 * PRO/II uses parenthesised qualifiers to give a parameter a basis:
 *
 *   RATE(W)              mass rate
 *   RATE(W,TM/D)         mass rate in tonnes per day
 *   PRES(BAR)            pressure in bar
 *   TEMP(3)              temperature of tray 3
 *   OVHD(W)              overhead on a mass basis
 *   COMP(M)              composition on a molar basis
 *   CEFF(VAPORIZATION)   column efficiency basis
 *
 * The provider fires while the cursor is inside the parentheses and describes
 * the qualifier's arguments.
 */

import {
    SignatureHelp,
    SignatureInformation,
    ParameterInformation
} from 'vscode-languageserver/node';

interface QualifierSpec {
    /** One-line summary shown above the signature. */
    summary: string;
    /** Argument labels, in order. */
    parameters: string[];
    /** Documentation for each argument, aligned with `parameters`. */
    docs: string[];
}

/**
 * Qualifiers whose arguments are a fixed, documented set.
 *
 * Numeric qualifiers (`TEMP(3)`, `PRES(3)`, `FEED(1)`, `P(1)`, `R(1)`) are
 * handled separately because their argument is a tray, stage or register
 * index rather than a keyword.
 */
const QUALIFIERS: Record<string, QualifierSpec> = {
    RATE: {
        summary: 'Rate basis for a stream or product specification.',
        parameters: ['basis', 'units'],
        docs: [
            'Basis of the rate: `M` (molar), `W` (mass), `V` (volumetric), `WT` (weight), `GV` (gas volume), `LV` (liquid volume).',
            'Optional units, e.g. `TM/D`, `TM/H`, `KG/S`, `KG/H`, `LB/HR`.'
        ]
    },
    PRES: {
        summary: 'Pressure basis for a specification.',
        parameters: ['units'],
        docs: [
            'Pressure units: `BAR`, `BARA`, `BARG`, `ATM`, `KPA`, `MPA`, `PSI`, `PSIA`, `PSIG`, `MMHG`.'
        ]
    },
    PRESSURE: {
        summary: 'Pressure basis for a specification.',
        parameters: ['units'],
        docs: [
            'Pressure units: `BAR`, `BARA`, `BARG`, `ATM`, `KPA`, `MPA`, `PSI`, `PSIA`, `PSIG`, `MMHG`.'
        ]
    },
    TEMP: {
        summary: 'Temperature basis, or the tray whose temperature is referenced.',
        parameters: ['basis'],
        docs: [
            'Temperature units (`C`, `K`, `F`, `R`) or a tray/stage number when used as a column variable.'
        ]
    },
    TEMPERATURE: {
        summary: 'Temperature basis for a specification.',
        parameters: ['units'],
        docs: ['Temperature units: `C`, `K`, `F`, `R`.']
    },
    OVHD: {
        summary: 'Overhead product specification.',
        parameters: ['basis'],
        docs: [
            'Basis of the specification: `M` (molar), `W` (mass), `V` (volumetric), `WT` (weight).'
        ]
    },
    BTMS: {
        summary: 'Bottoms product specification.',
        parameters: ['basis'],
        docs: [
            'Basis of the specification: `M` (molar), `W` (mass), `V` (volumetric), `WT` (weight).'
        ]
    },
    COMP: {
        summary: 'Composition basis.',
        parameters: ['basis'],
        docs: [
            'Composition basis: `M` (molar), `W` (mass), `WT` (weight), `V` (volumetric).'
        ]
    },
    TEFF: {
        summary: 'Tray efficiency for all components.',
        parameters: ['basis'],
        docs: ['Use `VAPORIZATION` before a list of tray number and efficiency pairs.']
    },
    CEFF: {
        summary: 'Component-specific tray efficiency.',
        parameters: ['basis'],
        docs: [
            'Efficiency basis: `VAPORIZATION` (component volatility), `MURPHREE` (tray efficiency), `OVERALL`.'
        ]
    },
    DUTY: {
        summary: 'Duty basis for a specification.',
        parameters: ['units'],
        docs: ['Duty units, e.g. `KJ/H`, `KCAL/H`, `MMBTU/H`, `KW`.']
    },
    ENTHALPY: {
        summary: 'Enthalpy basis for a specification.',
        parameters: ['units'],
        docs: ['Enthalpy units, e.g. `KJ/D`, `KCAL/H`, `MMBTU/H`.']
    },
    HTOTAL: {
        summary: 'Total enthalpy basis for a specification.',
        parameters: ['units'],
        docs: ['Enthalpy units, e.g. `KJ/D`, `KCAL/H`, `MMBTU/H`.']
    },
    DIAM: {
        summary: 'Diameter basis for a sizing specification.',
        parameters: ['units'],
        docs: ['Length units: `MM`, `CM`, `M`, `IN`, `FT`.']
    },
    LENGTH: {
        summary: 'Length basis for a sizing specification.',
        parameters: ['units'],
        docs: ['Length units: `MM`, `CM`, `M`, `IN`, `FT`.']
    },
    HEIGHT: {
        summary: 'Height basis for a sizing specification.',
        parameters: ['units'],
        docs: ['Length units: `MM`, `CM`, `M`, `IN`, `FT`.']
    },
    AREA: {
        summary: 'Area basis for a sizing specification.',
        parameters: ['units'],
        docs: ['Area units: `M2`, `CM2`, `FT2`, `IN2`.']
    },
    FOVHD: {
        summary: 'Fraction of the overhead product.',
        parameters: ['basis'],
        docs: ['Basis of the fraction: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    FBTMS: {
        summary: 'Fraction of the bottoms product.',
        parameters: ['basis'],
        docs: ['Basis of the fraction: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    FPROD: {
        summary: 'Fraction of the product.',
        parameters: ['basis'],
        docs: ['Basis of the fraction: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    ROVHD: {
        summary: 'Rate of the overhead product.',
        parameters: ['basis'],
        docs: ['Basis of the rate: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    RBTMS: {
        summary: 'Rate of the bottoms product.',
        parameters: ['basis'],
        docs: ['Basis of the rate: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    RPROD: {
        summary: 'Rate of the product.',
        parameters: ['basis'],
        docs: ['Basis of the rate: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    XOVHD: {
        summary: 'Composition of the overhead product.',
        parameters: ['basis'],
        docs: ['Basis of the composition: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    XBTMS: {
        summary: 'Composition of the bottoms product.',
        parameters: ['basis'],
        docs: ['Basis of the composition: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    XPROD: {
        summary: 'Composition of the product.',
        parameters: ['basis'],
        docs: ['Basis of the composition: `M` (molar), `W` (mass), `V` (volumetric).']
    },
    CPCT: {
        summary: 'Component percentage of a cut point.',
        parameters: ['basis', 'component', 'component'],
        docs: [
            'Basis: `W` (weight) or `M` (molar).',
            'First component index.',
            'Optional second component index, for a range.'
        ]
    },
    CRATE: {
        summary: 'Component rate specification.',
        parameters: ['basis', 'component', 'component'],
        docs: [
            'Basis: `W` (weight) or `M` (molar).',
            'First component index.',
            'Optional second component index, for a range.'
        ]
    },
    FWFRAC: {
        summary: 'Free-water fraction.',
        parameters: ['basis'],
        docs: ['Basis of the fraction: `W` (mass) or `V` (volumetric).']
    },
    LFRAC: {
        summary: 'Liquid fraction.',
        parameters: ['basis'],
        docs: ['Basis of the fraction: `W` (mass) or `V` (volumetric).']
    },
    SRXSTR: {
        summary: 'Reactor stoichiometry stream assignment.',
        parameters: ['reaction', 'stream', 'stream'],
        docs: [
            'Reaction selector, e.g. `SMR`, `SWR`, `SMR2`.',
            'Stream supplying the reactant.',
            'Optional stream supplying the product.'
        ]
    }
};

/** Qualifiers whose single argument is a tray, stage or register index. */
const INDEX_QUALIFIERS: Record<string, string> = {
    FEED: 'Tray or stage number that the feed enters.',
    TEMP: 'Tray or stage number whose temperature is referenced.',
    PRES: 'Tray or stage number whose pressure is referenced.',
    PRESSURE: 'Tray or stage number whose pressure is referenced.',
    P: 'Pass, tray or register index.',
    R: 'Register index in a calculator or define block.',
    C: 'Component index.',
    S: 'Stage or section index.',
    V: 'Vapor draw stage index.',
    L: 'Liquid draw stage index.'
};

/**
 * Find the qualifier whose parentheses contain the cursor.
 *
 * Returns the qualifier name, the argument index under the cursor, and the
 * text of the arguments so far.
 */
export function findQualifierAt(
    line: string,
    character: number
): { name: string; argIndex: number; args: string } | null {
    // Walk backwards to the unmatched '(' before the cursor.
    let depth = 0;
    let open = -1;

    for (let i = Math.min(character, line.length) - 1; i >= 0; i--) {
        const ch = line[i];
        if (ch === ')') depth++;
        else if (ch === '(') {
            if (depth === 0) {
                open = i;
                break;
            }
            depth--;
        }
    }

    if (open < 0) return null;

    // The qualifier name is the identifier immediately before '('.
    const before = line.substring(0, open);
    const nameMatch = before.match(/([A-Za-z][A-Za-z0-9_]*)\s*$/);
    if (!nameMatch) return null;

    const name = nameMatch[1].toUpperCase();

    // Arguments between '(' and the cursor.
    const args = line.substring(open + 1, Math.min(character, line.length));
    const argIndex = args.split(',').length - 1;

    return { name, argIndex, args };
}

export function getSignatureHelp(
    line: string,
    character: number
): SignatureHelp | null {
    const found = findQualifierAt(line, character);
    if (!found) return null;

    // `TEMP(3)` and `PRES(3)` reference a tray, while `TEMP(C)` and
    // `PRES(BAR)` give a basis. The argument itself decides which.
    const firstArg = found.args.split(',')[0].trim();
    const isNumericArg = /^\d+$/.test(firstArg);
    if (isNumericArg && INDEX_QUALIFIERS[found.name]) {
        const indexDoc = INDEX_QUALIFIERS[found.name];
        return {
            signatures: [{
                label: `${found.name}(index)`,
                documentation: indexDoc,
                parameters: [{ label: 'index', documentation: indexDoc }]
            }],
            activeSignature: 0,
            activeParameter: 0
        };
    }

    const spec = QUALIFIERS[found.name];
    if (spec) {
        const signature: SignatureInformation = {
            label: `${found.name}(${spec.parameters.join(', ')})`,
            documentation: spec.summary,
            parameters: spec.parameters.map((label, i) => ({
                label,
                documentation: spec.docs[i] ?? ''
            } as ParameterInformation))
        };

        return {
            signatures: [signature],
            activeSignature: 0,
            activeParameter: Math.min(found.argIndex, spec.parameters.length - 1)
        };
    }

    const indexDoc = INDEX_QUALIFIERS[found.name];
    if (indexDoc) {
        return {
            signatures: [{
                label: `${found.name}(index)`,
                documentation: indexDoc,
                parameters: [{ label: 'index', documentation: indexDoc }]
            }],
            activeSignature: 0,
            activeParameter: 0
        };
    }

    return null;
}
