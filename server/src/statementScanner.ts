/**
 * PRO/II Statement Scanner
 *
 * A line-oriented view of a PRO/II deck that understands the three things the
 * AST does not model well:
 *
 *   - section boundaries (COMPONENT DATA … END)
 *   - unit-operation blocks, which run until the next unit keyword
 *   - statement continuations (`&` at the end of a line, `/&`, or a leading
 *     `&` / `/` on the next line)
 *
 * The AST's `endLine` stops at the first non-FEED/PROD line, so anything that
 * needs real block extents (folding, selection ranges, required-parameter
 * checks) works from this scanner instead.
 *
 * Section headers are recognised only at column 0. This matters because
 * `PRINT` is both a section header and a unit-operation sub-statement:
 *
 *   PRINT       INPUT=COMPONENT,STRM=NONE      ← section header (column 0)
 *       PRINT     PROPTABLE=PART               ← sub-statement (indented)
 *
 * All line numbers are 1-based to match the AST; columns are 0-based.
 */

import { UNIT_OPERATIONS } from './data/unitOperations';

/** Keywords in the unit-operation dataset that are sub-statements, not units. */
const NON_UNIT_OPERATION_KEYWORDS = new Set([
    'ISOT', 'ADIA', 'BUBL', 'DEW', 'ISEN', 'SPEC', 'COMP'
]);

const UNIT_KEYWORDS: Set<string> = new Set(
    Object.keys(UNIT_OPERATIONS)
        .map(k => k.toUpperCase())
        .filter(k => !NON_UNIT_OPERATION_KEYWORDS.has(k))
);

export type ScannedSectionType =
    | 'COMPONENT_DATA'
    | 'STREAM_DATA'
    | 'THERMODYNAMIC_DATA'
    | 'UNIT_OPERATIONS'
    | 'PRINT'
    | 'END'
    | 'OTHER';

export interface ScannedStatement {
    /** 1-based line holding the statement keyword. */
    line: number;
    /** 1-based last line of the statement, including continuations. */
    endLine: number;
    /** 0-based column of the statement keyword. */
    column: number;
    keyword: string;
    /** The statement text with comments stripped, continuations joined. */
    text: string;
}

export interface ScannedUnit {
    keyword: string;
    uid?: string;
    /** 1-based line of the unit-operation keyword. */
    line: number;
    /** 1-based last line of the block. */
    endLine: number;
    statements: ScannedStatement[];
}

export interface ScannedSection {
    type: ScannedSectionType;
    /** 1-based line of the section header. */
    line: number;
    /** 1-based last line of the section. */
    endLine: number;
    units: ScannedUnit[];
    statements: ScannedStatement[];
}

export interface ScannedDocument {
    lines: string[];
    sections: ScannedSection[];
}

/** Strip a trailing `$`, `%` or `/*` comment, respecting quotes. */
export function stripComment(line: string): string {
    let inSingle = false;
    let inDouble = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (!inSingle && !inDouble) {
            if (ch === '$' || ch === '%') return line.substring(0, i);
            if (ch === '/' && line[i + 1] === '*') return line.substring(0, i);
        }
    }
    return line;
}

/** True when the line holds nothing but a comment. */
export function isCommentOnly(line: string): boolean {
    return /^\s*(\$|%|\/\*)/.test(line);
}

/** True when the line's code ends with a continuation marker. */
export function endsWithContinuation(line: string): boolean {
    return /[&/]\s*$/.test(stripComment(line));
}

/** True when the line starts with a continuation marker. */
export function startsWithContinuation(line: string): boolean {
    return /^\s*[&/]/.test(line);
}

/**
 * Detect a section header.
 *
 * Headers must start at column 0; an indented `PRINT` is a unit-operation
 * sub-statement, not a new section.
 */
export function sectionHeaderType(line: string): ScannedSectionType | null {
    if (/^\s/.test(line)) return null;

    const code = stripComment(line).trim();
    if (!code) return null;

    if (/^COMPONENT\s+DATA\b/i.test(code)) return 'COMPONENT_DATA';
    if (/^STREAM\s+DATA\b/i.test(code)) return 'STREAM_DATA';
    if (/^THERMODYNAMIC\s+DATA\b/i.test(code)) return 'THERMODYNAMIC_DATA';
    if (/^UNIT\s+OPERATIONS\b/i.test(code)) return 'UNIT_OPERATIONS';
    if (/^PRINT\b/i.test(code)) return 'PRINT';
    if (/^END\b/i.test(code)) return 'END';
    return null;
}

/** First identifier on a line, with its 0-based column. */
function firstToken(line: string): { word: string; column: number } | null {
    const code = stripComment(line);
    const match = code.match(/^(\s*)([A-Za-z][A-Za-z0-9_-]*)/);
    if (!match) return null;
    return { word: match[2].toUpperCase(), column: match[1].length };
}

