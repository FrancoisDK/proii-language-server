/**
 * Stream Name Semantic Token Provider for PRO/II Language Server
 * Highlights defined stream names throughout the document using LSP semantic tokens.
 * Ported from the v1 StreamNameProvider — adapted to work server-side with the
 * existing SymbolTable instead of re-parsing.
 */

import { SemanticTokens } from 'vscode-languageserver/node';
import { SemanticTokensBuilder } from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { SymbolTable, SymbolKind } from './symbolTable';

// ─── Legend ──────────────────────────────────────────────────────────────────
// Index 0 maps to 'variable' — styled in blue by most VS Code themes.
export const SEMANTIC_TOKEN_TYPES = ['streamName', 'unitId', 'nameDescription'];
export const SEMANTIC_TOKEN_MODIFIERS = ['streamReference'];

// ─── Keywords to never highlight ─────────────────────────────────────────────
const PROII_KEYWORDS = new Set([
    'TEMP', 'PRES', 'PRESS', 'PRESSURE', 'TEMPERATURE', 'UID', 'NAME', 'AREA',
    'SET', 'CONFIG', 'CONFIGURE', 'STRM', 'CALC', 'COMP', 'SMR', 'SGVR',
    'DEFINE', 'CASE', 'REAL', 'INTEGER', 'CALL', 'PRINT', 'OPERATION',
    'METHOD', 'TYPE', 'FEED', 'FROM', 'TO', 'VAPOR', 'LIQUID', 'BOTTOMS',
    'DISTILLATE', 'PRODUCT', 'FLASH', 'PUMP', 'MIXER', 'SPLITTER', 'COLUMN',
    'COMPRESSOR', 'VALVE', 'CONTROLLER', 'CALCULATOR', 'STCALC', 'EQUREACTOR', 'EQUIREACTOR', 'CONREACTOR',
    'NSTG', 'RATE', 'FRAC', 'TEFF', 'CEFF', 'EFACTOR', 'DPCOL', 'DPCOLUMN', 'DUTY', 'DELT', 'SPEC', 'VARY', 'MAXR', 'MINR',
    'COND', 'REB', 'SIDE', 'REAC', 'CONV', 'SELE', 'METH', 'COOL', 'HEAT',
    'FPROD', 'FOVHD', 'ROVHD', 'FBTMS', 'RBTMS', 'XOVHD', 'XBTMS',
    'RPROD', 'XPROD', 'DT', 'DTBB', 'DTAD', 'DP', 'FACTOR',
    'RETURN', 'PSPEC', 'PTOP', 'PART', 'VAPO', 'LIQU', 'ADIA', 'OPER',
    'SRXSTR', 'TIMES', 'PLUS', 'SUM', 'ADD', 'MINUS', 'DIFF', 'SUBT',
    'DIVIDE', 'DIVIDEBY', 'MULTIPLY', 'RATIO', 'OVER', 'VALUE', 'EST2',
    'MAXI', 'MINI', 'ATOL', 'RTOL', 'ITER', 'SOLVE', 'CPARAM', 'RESULT',
    'SEQUENCE', 'TRAY', 'PASS', 'DPCALC', 'MODEL', 'DP', 'HOT', 'COLD',
    'OVHD', 'BTMS', 'AIRCOOLER', 'INLET', 'OUTLET', 'EFFLUENT', 'STAGE',
    'HX', 'HCURVE', 'REACTOR', 'LIBID', 'PROP', 'DATA', 'STREAM', 'UNIT',
    'OPERATIONS', 'COMPONENT', 'THERMODYNAMIC', 'ISOTHERMAL', 'ADIABATIC',
    'DEW', 'DEWHC', 'DEWWATER', 'BUBBLE', 'ISENTROPIC', 'TPSPEC', 'FRAC',
    'PHASE', 'ENTOPTION', 'FAIL', 'ENTRAINMENT', 'ENTPROD', 'PERCENT',
    'HOTVOL', 'WET', 'DRY', 'ERATE', 'EXTENDED', 'EXTE', 'KPRINT'
]);

function isKeyword(word: string): boolean {
    return PROII_KEYWORDS.has(word.toUpperCase());
}

function isInComment(line: string, pos: number): boolean {
    const s = line.indexOf('$');
    const p = line.indexOf('%');
    const slashComment = line.indexOf('/*');
    return (s >= 0 && pos >= s) ||
        (p >= 0 && pos >= p) ||
        (slashComment >= 0 && pos >= slashComment);
}

/**
 * Check whether a word occurrence is likely a stream reference (not a parameter value).
 * Mirrors v1's isInStreamContext() logic.
 */
