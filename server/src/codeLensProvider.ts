/**
 * PRO/II Code Lens Provider
 *
 * Adds inline annotations above unit operations and stream declarations:
 *   - unit operations: feed / product counts and the unit type
 *   - streams:         how many times the stream is used
 *
 * Lenses are informational only (no command), so they never modify the file.
 */

import { CodeLens, Range } from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { SymbolTable, SymbolKind } from './symbolTable';
import { ProgramNode, UnitOperationNode } from './ast';

export interface CodeLensOptions {
    showUnitSummary: boolean;
    showStreamUsage: boolean;
}

export const DEFAULT_CODELENS_OPTIONS: CodeLensOptions = {
    showUnitSummary: true,
    showStreamUsage: true
};

/** Remove a trailing `$`, `%` or `/*` comment from a line. */
function stripComment(line: string): string {
    const idx = line.search(/\$|%|\/\*/);
    return idx >= 0 ? line.substring(0, idx) : line;
}

/** True when the line ends with a PRO/II continuation marker. */
function endsWithContinuation(line: string): boolean {
    return /&\s*$/.test(stripComment(line).trimEnd());
}

/**
 * Build code lenses for a document.
 */
export function buildCodeLenses(
    document: TextDocument,
    symbolTable: SymbolTable,
    ast?: ProgramNode | null,
    options: Partial<CodeLensOptions> = {}
): CodeLens[] {
    const opts: CodeLensOptions = { ...DEFAULT_CODELENS_OPTIONS, ...options };
    const lenses: CodeLens[] = [];
    const lines = document.getText().split(/\r?\n/);

    // ── Unit operations: feed / product counts ──────────────────────────────
    // Counts come from the AST because unit symbols only carry a definition
    // reference; the feed/product contexts live on the stream symbols.
    if (opts.showUnitSummary && ast) {
        for (const section of ast.sections) {
            if (section.sectionType !== 'UNIT_OPERATIONS') continue;

            for (const stmt of section.statements) {
                if (stmt.type !== 'UnitOperation') continue;

                const unitStmt = stmt as UnitOperationNode;
                const line0 = unitStmt.startLine - 1;
                if (line0 < 0 || line0 >= lines.length) continue;

                const feeds = unitStmt.feedStreams.length;
                const products = unitStmt.productStreams.length;

                const parts: string[] = [unitStmt.statementType];
                parts.push(`${feeds} feed${feeds === 1 ? '' : 's'}`);
                parts.push(`${products} product${products === 1 ? '' : 's'}`);

                lenses.push({
                    range: Range.create(line0, 0, line0, 0),
                    command: {
                        title: parts.join(' · '),
                        command: ''
                    }
                });
            }
        }
    }

    // ── Streams: usage count ────────────────────────────────────────────────
    if (opts.showStreamUsage) {
        for (const stream of symbolTable.getSymbolsByKind(SymbolKind.STREAM)) {
            const line0 = stream.definedAt.line - 1;
            if (line0 < 0 || line0 >= lines.length) continue;

            // Only annotate the declaration line, not a first-use line.
            const hasDefinition = stream.references.some(r => r.context === 'definition');
            if (!hasDefinition) continue;

            const usages = stream.references.filter(r => r.context !== 'definition').length;
            if (usages === 0) continue;

            const description = stream.metadata?.description;
            const title = description
                ? `${usages} use${usages === 1 ? '' : 's'} · ${description}`
                : `${usages} use${usages === 1 ? '' : 's'}`;

            lenses.push({
                range: Range.create(line0, 0, line0, 0),
                command: {
                    title,
                    command: ''
                }
            });
        }
    }

    return lenses;
}
