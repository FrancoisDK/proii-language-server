/**
 * PRO/II Language Server - Server Implementation
 * Main entry point for the LSP server
 */

import {
    createConnection,
    TextDocuments,
    ProposedFeatures,
    InitializeParams,
    TextDocumentSyncKind,
    InitializeResult,
    Diagnostic,
    DiagnosticSeverity,
    Hover,
    MarkupContent,
    Location,
    Range,
    DocumentSymbol,
    SymbolKind as LSPSymbolKind,
    SymbolInformation,
    CodeAction,
    CodeLens,
    DocumentHighlight,
    DocumentHighlightKind,
    WorkspaceEdit,
    TextEdit,
    PrepareRenameParams,
    RenameParams,
    FoldingRange,
    SelectionRange,
    InlayHint,
    SignatureHelp,
    DocumentLink
} from 'vscode-languageserver/node';

import { TextDocument } from 'vscode-languageserver-textdocument';
import { Lexer } from './lexer';
import { Parser } from './parser';
import { ProgramNode } from './ast';
import { Validator } from './validator';
import { getKeywordDoc, formatHoverDoc } from './keywordDocs';
import {
    getKeywordCompletions,
    getUnitOperationSnippets,
    getSectionCompletions,
    getParameterCompletions,
    getThermodynamicMethodCompletions,
    getContextAwareCompletions,
    isStreamNameContext,
    getStreamNameCompletions
} from './completionProvider';
import { SymbolTable, SymbolKind as ProIISymbolKind } from './symbolTable';
import { provideHover as provideSymbolHover } from './symbolHoverProvider';
import { getRichKeywordHover, getTraySizingHover, getColumnReportHover } from './keywordHoverProvider';
import { getPhaseSelectorHover } from './phaseHoverProvider';
import { getColumnDiagnostics, getColumnCodeActions } from './columnLimiterProvider';
import { buildStreamSemanticTokens, SEMANTIC_TOKEN_TYPES, SEMANTIC_TOKEN_MODIFIERS } from './streamTokenProvider';
import { ConfigurationManager } from './config';
import { formatDocument } from './formatter';
import { buildCodeLenses } from './codeLensProvider';
import { getFoldingRanges } from './foldingProvider';
import { getSelectionRanges } from './selectionRangeProvider';
import { findReadReferences, resolveReadName } from './readStatement';
import { getInlayHints } from './inlayHintProvider';
import { getSignatureHelp } from './signatureHelpProvider';

// Create LSP connection
const connection = createConnection(ProposedFeatures.all);

// Document manager
const documents: TextDocuments<TextDocument> = new TextDocuments(TextDocument);

// Configuration manager
const configManager = new ConfigurationManager();

