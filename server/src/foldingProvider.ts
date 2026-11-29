/**
 * PRO/II Folding Ranges
 *
 * Folds the structural units of a deck:
 *
 *   - each section (COMPONENT DATA … END)
 *   - each unit-operation block
 *   - each multi-line statement inside a unit block
 *   - runs of three or more comment-only lines (banner comments)
 *
 * Ranges come from the statement scanner rather than the AST because the AST's
 * `endLine` stops at the first non-FEED/PROD line.
 */

import { FoldingRange, FoldingRangeKind } from 'vscode-languageserver/node';
import { scanDocument, isCommentOnly, ScannedDocument } from './statementScanner';

/** Minimum number of comment lines worth folding. */
const MIN_COMMENT_RUN = 3;

export function getFoldingRanges(text: string): FoldingRange[] {
    const doc = scanDocument(text);
    const ranges: FoldingRange[] = [];

    for (const section of doc.sections) {
        // A section folds only when it spans more than its header line.
        if (section.endLine > section.line) {
            ranges.push({
                startLine: section.line - 1,
                endLine: section.endLine - 1,
                kind: FoldingRangeKind.Region
            });
        }

        for (const unit of section.units) {
            if (unit.endLine > unit.line) {
                ranges.push({
                    startLine: unit.line - 1,
                    endLine: unit.endLine - 1,
                    kind: FoldingRangeKind.Region
                });
            }

            for (const statement of unit.statements) {
                if (statement.endLine > statement.line) {
                    ranges.push({
                        startLine: statement.line - 1,
                        endLine: statement.endLine - 1,
                        kind: FoldingRangeKind.Region
                    });
                }
            }
        }

        for (const statement of section.statements) {
            if (statement.endLine > statement.line) {
                ranges.push({
                    startLine: statement.line - 1,
                    endLine: statement.endLine - 1,
                    kind: FoldingRangeKind.Region
                });
            }
        }
    }

    ranges.push(...getCommentRanges(doc));

    // Drop duplicates and keep the result ordered for stable behaviour.
    const seen = new Set<string>();
    return ranges
        .filter(r => {
            const key = `${r.startLine}:${r.endLine}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
}

/** Fold runs of comment-only lines, such as section banners. */
function getCommentRanges(doc: ScannedDocument): FoldingRange[] {
    const ranges: FoldingRange[] = [];
    let runStart = -1;

    const flush = (endIndex: number) => {
        if (runStart < 0) return;
        const length = endIndex - runStart + 1;
        if (length >= MIN_COMMENT_RUN) {
            ranges.push({
                startLine: runStart,
                endLine: endIndex,
                kind: FoldingRangeKind.Comment
            });
        }
        runStart = -1;
    };

    for (let i = 0; i < doc.lines.length; i++) {
        const line = doc.lines[i] ?? '';
        if (isCommentOnly(line)) {
            if (runStart < 0) runStart = i;
        } else if (line.trim()) {
            flush(i - 1);
        }
    }
    flush(doc.lines.length - 1);

    return ranges;
}
