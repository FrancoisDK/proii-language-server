/**
 * PRO/II Inlay Hints
 *
 * Shows resolved information inline, without adding text to the document:
 *
 *   - the description of a stream on its FEED / PROD / PRODUCT line
 *   - the unit type of a unit operation next to its UID
 *
 * Hints are suppressed when the line already carries a `$` comment, because
 * the author has already annotated it.
 */

import { InlayHint, InlayHintKind, Range } from 'vscode-languageserver/node';
import { SymbolTable, SymbolKind } from './symbolTable';
import { stripComment } from './statementScanner';

export interface InlayHintOptions {
    /** Show stream descriptions on FEED / PROD lines. */
    streamDescriptions: boolean;
    /** Show the unit type next to a unit UID. */
    unitTypes: boolean;
    /** Maximum description length before it is truncated. */
    maxDescriptionLength: number;
}

export const DEFAULT_INLAY_OPTIONS: InlayHintOptions = {
    streamDescriptions: true,
    unitTypes: true,
    maxDescriptionLength: 40
};

/** Statements whose stream names are worth annotating. */
const STREAM_STATEMENT = /^\s*(FEED|PROD|PRODUCT|OVHD|BTMS|LDRAW|VDRAW)\b/i;

/** A unit-operation line: `KEYWORD UID=NAME`. */
const UNIT_LINE = /^\s*([A-Za-z][A-Za-z0-9_-]*)\s+.*\bUID\s*=\s*([A-Za-z0-9_-]+)/i;

export function getInlayHints(
    text: string,
    symbolTable: SymbolTable,
    range: Range,
    options: InlayHintOptions = DEFAULT_INLAY_OPTIONS
): InlayHint[] {
    const opts = { ...DEFAULT_INLAY_OPTIONS, ...options };
    const lines = text.split(/\r?\n/);
    const hints: InlayHint[] = [];

    const first = Math.max(0, range.start.line);
    const last = Math.min(lines.length - 1, range.end.line);

    for (let i = first; i <= last; i++) {
        const line = lines[i] ?? '';
        const code = stripComment(line);

        // Skip lines the author already annotated.
        if (code.length !== line.length) continue;

        if (opts.unitTypes) {
            const unit = code.match(UNIT_LINE);
            if (unit) {
                const keyword = unit[1].toUpperCase();
                const uid = unit[2].toUpperCase();
                const symbol = symbolTable.getUnit(uid);
                const unitType = symbol?.metadata?.unitType ?? keyword;

                // Only annotate when the keyword is not already the type.
                if (unitType && unitType !== keyword) {
                    const column = code.toUpperCase().indexOf(uid);
                    if (column >= 0) {
                        hints.push({
                            position: { line: i, character: column + uid.length },
                            label: ` ${unitType}`,
                            kind: InlayHintKind.Type,
                            paddingLeft: true
                        });
                    }
                }
            }
        }

        if (opts.streamDescriptions && STREAM_STATEMENT.test(code)) {
            const names = extractStreamNames(code);
            for (const { name, column } of names) {
                const symbol = symbolTable.getStream(name);
                if (!symbol || symbol.kind !== SymbolKind.STREAM) continue;

                const description = symbol.metadata?.description;
                if (!description) continue;

                const label = truncate(description, opts.maxDescriptionLength);
                hints.push({
                    position: { line: i, character: column + name.length },
                    label: ` ${label}`,
                    kind: InlayHintKind.Type,
                    paddingLeft: true
                });
            }
        }
    }

    return hints;
}

/**
 * Stream names on a FEED / PROD line, with their 0-based columns.
 *
 * Phase selectors (`M=`, `V=`, `L=`, `W=`, `S=`) are skipped because they are
 * followed by `=`, and numeric tokens are rates rather than stream names.
 */
function extractStreamNames(code: string): Array<{ name: string; column: number }> {
    const result: Array<{ name: string; column: number }> = [];

    // Drop the leading statement keyword.
    const keywordMatch = code.match(/^\s*[A-Za-z][A-Za-z0-9_-]*/);
    if (!keywordMatch) return result;

    const offset = keywordMatch[0].length;
    const rest = code.substring(offset);

    const tokenRe = /([A-Za-z][A-Za-z0-9_-]*)(\s*=)?/g;
    let match: RegExpExecArray | null;

    while ((match = tokenRe.exec(rest)) !== null) {
        // `NAME=` and phase selectors are not stream names.
        if (match[2]) continue;
        result.push({
            name: match[1].toUpperCase(),
            column: offset + match.index
        });
    }

    return result;
}

function truncate(text: string, max: number): string {
    if (text.length <= max) return text;
    return text.substring(0, Math.max(0, max - 1)).trimEnd() + '…';
}