function isStreamContext(line: string, pos: number, wordLen: number): boolean {
    if (isInComment(line, pos)) return false;

    const before = line.substring(0, pos).toUpperCase();
    const after = line.substring(pos + wordLen).toUpperCase();
    const trimmed = line.trim().toUpperCase();

    // Skip parameter value positions
    if (before.match(/\b(TEMP|PRES|PRESSURE|DUTY|RATE|FRAC|SPEC|VARY|NSTG|DELT|UID|METHOD|TYPE|AREA|REAL|INTEGER)\s*=\s*$/)) {
        return false;
    }

    // STRM= pattern — strong positive signal
    if (before.match(/STRM\s*=\s*$/)) return true;

    // Explicit feed/product keyword patterns
    if (before.match(/(FEED|FROM|TO|VAPOR|LIQUID|BOTTOMS|DISTILLATE|PRODUCT|REFS)\s*=\s*$/)) return true;
    if (before.match(/\bFEED\s+$/)) return true;
    if (before.match(/\bPRODUCT\s+(M|V|L|VAPOR|LIQUID)\s*=\s*$/)) return true;

    // Inside comma-separated list or after whitespace
    if (after.match(/^\s*[,;]/) || before.match(/[,]\s*$/)) return true;

    // Unit operation lines — positional context
    if (trimmed.match(/^(MIXER|SPLITTER|FLASH|PUMP|VALVE|COMPRESSOR|COLUMN|CALCULATOR|STCALC|EQUREACTOR|EQUIREACTOR|CONREACTOR|HX|HCURVE|CONTROLLER|OPTIMIZER|REACTOR)\b/)) return true;

    // General: accept unless in a clearly non-stream context
    if (!before.match(/\b(SELECT|CONFIG|CONFIGURE|CALL|OPERATION|SMR|SGVR|DEFINE|CASE|PRINT)\s*$/)) return true;

    return false;
}

// ─── Main provider function ───────────────────────────────────────────────────

/**
 * Build semantic token data for all defined stream names in the document.
 */
export function buildStreamSemanticTokens(
    document: TextDocument,
    symbolTable: SymbolTable,
    options?: { enabledLengths?: number[]; minLength?: number; maxLength?: number }
): SemanticTokens {
    const builder = new SemanticTokensBuilder();

    // Get all defined stream names from the symbol table
    const streams = symbolTable.getSymbolsByKind(SymbolKind.STREAM);
    const streamNames = new Set(streams.map(s => s.name.toUpperCase()));
    const unitIds = new Set(
        symbolTable.getSymbolsByKind(SymbolKind.UNIT).map(symbol => symbol.name.toUpperCase())
    );
    const lines = document.getText().split('\n');

    // Word pattern — same character set used throughout the server
    const wordPattern = /\b([A-Za-z][A-Za-z0-9_-]*)\b/g;
    let inNameSection = false;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const line = lines[lineIdx];
        if (!line.trim()) continue;

        if (/^\s*NAME\b/i.test(line)) {
            inNameSection = true;
        } else if (/^\s*(?:COMPONENT|STREAM|THERMODYNAMIC|UNIT|PRINT)\b/i.test(line)) {
            inNameSection = false;
        }

        let match: RegExpExecArray | null;
        wordPattern.lastIndex = 0;

        while ((match = wordPattern.exec(line)) !== null) {
            const word = match[1].toUpperCase();
            const pos = match.index;

            const beforeWord = line.substring(0, pos).toUpperCase();
            const isUnitUidPosition = /\bUID\s*=?\s*$/.test(beforeWord);

            if (
                streamNames.has(word) &&
                !isKeyword(word) &&
                !isUnitUidPosition &&
                isStreamContext(line, pos, word.length)
            ) {
                builder.push(lineIdx, pos, word.length, 0, 1);
            }

            if (unitIds.has(word) && isUnitUidPosition) {
                builder.push(lineIdx, pos, word.length, 1, 1);
            }
        }

        if (inNameSection) {
            const comma = line.indexOf(',');
            if (comma >= 0) {
                const commentStart = line.search(/\/\*|\$|%/);
                const descriptionText = line.substring(comma + 1, commentStart >= 0 ? commentStart : line.length);
                const trimmedStart = descriptionText.search(/\S/);
                const description = descriptionText.trim();
                if (trimmedStart >= 0 && description.length > 0) {
                    builder.push(lineIdx, comma + 1 + trimmedStart, description.length, 2, 0);
                }
            }
        }
    }

    return builder.build();
}
