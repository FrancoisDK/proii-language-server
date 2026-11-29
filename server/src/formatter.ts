/**
 * PRO/II Document Formatter
 *
 * Aligns unit-operation keywords, parameters, values and trailing comments to
 * the fixed columns used by PRO/II input decks. Formatting is whitespace-only,
 * so it can never change the meaning of a deck.
 *
 * Observed conventions in real decks (e.g. U400.inp):
 *   - unit operation keyword  → column 3
 *   - parameter keyword       → column 5
 *   - value                   → column 15
 *   - trailing `$` comment    → column 43
 */

import { TextDocument } from 'vscode-languageserver-textdocument';
import { TextEdit, Range } from 'vscode-languageserver/node';
import { UNIT_OPERATIONS } from './data/unitOperations';

export interface FormatOptions {
    tabSize: number;
    unitStartColumn: number;
    parameterStartColumn: number;
    valueColumn: number;
    commentColumn: number;
    alignComments: boolean;
}

export const DEFAULT_FORMAT_OPTIONS: FormatOptions = {
    tabSize: 4,
    unitStartColumn: 3,
    parameterStartColumn: 5,
    valueColumn: 15,
    commentColumn: 43,
    alignComments: true
};

const UNIT_KEYWORDS: Set<string> = new Set(
    Object.keys(UNIT_OPERATIONS).map(k => k.toUpperCase())
);

/** Section headers are never re-indented. */
const SECTION_HEADER = /^\s*(COMPONENT|STREAM|THERMODYNAMIC)\s+DATA\b|^\s*(UNIT\s+OPERATIONS|PRINT|END)\b/i;

/** A line that only holds a comment. */
const COMMENT_ONLY = /^\s*(\$|%|\/\*)/;

/** A continuation marker at the start of a line. */
const CONTINUATION_START = /^\s*[&/]/;

/** Split a line into code and trailing comment, respecting quotes. */
function splitComment(line: string): { code: string; comment: string } {
    let inSingle = false;
    let inDouble = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (!inSingle && !inDouble) {
            if (ch === '$' || ch === '%') {
                return { code: line.substring(0, i), comment: line.substring(i) };
            }
            if (ch === '/' && line[i + 1] === '*') {
                return { code: line.substring(0, i), comment: line.substring(i) };
            }
        }
    }
    return { code: line, comment: '' };
}

/** Pad `text` with spaces so it starts at `column` (1-based). */
function padTo(text: string, column: number): string {
    const target = Math.max(0, column - 1);
    if (text.length >= target) return text + ' ';
    return text + ' '.repeat(target - text.length);
}

/**
 * Format a single line. Returns the new text, or null when the line should be
 * left untouched.
 */
function formatLine(line: string, options: FormatOptions): string | null {
    if (!line.trim()) return null;
    if (COMMENT_ONLY.test(line)) return null;
    if (SECTION_HEADER.test(line)) return null;
    if (CONTINUATION_START.test(line)) return null;

    const { code, comment } = splitComment(line);
    const trimmed = code.trim();
    if (!trimmed) return null;

    // Leading keyword and the remainder of the line.
    const match = trimmed.match(/^([A-Za-z][A-Za-z0-9_()]*)\s*(.*)$/);
    if (!match) return null;

    const keyword = match[1];
    const rest = match[2].trim();
    const upper = keyword.toUpperCase();

    const isUnit = UNIT_KEYWORDS.has(upper);
    const indent = isUnit ? options.unitStartColumn : options.parameterStartColumn;

    // `KEYWORD=value` written without a space keeps the `=` attached to the
    // keyword and is left compact — only the indent is normalised.
    if (rest.startsWith('=')) {
        const compact = ' '.repeat(Math.max(0, indent - 1)) + keyword + rest;
        return comment
            ? (options.alignComments && compact.length < options.commentColumn - 1
                ? padTo(compact, options.commentColumn) + comment
                : compact + ' ' + comment)
            : compact.replace(/\s+$/, '');
    }

    // A bare keyword (e.g. `ISO`) keeps its indent but loses trailing spaces.
    let out: string;
    if (!rest) {
        out = ' '.repeat(Math.max(0, indent - 1)) + keyword;
    } else {
        out = ' '.repeat(Math.max(0, indent - 1)) + keyword;
        out = padTo(out, options.valueColumn) + rest;
    }

    if (comment) {
        if (options.alignComments && out.length < options.commentColumn - 1) {
            out = padTo(out, options.commentColumn) + comment;
        } else {
            out = out + ' ' + comment;
        }
    }

    return out.replace(/\s+$/, '');
}

/** True when the line ends with a PRO/II continuation marker. */
function endsWithContinuation(line: string): boolean {
    const { code } = splitComment(line);
    return /&\s*$/.test(code.trimEnd());
}

/**
 * Produce formatting edits for a document.
 */
export function formatDocument(
    document: TextDocument,
    options: Partial<FormatOptions> = {}
): TextEdit[] {
    const opts: FormatOptions = { ...DEFAULT_FORMAT_OPTIONS, ...options };
    const edits: TextEdit[] = [];
    const tabReplacement = ' '.repeat(Math.max(1, opts.tabSize));

    const lines = document.getText().split(/\r?\n/);
    let previousContinued = false;
    let inUnitOperations = false;

    for (let i = 0; i < lines.length; i++) {
        const original = lines[i] ?? '';

        // Tabs are always expanded first.
        const detabbed = original.includes('\t')
            ? original.replace(/\t/g, tabReplacement)
            : original;

        // Track the UNIT OPERATIONS section — column alignment only applies
        // there, matching the `alignColumnsOnSave` setting.
        if (/^\s*UNIT\s+OPERATIONS\b/i.test(detabbed)) {
            inUnitOperations = true;
        } else if (/^\s*(COMPONENT|STREAM|THERMODYNAMIC)\s+DATA\b/i.test(detabbed) ||
                   /^\s*(PRINT|END)\b/i.test(detabbed)) {
            inUnitOperations = false;
        }

        // Continuation lines belong to the previous statement and keep their
        // own indentation, so they are only detabbed.
        const isContinuation = previousContinued;
        previousContinued = endsWithContinuation(detabbed);

        const formatted = (isContinuation || !inUnitOperations)
            ? null
            : formatLine(detabbed, opts);
        const result = formatted === null ? detabbed : formatted;

        if (result !== original) {
            edits.push(
                TextEdit.replace(
                    Range.create(i, 0, i, original.length),
                    result
                )
            );
        }
    }

    return edits;
}
