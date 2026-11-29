/**
 * Column Limiter Provider for PRO/II Language Server
 * Generates LSP diagnostics for lines exceeding 80 characters
 * and provides 4 code-action quick-fixes matching v1 behaviour.
 */

import {
    Diagnostic,
    DiagnosticSeverity,
    CodeAction,
    CodeActionKind,
    TextEdit,
    WorkspaceEdit,
    Range,
    Position
} from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';

const COLUMN_LIMIT = 80;
const DIAGNOSTIC_CODE = 'proii-column-limit';
const DIAGNOSTIC_SOURCE = 'PRO/II Column Limiter';

// ─── Diagnostics ─────────────────────────────────────────────────────────────

/**
 * Scan document and return diagnostics for every line that exceeds COLUMN_LIMIT.
 * Lines that already contain a $ noqa comment are skipped.
 */
export function getColumnDiagnostics(
    document: TextDocument,
    options?: { enabled?: boolean; columnLimit?: number; warnOnExceed?: boolean }
): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const lines = document.getText().split('\n');
    const enabled = options?.enabled ?? true;
    const columnLimit = options?.columnLimit ?? COLUMN_LIMIT;
    const warnOnExceed = options?.warnOnExceed ?? true;
    if (!enabled || !warnOnExceed) return diagnostics;

    for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];

        // Skip empty / blank lines
        if (lineText.trim().length === 0) continue;

        // Honour $ noqa: proii-column-limit suppress marker
        if (lineText.includes('$ noqa: proii-column-limit')) continue;

        if (lineText.length > columnLimit) {
            const excess = lineText.length - columnLimit;
            diagnostics.push({
                range: Range.create(
                    Position.create(i, columnLimit),
                    Position.create(i, lineText.length)
                ),
                message: `Line exceeds ${columnLimit}-character limit by ${excess} character${excess > 1 ? 's' : ''} (Pro/II truncates at the configured limit)`,
                severity: DiagnosticSeverity.Warning,
                code: DIAGNOSTIC_CODE,
                source: DIAGNOSTIC_SOURCE
            });
        }
    }

    return diagnostics;
}

// ─── Code Actions ─────────────────────────────────────────────────────────────

/**
 * Build 4 quick-fix code actions for a column-limit diagnostic.
 */
export function getColumnCodeActions(
    document: TextDocument,
    diagnostics: Diagnostic[],
    options?: { enableAutoFix?: boolean; columnLimit?: number }
): CodeAction[] {
    if (options?.enableAutoFix === false) return [];
    const columnLimit = options?.columnLimit ?? COLUMN_LIMIT;
    const relevant = diagnostics.filter(d => d.code === DIAGNOSTIC_CODE);
    if (relevant.length === 0) return [];

    const actions: CodeAction[] = [];

    for (const diag of relevant) {
        const lineIndex = diag.range.start.line;
        const lineText = document.getText().split('\n')[lineIndex];
        if (!lineText || lineText.length <= columnLimit) continue;

        const lineRange = Range.create(
            Position.create(lineIndex, 0),
            Position.create(lineIndex, lineText.length)
        );

        // ── Action 1: Truncate at column 80 ──────────────────────────────────
        actions.push(makeAction(
            `Truncate line to ${columnLimit} characters`,
            document.uri,
            lineRange,
            lineText.substring(0, columnLimit)
        ));

        // ── Action 2: Break line with & continuation marker ───────────────────
        let breakPoint = columnLimit;
        for (let i = columnLimit; i > Math.max(columnLimit - 20, 0); i--) {
            if (/\s/.test(lineText[i])) { breakPoint = i; break; }
        }
        const part1 = lineText.substring(0, breakPoint).trimEnd() + ' &';
        const part2 = lineText.substring(breakPoint).trimStart();
        actions.push(makeAction(
            'Continue line with & marker',
            document.uri,
            lineRange,
            part1 + '\n' + part2
        ));

        // ── Action 3: Move overflow to a $ comment ────────────────────────────
        actions.push(makeAction(
            'Move overflow to $ comment',
            document.uri,
            lineRange,
            lineText.substring(0, columnLimit) + '\n$ ' + lineText.substring(columnLimit)
        ));

        // ── Action 4: Add $ noqa suppress marker ──────────────────────────────
        actions.push(makeAction(
            'Suppress this warning ($ noqa)',
            document.uri,
            lineRange,
            lineText + ' $ noqa: proii-column-limit'
        ));
    }

    return actions;
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function makeAction(
    title: string,
    uri: string,
    range: Range,
    newText: string
): CodeAction {
    const edit: WorkspaceEdit = {
        changes: {
            [uri]: [TextEdit.replace(range, newText)]
        }
    };
    return {
        title,
        kind: CodeActionKind.QuickFix,
        edit,
        isPreferred: false
    };
}