/** True when the line starts a new unit operation. */
export function isUnitStart(line: string): boolean {
    if (startsWithContinuation(line)) return false;
    const token = firstToken(line);
    if (!token || !UNIT_KEYWORDS.has(token.word)) return false;

    // A unit keyword is followed by whitespace or end of line. `CALC=HDST`
    // is a parameter assignment on a continuation line, not a unit start.
    const after = stripComment(line).substring(token.column + token.word.length);
    return after === '' || /^\s/.test(after);
}

/** Extract `UID=NAME` from a unit-operation line. */
function extractUid(line: string): string | undefined {
    const code = stripComment(line);
    const match = code.match(/\bUID\s*=\s*([A-Za-z0-9_-]+)/i);
    return match ? match[1].toUpperCase() : undefined;
}

/** Last line index in [from, to] that carries real content. */
function lastContent(lines: string[], from: number, to: number): number {
    for (let i = to; i >= from; i--) {
        if (stripComment(lines[i] ?? '').trim()) return i;
    }
    return Math.max(from, 0);
}

/**
 * Scan a document into sections, units and statements.
 *
 * Trailing blank and comment-only lines are excluded from block extents so a
 * folded unit does not swallow the comment banner that follows it.
 */
export function scanDocument(text: string): ScannedDocument {
    const lines = text.split(/\r?\n/);
    const sections: ScannedSection[] = [];

    let section: ScannedSection | null = null;
    let unit: ScannedUnit | null = null;
    let statement: ScannedStatement | null = null;

    const closeUnit = () => {
        if (unit && section) {
            unit.endLine = lastContent(lines, unit.line - 1, unit.endLine - 1) + 1;
            section.units.push(unit);
        }
        unit = null;
        statement = null;
    };

    const closeSection = () => {
        closeUnit();
        if (section) {
            section.endLine = lastContent(lines, section.line - 1, section.endLine - 1) + 1;
        }
        section = null;
    };

    const openSection = (type: ScannedSectionType, line0: number) => {
        section = { type, line: line0 + 1, endLine: line0 + 1, units: [], statements: [] };
        sections.push(section);
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        const code = stripComment(line).trim();
        if (!code) continue;

        const header = sectionHeaderType(line);
        if (header) {
            closeSection();
            openSection(header, i);
            // END is a one-line section: it closes itself immediately.
            if (header === 'END') closeSection();
            continue;
        }

        // Outside any section: an indented block after END opens an implicit
        // section. A unit keyword makes it UNIT OPERATIONS, anything else OTHER.
        if (!section) {
            if (!/^\s/.test(line)) continue;
            openSection(isUnitStart(line) ? 'UNIT_OPERATIONS' : 'OTHER', i);
        }

        section!.endLine = i + 1;

        // A continuation line belongs to the previous statement, even when it
        // begins with a unit keyword:
        //     DEFINE FEED(2) AS 1.0 MINUS      &
        //            CALC=HDST R(17)
        const continues = statement !== null &&
            (endsWithContinuation(lines[i - 1] ?? '') || startsWithContinuation(line));

        if (section!.type === 'UNIT_OPERATIONS') {
            if (!continues && isUnitStart(line)) {
                closeUnit();
                const token = firstToken(line)!;
                unit = {
                    keyword: token.word,
                    uid: extractUid(line),
                    line: i + 1,
                    endLine: i + 1,
                    statements: []
                };
                continue;
            }

            if (!unit) continue;
            unit.endLine = i + 1;

            if (continues && statement) {
                statement.endLine = i + 1;
                statement.text += ' ' + code;
                continue;
            }

            const token = firstToken(line);
            if (!token) continue;
            statement = {
                line: i + 1,
                endLine: i + 1,
                column: token.column,
                keyword: token.word,
                text: code
            };
            unit.statements.push(statement);
            continue;
        }

        if (continues && statement) {
            statement.endLine = i + 1;
            statement.text += ' ' + code;
            continue;
        }

        const token = firstToken(line);
        if (!token) continue;
        statement = {
            line: i + 1,
            endLine: i + 1,
            column: token.column,
            keyword: token.word,
            text: code
        };
        section!.statements.push(statement);
    }

    closeSection();
    return { lines, sections };
}

/** Find the unit block containing a 1-based line. */
export function findUnitAtLine(
    doc: ScannedDocument,
    line: number
): ScannedUnit | undefined {
    for (const section of doc.sections) {
        for (const unit of section.units) {
            if (line >= unit.line && line <= unit.endLine) return unit;
        }
    }
    return undefined;
}

/** Find the section containing a 1-based line. */
export function findSectionAtLine(
    doc: ScannedDocument,
    line: number
): ScannedSection | undefined {
    for (const section of doc.sections) {
        if (line >= section.line && line <= section.endLine) return section;
    }
    return undefined;
}

/** Find the statement containing a 1-based line. */
export function findStatementAtLine(
    doc: ScannedDocument,
    line: number
): ScannedStatement | undefined {
    const unit = findUnitAtLine(doc, line);
    const pool = unit ? unit.statements : findSectionAtLine(doc, line)?.statements ?? [];
    for (const statement of pool) {
        if (line >= statement.line && line <= statement.endLine) return statement;
    }
    return undefined;
}