function isDebugLoggingEnabled(): boolean {
    const raw = (process.env.PROII_LSP_DEBUG || '').toLowerCase();
    return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

function debugLog(message: string): void {
    if (isDebugLoggingEnabled()) {
        connection.console.log(message);
    }
}

// Store parsed ASTs for each document
const documentASTs: Map<string, ProgramNode> = new Map();

// Store symbol tables for each document
const documentSymbolTables: Map<string, SymbolTable> = new Map();

// Workspace folders reported by the client (used for cross-file symbol search)
let workspaceFolders: string[] = [];

// Initialize server
connection.onInitialize((params: InitializeParams): InitializeResult => {
    debugLog('PRO/II Language Server initializing...');

    workspaceFolders = (params.workspaceFolders ?? [])
        .map(f => f.uri)
        .filter(Boolean);

    if (workspaceFolders.length === 0 && params.rootUri) {
        workspaceFolders = [params.rootUri];
    }

    return {
        capabilities: {
            textDocumentSync: TextDocumentSyncKind.Incremental,
            
            // Features we'll implement
            hoverProvider: true,
            completionProvider: {
                resolveProvider: true,
                triggerCharacters: ['=', ',', ' ']
            },
            definitionProvider: true,
            referencesProvider: true,
            documentHighlightProvider: true,
            documentSymbolProvider: true,
            workspaceSymbolProvider: true,
            codeLensProvider: { resolveProvider: false },
            codeActionProvider: true,
            renameProvider: { prepareProvider: true },
            documentFormattingProvider: true,
            foldingRangeProvider: true,
            selectionRangeProvider: true,
            inlayHintProvider: true,
            signatureHelpProvider: {
                triggerCharacters: ['(', ','],
                retriggerCharacters: [',']
            },
            semanticTokensProvider: {
                legend: {
                    tokenTypes: SEMANTIC_TOKEN_TYPES,
                    tokenModifiers: SEMANTIC_TOKEN_MODIFIERS
                },
                full: true
            }
        }
    };
});

connection.onInitialized(() => {
    debugLog('✅ PRO/II Language Server initialized!');
    
    // Request initial configuration
    connection.workspace.getConfiguration('proii').then(settings => {
        configManager.updateFromSettings({ proii: settings });
        debugLog('⚙️ Configuration loaded');
    });
});

/**
 * Handle configuration changes
 */
connection.onDidChangeConfiguration((change) => {
    debugLog('⚙️ Configuration changed');
    
    connection.workspace.getConfiguration('proii').then(settings => {
        configManager.updateFromSettings({ proii: settings });
        debugLog('✅ Configuration updated');
        
        // Re-validate all open documents with new config
        documents.all().forEach(doc => {
            validateDocument(doc);
        });
    });
});

/**
 * Parse a document and store the AST
 */
function parseDocument(document: TextDocument): ProgramNode | null {
    try {
        const text = document.getText();
        const lexer = new Lexer(text);
        const tokens = lexer.tokenize();
        const parser = new Parser(tokens);
        const ast = parser.parse();
        
        documentASTs.set(document.uri, ast);
        
        // Build symbol table from AST
        const symbolTable = new SymbolTable();
        symbolTable.build(ast, text);
        documentSymbolTables.set(document.uri, symbolTable);
        
        const stats = symbolTable.getStats();
        debugLog(`✅ Parsed ${document.uri}: ${ast.sections.length} sections, ${stats.streams} streams, ${stats.components} components, ${stats.units} units`);
        
        return ast;
    } catch (error) {
        connection.console.error(`❌ Parse error in ${document.uri}: ${error}`);
        return null;
    }
}

/**
 * Validate document and send diagnostics
 */
function validateDocument(document: TextDocument): void {
    const diagnostics: Diagnostic[] = [];
    
    try {
        const text = document.getText();
        const lexer = new Lexer(text);
        const tokens = lexer.tokenize();
        
        // Check for unknown tokens
        tokens.forEach(token => {
            if (token.type === 'UNKNOWN') {
                diagnostics.push({
                    severity: DiagnosticSeverity.Warning,
                    range: {
                        start: { line: token.line - 1, character: token.column - 1 },
                        end: { line: token.line - 1, character: token.column + token.length - 1 }
                    },
                    message: `Unknown token: ${token.value}`,
                    source: 'proii-lsp'
                });
            }
        });
        
        // Try parsing
        const parser = new Parser(tokens);
        const ast = parser.parse();
        documentASTs.set(document.uri, ast);
        
        // Build symbol table from AST
        const symbolTable = new SymbolTable();
        symbolTable.build(ast, text);
        documentSymbolTables.set(document.uri, symbolTable);
        
        // Run semantic validation
        const validationConfig = configManager.get('validation');
        const validator = new Validator(ast, symbolTable, text, {
            enabled: validationConfig.checkFlowsheet,
            reportUnconsumedProducts: validationConfig.checkUnconsumedProducts,
            reportMissingSources: validationConfig.checkMissingSources,
            reportRecycles: validationConfig.checkRecycles
        }, document.uri);
        const semanticDiags = validator.toDiagnostics();
        diagnostics.push(...(semanticDiags as any));
        
        debugLog(`✅ Validated ${document.uri}: ${semanticDiags.length} semantic issues found`);
        
    } catch (error) {
        // Add parse error diagnostic
        diagnostics.push({
            severity: DiagnosticSeverity.Error,
            range: {
                start: { line: 0, character: 0 },
                end: { line: 0, character: 10 }
            },
            message: `Parse error: ${error}`,
            source: 'proii-lsp'
        });
    }
    
    // Column-limit diagnostics (80-char limit)
    const columnConfig = configManager.get('columnLimiter');
    const columnDiags = getColumnDiagnostics(document, {
        enabled: columnConfig.enabled,
        columnLimit: columnConfig.columnLimit,
        warnOnExceed: columnConfig.warnOnExceed
    });
    diagnostics.push(...columnDiags);

    connection.sendDiagnostics({ uri: document.uri, diagnostics });
}

// Document events
documents.onDidOpen((event) => {
    debugLog(`📄 Document opened: ${event.document.uri}`);
    parseDocument(event.document);
    validateDocument(event.document);
});

documents.onDidChangeContent((change) => {
    debugLog(`✏️ Document changed: ${change.document.uri}`);
    parseDocument(change.document);
    validateDocument(change.document);
});

documents.onDidClose((event) => {
    debugLog(`📪 Document closed: ${event.document.uri}`);
    documentASTs.delete(event.document.uri);
    documentSymbolTables.delete(event.document.uri);
    connection.sendDiagnostics({ uri: event.document.uri, diagnostics: [] });
});

/**
 * Extract the word (identifier) at a given position in a document.
 * Uses the same PRO/II identifier characters as the hover handler.
 */
function getWordAtPosition(document: TextDocument, position: { line: number; character: number }): string | null {
    const lines = document.getText().split('\n');
    const lineText = lines[position.line] || '';
    const char = position.character;
    let start = char;
    let end = char;
    while (start > 0 && /[A-Za-z0-9_-]/.test(lineText[start - 1])) start--;
    while (end < lineText.length && /[A-Za-z0-9_-]/.test(lineText[end])) end++;
    const word = lineText.substring(start, end);
    return word || null;
}

/**
 * Build a Range for the first occurrence of `word` on a given 0-based line.
 */
function makeWordRange(document: TextDocument, line0: number, word: string): Range {
    const lines = document.getText().split('\n');
    const lineText = (lines[line0] || '').toUpperCase();
    const col = lineText.indexOf(word.toUpperCase());
    const start = col >= 0 ? col : 0;
    return Range.create(line0, start, line0, start + word.length);
}

/**
 * Resolve the symbol at a position, honouring PRO/II context.
 *
 * An identifier can be both a stream and a unit (e.g. `HPMO` is a mixer UID
 * and a stream name). The merged symbol map only keeps one of them, so the
 * surrounding text decides which is meant:
 *   - `UID=NAME`            → unit
 *   - `FEED`/`PROD`/`STRM=` → stream
 */
function resolveSymbolAt(
    document: TextDocument,
    symbolTable: SymbolTable,
    position: { line: number; character: number }
): { word: string; symbol: ReturnType<SymbolTable['getSymbol']> } | null {
    const word = getWordAtPosition(document, position);
    if (!word) return null;

    const lineText = (document.getText().split('\n')[position.line] || '');
    const before = lineText.substring(0, position.character).toUpperCase();

    const isUnitUid = /\bUID\s*=\s*[A-Z0-9_-]*$/.test(before);
    const isStreamContext =
        /\b(FEED|PROD|PRODUCT|STRM|REFS)\s*[=]?\s*(?:[MVLWS]\s*=\s*)?[A-Z0-9_-]*$/.test(before);

    let symbol = undefined;
    if (isUnitUid) {
        symbol = symbolTable.getUnit(word);
    } else {
        const stream = symbolTable.getStream(word);
        if (isStreamContext || stream?.references.some(ref =>
            (ref.context === 'feed' || ref.context === 'product') &&
            ref.line === position.line + 1 && ref.column !== undefined &&
            position.character >= ref.column - 1 &&
            position.character <= ref.column - 1 + word.length
        )) {
            symbol = stream;
        }
    }

    if (!symbol) {
        symbol = symbolTable.getSymbol(word);
    }

    return symbol ? { word, symbol } : null;
}

/**
 * Map PRO/II SymbolKind to LSP SymbolKind for document outline.
 */
function toLSPSymbolKind(kind: ProIISymbolKind): LSPSymbolKind {
    switch (kind) {
        case ProIISymbolKind.STREAM:    return LSPSymbolKind.Variable;
        case ProIISymbolKind.UNIT:      return LSPSymbolKind.Function;
        case ProIISymbolKind.COMPONENT: return LSPSymbolKind.Enum;
        default:                        return LSPSymbolKind.Object;
    }
}

// Hover provider
connection.onHover((params): Hover | null => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;
    
    const ast = documentASTs.get(params.textDocument.uri);
    if (!ast) return null;
    
    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    
    const line = params.position.line + 1; // AST uses 1-based lines
    
    // Find what's at the cursor position
    const text = document.getText();
    const lines = text.split('\n');
    const currentLine = lines[params.position.line];
    const char = params.position.character;
    
    // Get word at position
    let start = char;
    let end = char;
    while (start > 0 && /[A-Za-z0-9_-]/.test(currentLine[start - 1])) start--;
    while (end < currentLine.length && /[A-Za-z0-9_-]/.test(currentLine[end])) end++;
    const word = currentLine.substring(start, end);
    
    if (!word) return null;
    
    debugLog(`🔍 Hover on word: "${word}" at line ${line}`);
    
    const contextualHover = getTraySizingHover(lines, params.position.line, start, word) ??
        getColumnReportHover(lines, params.position.line, start, word);
    if (contextualHover) return contextualHover;

    // Phase selectors (M=, V=, L=) inside PRODUCT/PROD specifications
    const phaseHover = getPhaseSelectorHover(lines, params.position.line, word, start);
    if (phaseHover) {
        debugLog(`✅ Found phase selector hover for: ${word}`);
        return phaseHover;
    }
    
    // Try symbol hover first (streams, components, units)
    if (symbolTable) {
        const isUnitUid =
            /\bUID\s*=\s*[A-Z0-9_-]*$/i.test(currentLine.substring(0, char).toUpperCase()) ||
            new RegExp(`\\bUID\\s*=?\\s*${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(currentLine);
        const preferredKind = isUnitUid
            ? 'unit'
            : symbolTable.getStream(word)
                ? 'stream'
                : undefined;
        const symbolHover = provideSymbolHover(
            symbolTable,
            word,
            preferredKind
        );
        if (symbolHover) {
            debugLog(`✅ Found symbol hover for: ${word}`);
            return symbolHover;
        }
    }
    
    // Try rich keyword hover (unit operations, thermo methods, parameters)
    const richHover = getRichKeywordHover(word);
    if (richHover) {
        debugLog(`✅ Found rich hover for: ${word}`);
        return richHover;
    }

    // Check if it's a multi-word keyword (e.g., "COMPONENT DATA")
    let keyword = word.toUpperCase();
    let keywordDoc = getKeywordDoc(keyword);
    
    // Try to match multi-word keywords
    if (!keywordDoc) {
        const restOfLine = currentLine.substring(start).toUpperCase();
        
        // Check for common multi-word patterns
        const multiWordPatterns = [
            'COMPONENT DATA',
            'STREAM DATA',
            'THERMODYNAMIC DATA',
            'UNIT OPERATIONS',
            'PROP DATA',
            'COMP DATA'
        ];
        
        for (const pattern of multiWordPatterns) {
            if (restOfLine.startsWith(pattern)) {
                keyword = pattern;
                keywordDoc = getKeywordDoc(pattern);
                if (keywordDoc) break;
            }
        }
    }
    
    // If we found documentation, return formatted hover
    if (keywordDoc) {
        debugLog(`✅ Found keyword hover for: ${keyword}`);
        return {
            contents: {
                kind: 'markdown',
                value: formatHoverDoc(keywordDoc)
            }
        };
    }
    
    // Fallback: show the word without documentation
    debugLog(`ℹ️ No hover information for: ${word}`);
    return {
        contents: {
            kind: 'markdown',
            value: `**${word}**\n\n*No documentation available*`
        }
    };
});

// ─── Phase 4: Navigation ───────────────────────────────────────────────────

// Go-to-Definition: jump to stream producers or to the symbol declaration
connection.onDefinition((params): Location[] | null => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!symbolTable) return null;

    const resolved = resolveSymbolAt(document, symbolTable, params.position);
    if (!resolved || !resolved.symbol) return null;
    const symbol = resolved.symbol;

    return symbolTable.getDefinitionLocations(symbol).map(definition => {
        const line0 = definition.line - 1;
        const col0 = definition.column !== undefined
            ? definition.column - 1
            : makeWordRange(document, line0, symbol.name).start.character;

        return Location.create(
            params.textDocument.uri,
            Range.create(line0, col0, line0, col0 + symbol.name.length)
        );
    });
});

// Find References: all lines where a stream / unit is used
connection.onReferences((params): Location[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!symbolTable) return [];

    const word = getWordAtPosition(document, params.position);
    if (!word) return [];

    const resolved = resolveSymbolAt(document, symbolTable, params.position);
    if (!resolved || !resolved.symbol) return [];
    const symbol = resolved.symbol;

    const locations: Location[] = [];
    const seen = new Set<string>();   // deduplicate by "line:col"

    const addLocation = (line1: number, col1: number | undefined) => {
        const line0 = line1 - 1;
        const col0 = col1 !== undefined
            ? col1 - 1
            : makeWordRange(document, line0, symbol.name).start.character;
        const key = `${line0}:${col0}`;
        if (seen.has(key)) return;
        seen.add(key);
        locations.push(Location.create(
            params.textDocument.uri,
            Range.create(line0, col0, line0, col0 + symbol.name.length)
        ));
    };

    // Always include the declaration when requested
    if (params.context.includeDeclaration) {
        addLocation(symbol.definedAt.line, symbol.definedAt.column);
    }

    for (const ref of symbol.references) {
        if (ref.context === 'definition' && !params.context.includeDeclaration) continue;
        addLocation(ref.line, ref.column);
    }

    debugLog(`🔎 Find references: ${symbol.name} → ${locations.length} location(s)`);
    return locations;
});

/**
 * Collect every occurrence of a symbol in the document.
 * The declaration is reported as Write, all other usages as Read.
 */
function collectSymbolOccurrences(
    document: TextDocument,
    symbolTable: SymbolTable,
    word: string,
    position?: { line: number; character: number }
): DocumentHighlight[] {
    const symbol = position
        ? resolveSymbolAt(document, symbolTable, position)?.symbol
        : symbolTable.getSymbol(word);
    if (!symbol) return [];

    const highlights: DocumentHighlight[] = [];
    const seen = new Set<string>();

    const add = (line1: number, col1: number | undefined, kind: DocumentHighlightKind) => {
        const line0 = line1 - 1;
        const col0 = col1 !== undefined
            ? col1 - 1
            : makeWordRange(document, line0, symbol.name).start.character;
        const key = `${line0}:${col0}`;
        if (seen.has(key)) return;
        seen.add(key);
        highlights.push(
            DocumentHighlight.create(
                Range.create(line0, col0, line0, col0 + symbol.name.length),
                kind
            )
        );
    };

    add(symbol.definedAt.line, symbol.definedAt.column, DocumentHighlightKind.Write);

    for (const ref of symbol.references) {
        add(
            ref.line,
            ref.column,
            ref.context === 'definition'
                ? DocumentHighlightKind.Write
                : DocumentHighlightKind.Read
        );
    }

    return highlights;
}

// Document Highlight: emphasise every occurrence of the symbol under the cursor
connection.onDocumentHighlight((params): DocumentHighlight[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!symbolTable) return [];

    const word = getWordAtPosition(document, params.position);
    if (!word) return [];

    const highlights = collectSymbolOccurrences(document, symbolTable, word, params.position);
    if (highlights.length > 0) {
        debugLog(`🖍️ Highlight: ${word} → ${highlights.length} occurrence(s)`);
    }
    return highlights;
});

// ─── Rename ────────────────────────────────────────────────────────────────

/** Keywords that must never be renamed. */
const NON_RENAMABLE = new Set([
    'FEED', 'PROD', 'PRODUCT', 'UID', 'NAME', 'STRM', 'REFS', 'TEMP', 'PRES',
    'PRESSURE', 'TEMPERATURE', 'RATE', 'DUTY', 'DP', 'DELP', 'DT', 'DTBB',
    'DTAD', 'FACTOR', 'PHASE', 'TYPE', 'MODEL', 'SPEC', 'VARY', 'DEFINE',
    'OPER', 'OPERATION', 'METHOD', 'SET', 'DATA', 'STREAM', 'COMPONENT',
    'THERMODYNAMIC', 'UNIT', 'OPERATIONS', 'PRINT', 'END', 'M', 'V', 'L',
    'W', 'S', 'OVHD', 'BTMS', 'FOVHD', 'FBTMS', 'FPROD', 'ROVHD', 'RBTMS',
    'RPROD', 'XOVHD', 'XBTMS', 'XPROD', 'LDRAW', 'VDRAW', 'DRAW', 'HOT',
    'COLD', 'CONFIGURE', 'PROCEDURE', 'RETURN', 'CALL', 'REAL', 'INTEGER'
]);

/** Validate that `word` is a renameable symbol and return its range. */
function prepareRename(
    document: TextDocument,
    symbolTable: SymbolTable,
    position: { line: number; character: number }
): { range: Range; placeholder: string } | null {
    const word = getWordAtPosition(document, position);
    if (!word) return null;

    const upper = word.toUpperCase();
    if (NON_RENAMABLE.has(upper)) return null;

    const resolved = resolveSymbolAt(document, symbolTable, position);
    if (!resolved || !resolved.symbol) return null;
    const symbol = resolved.symbol;

    // Only streams, units and components are renameable.
    if (symbol.kind !== ProIISymbolKind.STREAM &&
        symbol.kind !== ProIISymbolKind.UNIT &&
        symbol.kind !== ProIISymbolKind.COMPONENT) {
        return null;
    }

    const lineText = document.getText().split('\n')[position.line] || '';
    let start = position.character;
    let end = position.character;
    while (start > 0 && /[A-Za-z0-9_-]/.test(lineText[start - 1])) start--;
    while (end < lineText.length && /[A-Za-z0-9_-]/.test(lineText[end])) end++;

    return {
        range: Range.create(position.line, start, position.line, end),
        placeholder: symbol.name
    };
}

connection.onPrepareRename((params: PrepareRenameParams) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!symbolTable) return null;

    return prepareRename(document, symbolTable, params.position);
});

connection.onRenameRequest((params: RenameParams): WorkspaceEdit | null => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!symbolTable) return null;

    const prepared = prepareRename(document, symbolTable, params.position);
    if (!prepared) return null;

    const newName = params.newName.trim();
    if (!newName || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(newName)) return null;

    const highlights = collectSymbolOccurrences(
        document,
        symbolTable,
        prepared.placeholder,
        params.position
    );

    const edits: TextEdit[] = highlights.map(h => TextEdit.replace(h.range, newName));

    debugLog(`✏️ Rename: ${prepared.placeholder} → ${newName} (${edits.length} edit(s))`);

    return { changes: { [params.textDocument.uri]: edits } };
});

// Completion provider
connection.onCompletion((params) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];
    
    debugLog(`💡 Completion requested at ${params.position.line}:${params.position.character}`);
    
    const text = document.getText();
    const lines = text.split('\n');
    const currentLine = lines[params.position.line] || '';
    
    // Stream names in FEED / PROD / PRODUCT / STRM= positions
    if (isStreamNameContext(currentLine, params.position.character)) {
        const symbolTable = documentSymbolTables.get(params.textDocument.uri);
        if (symbolTable) {
            const streamNames = Array.from(symbolTable.getStreams().keys());
            const alreadyUsed = (currentLine.match(/[A-Za-z][A-Za-z0-9_-]*/g) || [])
                .filter(w => !/^(FEED|PROD|PRODUCT|STRM|REFS|M|V|L|W|S)$/i.test(w));
            const streamItems = getStreamNameCompletions(streamNames, alreadyUsed);
            if (streamItems.length > 0) {
                debugLog(`💡 Returning ${streamItems.length} stream name completions`);
                return streamItems;
            }
        }
    }
    
    // Get context-aware completions first
    const contextItems = getContextAwareCompletions(currentLine, params.position.character);
    if (contextItems.length > 0) {
        debugLog(`💡 Returning ${contextItems.length} context-aware items`);
        return contextItems;
    }
    
    // Otherwise return all available completions
    const allItems = [
        ...getSectionCompletions(),
        ...getUnitOperationSnippets(),
        ...getKeywordCompletions(),
        ...getParameterCompletions(),
        ...getThermodynamicMethodCompletions()
    ];
    
    debugLog(`💡 Returning ${allItems.length} completion items`);
    return allItems;
});

// Completion resolve (provide additional details)
connection.onCompletionResolve((item) => {
    // Item already has all details, just return it
    return item;
});

// Document formatting: align keywords, values and comments to fixed columns
connection.onDocumentFormatting((params): TextEdit[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    const formatConfig = configManager.get('format');
    const edits = formatDocument(document, {
        tabSize: formatConfig.tabSize,
        unitStartColumn: formatConfig.unitStartColumn,
        parameterStartColumn: formatConfig.parameterStartColumn,
        valueColumn: formatConfig.valueColumn,
        commentColumn: formatConfig.commentColumn,
        alignComments: formatConfig.alignComments
    });

    debugLog(`🧹 Format: ${edits.length} line(s) changed`);
    return edits;
});

connection.onCodeAction((params): CodeAction[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];
    const columnConfig = configManager.get('columnLimiter');
    return getColumnCodeActions(document, params.context.diagnostics, {
        enableAutoFix: columnConfig.enableAutoFix,
        columnLimit: columnConfig.columnLimit
    });
});

// Document Symbols: populate the Outline panel with sections → streams/units/components
connection.onDocumentSymbol((params): DocumentSymbol[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    const ast = documentASTs.get(params.textDocument.uri);
    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!ast || !symbolTable) return [];

    // Section type → human-readable label
    const sectionLabel: Record<string, string> = {
        COMPONENT_DATA:    'Component Data',
        STREAM_DATA:       'Stream Data',
        THERMODYNAMIC_DATA:'Thermodynamic Data',
        UNIT_OPERATIONS:   'Unit Operations',
        PRINT:             'Print',
        OTHER:             'Other'
    };

    const docSymbols: DocumentSymbol[] = [];

    for (const section of ast.sections) {
        const sectionRange = Range.create(
            section.startLine - 1, 0,
            section.endLine - 1, 0
        );
        const label = sectionLabel[section.sectionType] ?? section.sectionType;
        const children: DocumentSymbol[] = [];

        // Collect children that fall inside this section's line range
        for (const sym of symbolTable.getAllSymbols()) {
            const symLine0 = sym.definedAt.line - 1;
            const inSection =
                symLine0 >= section.startLine - 1 &&
                symLine0 <= section.endLine - 1;

            if (!inSection) continue;

            const symRange = makeWordRange(document, symLine0, sym.name);
            const lspKind = toLSPSymbolKind(sym.kind);

            let detail: string | undefined;
            if (sym.kind === ProIISymbolKind.UNIT && sym.metadata?.unitType) {
                detail = sym.metadata.unitType as string;
            } else if (sym.kind === ProIISymbolKind.COMPONENT && sym.metadata?.componentName) {
                detail = sym.metadata.componentName as string;
            }

            children.push(DocumentSymbol.create(
                sym.name,
                detail,
                lspKind,
                symRange,
                symRange
            ));
        }

        // Sort children by line
        children.sort((a, b) => a.range.start.line - b.range.start.line);

        docSymbols.push(DocumentSymbol.create(
            label,
            undefined,
            LSPSymbolKind.Module,
            sectionRange,
            sectionRange,
            children
        ));
    }

    debugLog(`📋 Document symbols: ${docSymbols.length} sections`);
    return docSymbols;
});

// Code Lens: inline feed/product counts and stream usage
connection.onCodeLens((params): CodeLens[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    const lensConfig = configManager.get('codeLens');
    if (!lensConfig.enabled) return [];

    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!symbolTable) return [];

    const ast = documentASTs.get(params.textDocument.uri);
    const lenses = buildCodeLenses(document, symbolTable, ast, {
        showUnitSummary: lensConfig.showUnitSummary,
        showStreamUsage: lensConfig.showStreamUsage
    });
    debugLog(`🔍 Code lens: ${lenses.length} annotation(s)`);
    return lenses;
});

// Workspace Symbols: cross-file search for streams, units and components
connection.onWorkspaceSymbol((params): SymbolInformation[] => {
    const query = (params.query || '').trim().toUpperCase();
    const results: SymbolInformation[] = [];

    for (const [uri, symbolTable] of documentSymbolTables) {
        for (const sym of symbolTable.getAllSymbols()) {
            if (query && !sym.name.toUpperCase().includes(query)) continue;

            const line0 = sym.definedAt.line - 1;
            const col0 = sym.definedAt.column !== undefined
                ? sym.definedAt.column - 1
                : 0;

            let detail: string | undefined;
            if (sym.kind === ProIISymbolKind.UNIT && sym.metadata?.unitType) {
                detail = sym.metadata.unitType as string;
            } else if (sym.kind === ProIISymbolKind.COMPONENT && sym.metadata?.componentName) {
                detail = sym.metadata.componentName as string;
            } else if (sym.kind === ProIISymbolKind.STREAM && sym.metadata?.description) {
                detail = sym.metadata.description as string;
            }

            results.push(
                SymbolInformation.create(
                    sym.name,
                    toLSPSymbolKind(sym.kind),
                    Range.create(line0, col0, line0, col0 + sym.name.length),
                    uri,
                    detail
                )
            );
        }
    }

    // Exact prefix matches first, then alphabetical.
    results.sort((a, b) => {
        const aPrefix = a.name.toUpperCase().startsWith(query) ? 0 : 1;
        const bPrefix = b.name.toUpperCase().startsWith(query) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
        return a.name.localeCompare(b.name);
    });

    debugLog(`🔎 Workspace symbols: "${params.query}" → ${results.length} result(s)`);
    return results;
});

// Semantic tokens: highlight defined stream names throughout the document
connection.languages.semanticTokens.on((params) => {    const document = documents.get(params.textDocument.uri);
    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!document || !symbolTable) {
        return { data: [] };
    }
    const streamConfig = configManager.get('streamNames');
    return buildStreamSemanticTokens(document, symbolTable, streamConfig);
});

// Folding ranges: sections, unit-operation blocks, multi-line statements and
// comment banners
connection.onFoldingRanges((params): FoldingRange[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    const ranges = getFoldingRanges(document.getText());
    debugLog(`📐 Folding ranges: ${ranges.length}`);
    return ranges;
});

// Selection ranges: word → statement → unit block → section → document
connection.onSelectionRanges((params): SelectionRange[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    return getSelectionRanges(document.getText(), params.positions);
});

// Inlay hints: resolved stream descriptions and unit types, shown inline
connection.languages.inlayHint.on((params): InlayHint[] => {
    const document = documents.get(params.textDocument.uri);
    const symbolTable = documentSymbolTables.get(params.textDocument.uri);
    if (!document || !symbolTable) return [];

    const inlayConfig = configManager.get('inlayHints');
    if (!inlayConfig.enabled) return [];

    const hints = getInlayHints(
        document.getText(),
        symbolTable,
        params.range,
        {
            streamDescriptions: inlayConfig.streamDescriptions,
            unitTypes: inlayConfig.unitTypes,
            maxDescriptionLength: inlayConfig.maxDescriptionLength
        }
    );
    debugLog(`💬 Inlay hints: ${hints.length}`);
    return hints;
});

// Signature help: basis qualifiers such as RATE(W,TM/D) and PRES(BAR)
connection.onSignatureHelp((params): SignatureHelp | null => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const lines = document.getText().split(/\r?\n/);
    const line = lines[params.position.line] ?? '';
    return getSignatureHelp(line, params.position.character);
});

// Document links: a READ statement names a remote file that is inserted at the
// statement location (manual pp. 34-35)
connection.onDocumentLinks((params): DocumentLink[] => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return [];

    const inputName = document.uri.split('/').pop() || '';
    const links: DocumentLink[] = [];

    for (const reference of findReadReferences(document.getText())) {
        const resolved = resolveReadName(reference.written, inputName);
        if (resolved.selfReference) continue;

        const target = document.uri.replace(/[^/]*$/, resolved.resolved);
        links.push({
            range: {
                start: { line: reference.line, character: reference.startCharacter },
                end: { line: reference.line, character: reference.endCharacter }
            },
            target,
            tooltip: `READ ${reference.written} → ${resolved.resolved}`
        });
    }

    debugLog(`🔗 Document links: ${links.length}`);
    return links;
});

// Make the document manager listen on the connection
documents.listen(connection);

// Start listening for messages
connection.listen();

debugLog('🎧 PRO/II Language Server listening...');
