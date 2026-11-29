/**
 * Phase Selector Hover Provider
 *
 * In PRO/II, product streams are declared with a phase selector:
 *
 *   PRODUCT   M=MIX1, V=VAP1, L=LIQ1
 *   PROD      M=ELM1
 *
 * Defined phases are mixed (M), vapor only (V), or liquid only (L).
 *
 * These selectors are always part of a PRODUCT / PROD specification, so the
 * hover only fires when the selector sits inside such a statement — including
 * its continuation lines. The same letters are also used as basis qualifiers
 * elsewhere (`RATE(M)`, `FOVHD(M)`), which are deliberately excluded.
 */

import { Hover, MarkupContent, MarkupKind } from 'vscode-languageserver/node';

interface PhaseInfo {
    label: string;
    summary: string;
}

const PHASES: { [key: string]: PhaseInfo } = {
    M: {
        label: 'Mixed',
        summary: 'Vapor and liquid together in a single product stream.'
    },
    V: {
        label: 'Vapor only',
        summary: 'Vapor-only product stream.'
    },
    L: {
        label: 'Liquid only',
        summary: 'Liquid-only product stream.'
    },
    W: {
        label: 'Water / aqueous',
        summary: 'Aqueous (water-rich) product stream.'
    },
    S: {
        label: 'Solid',
        summary: 'Solid product stream.'
    }
};

/**
 * Statements that declare product streams. A phase selector is only valid
 * inside one of these.
 */
const PRODUCT_STATEMENTS = new Set([
    'PROD',
    'PRODUCT',
    'OVHD',
    'BTMS',
    'FOVHD',
    'FBTMS',
    'ROVHD',
    'RBTMS',
    'XOVHD',
    'XBTMS',
    'COVHD',
    'CBTMS',
    'LDRAW',
    'VDRAW',
    'DRAW',
    'DISTILLATE',
    'SIDE',
    'SIDESTREAM'
]);

/** Remove a trailing `$`, `%` or `/*` comment from a line. */
function stripComment(line: string): string {
    const idx = line.search(/\$|%|\/\*/);
    return idx >= 0 ? line.substring(0, idx) : line;
}

/** True when the line ends with a PRO/II continuation marker (`&` or `/&`). */
function endsWithContinuation(line: string): boolean {
    return /&\s*$/.test(stripComment(line).trimEnd());
}

/**
 * Find the statement keyword that owns `lineIndex`, following continuation
 * markers backwards to the start of the statement.
 */
export function findOwningStatement(lines: string[], lineIndex: number): string | null {
    let i = lineIndex;
    while (i > 0 && endsWithContinuation(lines[i - 1])) {
        i--;
    }

    const code = stripComment(lines[i] ?? '').trim();
    const match = code.match(/^([A-Za-z][A-Za-z0-9_-]*)/);
    return match ? match[1].toUpperCase() : null;
}

/**
 * Build a hover for a phase selector letter.
 *
 * @param lines     All document lines.
 * @param lineIndex 0-based index of the hovered line.
 * @param word      The word under the cursor.
 * @param charIndex 0-based index where `word` starts on the line.
 */
export function getPhaseSelectorHover(
    lines: string[],
    lineIndex: number,
    word: string,
    charIndex: number
): Hover | null {
    const upper = word.toUpperCase();
    const info = PHASES[upper];
    if (!info) return null;

    const line = lines[lineIndex] ?? '';

    // The selector must be immediately followed by '=' (spaces allowed).
    if (!/^\s*=/.test(line.substring(charIndex + word.length))) return null;

    // ...and must belong to a PRODUCT / PROD specification.
    const owner = findOwningStatement(lines, lineIndex);
    if (!owner || !PRODUCT_STATEMENTS.has(owner)) return null;

    const markdown: string[] = [];
    markdown.push(`### ℹ️ Phase selector: ${upper}\n`);
    markdown.push(`**${info.label}** — ${info.summary}\n`);
    markdown.push(
        'Defined phases are mixed (`M`), vapor only (`V`), or liquid only (`L`).'
    );

    const content: MarkupContent = {
        kind: MarkupKind.Markdown,
        value: markdown.join('\n')
    };

    return { contents: content };
}
