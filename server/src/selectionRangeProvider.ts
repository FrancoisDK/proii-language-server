/**
 * PRO/II Selection Ranges
 *
 * Expands a selection through the structural hierarchy of a deck:
 *
 *   word → statement → unit-operation block → section → whole document
 *
 * This makes Shift+Alt+Right grow a selection along PRO/II structure instead
 * of jumping to arbitrary bracket boundaries.
 */

import { Position, Range, SelectionRange } from 'vscode-languageserver/node';
import {
    scanDocument,
    findUnitAtLine,
    findSectionAtLine,
    findStatementAtLine
} from './statementScanner';

/** Characters that make up a PRO/II identifier. */
const WORD_CHAR = /[A-Za-z0-9_.-]/;

/** Expand a position to the identifier around it. */
function wordRangeAt(lines: string[], position: Position): Range {
    const line = lines[position.line] ?? '';
    let start = position.character;
    let end = position.character;

    while (start > 0 && WORD_CHAR.test(line[start - 1])) start--;
    while (end < line.length && WORD_CHAR.test(line[end])) end++;

    return Range.create(position.line, start, position.line, end);
}

/** Whole-line range, trimmed of trailing whitespace. */
function lineRange(lines: string[], line0: number): Range {
    const text = lines[line0] ?? '';
    return Range.create(line0, 0, line0, text.replace(/\s+$/, '').length);
}

export function getSelectionRanges(
    text: string,
    positions: Position[]
): SelectionRange[] {
    const doc = scanDocument(text);
    const lines = doc.lines;

    return positions.map(position => {
        const line1 = position.line + 1;

        // Build the chain from outermost to innermost, then link it so the
        // returned node is the innermost range and `parent` walks outwards.
        const ranges: Range[] = [];

        // Outermost: the whole document.
        const lastLine = Math.max(0, lines.length - 1);
        ranges.push(Range.create(0, 0, lastLine, lineLength(lines, lastLine)));

        // Next: the section.
        const section = findSectionAtLine(doc, line1);
        if (section && section.endLine > section.line) {
            ranges.push(Range.create(
                section.line - 1, 0,
                section.endLine - 1, lineLength(lines, section.endLine - 1)
            ));
        }

        // Next: the unit-operation block.
        const unit = findUnitAtLine(doc, line1);
        if (unit && unit.endLine > unit.line) {
            ranges.push(Range.create(
                unit.line - 1, 0,
                unit.endLine - 1, lineLength(lines, unit.endLine - 1)
            ));
        }

        // Next: the statement, when it spans more than one line.
        const statement = findStatementAtLine(doc, line1);
        if (statement && statement.endLine > statement.line) {
            ranges.push(Range.create(
                statement.line - 1, 0,
                statement.endLine - 1, lineLength(lines, statement.endLine - 1)
            ));
        }

        // Next: the whole line.
        ranges.push(lineRange(lines, position.line));

        // Innermost: the identifier under the cursor.
        ranges.push(wordRangeAt(lines, position));

        // Link outermost → innermost so the returned node is the innermost
        // range and `parent` walks outwards.
        let node: SelectionRange | undefined;
        for (let i = 0; i < ranges.length; i++) {
            node = node ? { range: ranges[i], parent: node } : { range: ranges[i] };
        }

        return node!;
    });
}

/** Length of a line with trailing whitespace removed. */
function lineLength(lines: string[], line0: number): number {
    return (lines[line0] ?? '').replace(/\s+$/, '').length;
}
