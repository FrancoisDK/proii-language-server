# PRO/II Language Server - Comprehensive Analysis

**Date:** June 20, 2026  
**Version Analyzed:** v2.0.0-alpha.6  
**Status:** Deep dive + Code Review + Extension Roadmap

---

## Part 1: Deep Dive into Core Components

### 1.1 Lexer (lexer.ts) - Tokenization Engine

#### Architecture
The lexer converts raw PRO/II text into a stream of tokens using **character-by-character scanning** with lookahead.

#### Key Algorithm Insights

```typescript
// Main loop: scanToken() called for each character
while (position < length) {
    char = currentChar()
    
    if (isWhitespace) → skip
    if (isComment) → scanComment()
    if (isOperator) → createToken(operator)
    if (isAlpha) → scanIdentifier() → checkIfKeyword()
    if (isDigit) → scanNumber()
}
```

#### Design Patterns Used

1. **State Machine**: Tracks position, line, column
2. **Lookahead**: `peek()` for 1-char lookahead (negative number detection)
3. **Token Stream**: Returns array of tokens with metadata

#### Strengths ✅

- **Comprehensive token types** (50+ types including all PRO/II keywords)
- **Position tracking**: Each token records line/column for error reporting
- **Smart number parsing**: Handles scientific notation (1.5E-3, 3.14, -25)
- **Comment handling**: Strips `$` and `%` comments
- **Continuation support**: Recognizes `&` line continuation
- **Identifier flexibility**: Supports hyphens in names (e.g., F-100, FEED-1)

#### Issues Found 🔴

1. **Hyphenated Identifier Handling**
   ```typescript
   // Current: If '-' is encountered after identifier, tries to pop last token
   // Problem: Doesn't handle start-of-line hyphens well
   // Risk: Could fail for cases like:
   // FEED = -STREAM1  (negative reference?)
   ```

2. **Scientific Notation Edge Case**
   ```typescript
   // Supports 1.5E-3 but parsing is basic
   // What about: 1E+3, 1.E3, .5E-3?
   // Need test coverage for all scientific formats
   ```

3. **String Handling Missing**
   ```typescript
   // TokenType.STRING defined but never tokenized
   // Lines with quoted strings will break
   // Example: NAME = "Separator Unit"
   ```

#### Recommendations 💡

- Add comprehensive scientific notation tests
- Implement quoted string parsing (string literals)
- Document the hyphenated identifier behavior with examples
- Consider whitespace preservation for multiline formatting

---

### 1.2 Parser (parser.ts) - AST Generation

#### Architecture
**Recursive descent parser** that builds an Abstract Syntax Tree from tokens.

#### Parsing Strategy

```
Program
├── Section (repeating)
│   ├── Section Header (COMPONENT DATA, STREAM DATA, etc.)
│   └── Statements (repeating until next section)
│       ├── COMPONENT statement
│       ├── STREAM statement
│       ├── THERMODYNAMIC statement
│       ├── UNIT OPERATION statement
│       └── PRINT statement
```

#### Key Algorithms

1. **Section Detection**
   ```typescript
   if (check(COMPONENT) && checkNext(DATA)) → parse COMPONENT DATA
   if (check(STREAM) && checkNext(DATA)) → parse STREAM DATA
   if (check(UNIT_OPERATIONS)) → parse UNIT OPERATIONS
   ```

2. **Statement Parsing**
   - Looks for line boundaries (NEWLINE tokens)
   - Handles multi-line statements with `&` continuation
   - Parses parameters: NAME = VALUE
   - Collects stream references (FEED, PROD)

3. **Safety Features**
   ```typescript
   loopGuard = 0
   maxIterations = tokens.length * 2  // Prevent infinite loops
   
   if (position doesn't advance) → force advance
   if (loopGuard exceeded) → throw error with context
   ```

#### Strengths ✅

- **Robust error recovery**: Detects infinite loops and reports with line/token context
- **Multi-statement handling**: Correctly parses all major section types
- **Feed/product stream tracking**: Separates and stores stream references by type
- **Parameter extraction**: Handles NAME=VALUE pairs with operators
- **Continuation support**: Properly handles `&` multi-line statements
- **Well-structured AST**: Clean node types with complete metadata

#### Issues Found 🔴

1. **Incomplete PRO/II Coverage**
   ```typescript
   // Missing statement types:
   - COLUMN parameters: NSTAGE, COND, REBOIL not explicitly parsed
   - PUMP parameters: HEAD, NPSH not recognized
   - Advanced unit types: STCALC, CALCULATOR barely covered
   - Advanced keywords: DEFINE, VARY, SET statements incomplete
   ```

2. **Error Reporting**
   ```typescript
   // Silently skips unknown tokens
   // No warnings for likely syntax errors
   // Example: FLASH UID F-1 with UNKNOWN_PARAM=10
   //          → parsed but not validated
   ```

3. **Statement Boundary Detection**
   ```typescript
   // Relies on NEWLINE tokens to detect statement ends
   // What about statements without explicit newlines?
   // What about inline comments that break parsing?
   
   // Example (may fail):
   FLASH UID F-1 $ inline comment
   FEED INLET
   ```

4. **Stream Notation Not Fully Parsed**
   ```typescript
   // PROD=V=VAPOR, L=LIQUID (dual product syntax)
   // Currently treated as generic VALUE
   // Should extract V→VAPOR, L→LIQUID mapping
   ```

#### Recommendations 💡

- Add parser tests for all unit operation types
- Implement statement-end detection with inline comment support
- Add error recovery modes (skip invalid statements gracefully)
- Extend parameter parsing for unit-specific keywords
- Add validation layer (post-parse semantic checks)

---

### 1.3 Symbol Table (symbolTable.ts) - Semantic Analysis

#### Architecture
Walks the AST and collects symbol definitions, tracking usage patterns.

#### Symbol Types

```typescript
enum SymbolKind {
    STREAM = 'stream',      // Defined in STREAM DATA
    UNIT = 'unit',          // Defined in UNIT OPERATIONS
    COMPONENT = 'component', // Defined in COMPONENT DATA
    PARAMETER = 'parameter'  // Various parameters
}

interface Symbol {
    name: string;
    kind: SymbolKind;
    definedAt: { line, column };
    references: Array<{ line, column, context }>;
    metadata: {
        // Dynamic fields:
        unitType?, libid?, componentName?
        temp?, pres?, rate?, phase?, description?
        formula?, molecularWeight?, ...
    }
}
```

#### Processing Pipeline

1. **Component Data Processing**
   - Collects LIBID → component mappings
   - Stores library indices (2, 3, 4, 5, etc.)

2. **Stream Data Processing**
   - Extracts stream names from PROP and COMP statements
   - Records definition line number

3. **Unit Operations Processing**
   - Records UID as unit definition
   - Collects FEED streams with usage context
   - Collects PROD streams with usage context

#### Strengths ✅

- **Reference tracking**: Maps every usage back to definition
- **Multi-context awareness**: Distinguishes feed vs product usage
- **Flexible metadata**: Can store unit type, properties, descriptions
- **Line-based location**: Supports IDE navigation (go-to-def)

#### Issues Found 🔴

1. **Incomplete Stream Property Extraction**
   ```typescript
   // Symbol table can store metadata:
   //   temp, pres, rate, phase, description
   // But no parsing logic extracts these from:
   //   PROP DATA sections
   //   COMP statements with rates
   // → Properties are never populated!
   ```

2. **Undefined Symbol Detection Missing**
   ```typescript
   // If FEED=UNKNOWN_STREAM is used,
   // symbol table doesn't warn that it's undefined
   // Validation needs to be added:
   //   - Stream used but not defined?
   //   - Component used but not in library?
   //   - Unit UID duplicate?
   ```

3. **Duplicate Detection Absent**
   ```typescript
   // No check for:
   //   STREAM S1 ... (defined line 5)
   //   STREAM S1 ... (defined line 10) ← duplicate!
   //
   // Should warn about duplicate definitions
   ```

4. **Component Database Not Integrated**
   ```typescript
   // Symbol table stores libid (2, 3, etc.)
   // But no mapping to actual component names
   // → LIBID=2 doesn't tell you it's METHANE
   // Needs integration with PRO/II component database
   ```

#### Recommendations 💡

- Add property extraction from PROP/COMP statements
- Implement validation phase:
  - Undefined stream warnings
  - Duplicate definition errors
  - Component library validation
- Add component database lookup (LIBID → name mapping)
- Implement cross-reference analysis (dependency graph)

---

### 1.4 LSP Server (server.ts) - Protocol Implementation

#### How It Works

```
VS Code (Client)
    ↓ [JSON-RPC over stdio]
Language Server (Node.js)
    ↓ [internal processing]
Lexer → Parser → Symbol Table → Feature Providers
    ↓ [JSON-RPC response]
VS Code (Display result)
```

#### Features Implemented

| Feature | Status | Handler |
|---------|--------|---------|
| Syntax Highlight | ✅ | TextMate grammar |
| Hover Tooltip | ✅ | `onHover` |
| Completion | ✅ | `onCompletion` |
| Go-to-Definition | ✅ | `onDefinition` |
| Find References | ✅ | `onReferences` |
| Document Symbols | ✅ | `onDocumentSymbol` |
| Diagnostics | ✅ | `onDidChangeTextDocument` |
| Code Actions | ✅ | `onCodeAction` |
| Semantic Tokens | ✅ | `onSemanticTokens` |

#### Request Handlers

```typescript
// Pattern:
connection.onHover((params) => {
    const document = documents.get(params.textDocument.uri)
    const ast = documentASTs.get(document.uri)
    const symbolTable = documentSymbolTables.get(document.uri)
    
    // Use AST + symbol table to compute response
    return provideHover(ast, symbolTable, position)
})
```

#### Strengths ✅

- **Proper LSP implementation**: Uses vscode-languageserver library correctly
- **Document caching**: Stores AST and symbol tables per document
- **Incremental sync**: `TextDocumentSyncKind.Incremental`
- **Multi-feature support**: 8+ LSP features implemented
- **Error handling**: Catches parse errors and logs them

#### Issues Found 🔴

1. **Performance**: No caching of feature results
   ```typescript
   // Every hover request re-parses and re-analyzes
   // Should cache results between requests
   // For large files (1000+ lines), this is slow
   ```

2. **Incomplete Diagnostics**
   ```typescript
   // Only checks for UNKNOWN tokens and column limit
   // Missing:
   //   - Undefined stream usage
   //   - Duplicate definitions
   //   - Invalid parameters
   //   - Type mismatches
   ```

3. **No Configuration Support**
   ```typescript
   // Settings listed but never read:
   //   proii.columnLimiter.enabled
   //   proii.columnLimiter.columns (default 80)
   //   proii.semanticTokens.streamNames (enable coloring)
   // → Can't customize behavior
   ```

4. **Text Synchronization Issues**
   ```typescript
   // Uses Incremental sync but may not handle all cases
   // What if user makes large edits?
   // What if document is never fully parsed?
   ```

#### Recommendations 💡

- Add memoization for feature results
- Implement full semantic diagnostics
- Add configuration endpoint handlers
- Implement workspace symbol search
- Add language detection for `.inp` vs `.out` files

---

## Part 2: Code Review & Issue Analysis

### 2.1 Critical Issues

#### Issue 1: String Literal Support Missing
**Severity:** HIGH  
**Files:** `lexer.ts`, `parser.ts`

```typescript
// ❌ Not tokenized:
NAME = "Separator Unit"
DESCRIPTION = "Feed stream from storage"

// Impact: Files with quoted strings will tokenize incorrectly
// Fix: Add string scanning in lexer.scanToken()
```

**Recommended Fix:**
```typescript
// In lexer.ts scanToken():
if (char === '"') {
    this.scanString();  // new method
    return;
}

// Add:
private scanString(): void {
    const startCol = this.column;
    let value = '';
    this.advance(); // skip opening quote
    
    while (this.currentChar() !== '"' && !this.isAtEnd()) {
        value += this.currentChar();
        this.advance();
    }
    
    if (this.currentChar() === '"') {
        this.advance(); // skip closing quote
    }
    
    this.tokens.push(this.createToken(TokenType.STRING, value, value.length + 2, startCol));
}
```

---

#### Issue 2: No Semantic Validation
**Severity:** HIGH  
**Files:** `symbolTable.ts`, `server.ts`

```typescript
// ❌ These errors go undetected:
UNIT OPERATIONS
  FLASH UID F-1
    FEED INLET         ← INLET never defined!
    PROD V=VAPOR       ← No validation

// ✅ Should produce diagnostics:
[Line 4] Error: Undefined stream 'INLET'
[Line 5] Warning: Stream 'VAPOR' never used in model
```

**Recommended Fix:**
Implement a validation phase in server.ts:
```typescript
function validateDocument(ast: ProgramNode, symbolTable: SymbolTable): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    
    // Check for undefined streams
    for (const unit of ast.units) {
        for (const feed of unit.feedStreams) {
            if (!symbolTable.getSymbol(feed.name)) {
                diagnostics.push({
                    severity: DiagnosticSeverity.Error,
                    message: `Undefined stream '${feed.name}'`,
                    range: toRange(feed.location)
                });
            }
        }
    }
    
    // Check for unused streams
    for (const [streamName, symbol] of symbolTable.getStreams()) {
        if (symbol.references.length === 0) {
            diagnostics.push({
                severity: DiagnosticSeverity.Warning,
                message: `Stream '${streamName}' is defined but never used`,
                range: toRange(symbol.definedAt)
            });
        }
    }
    
    return diagnostics;
}
```

---

#### Issue 3: Column Limiter Incomplete
**Severity:** MEDIUM  
**Files:** `columnLimiterProvider.ts`

```typescript
// ✅ Current: Warns if line > 80 chars
// ❌ Missing:
//   - Configuration not read
//   - Quick fix for continuation with & doesn't work properly
//   - Quick fix for comment move incomplete

// Should:
// 1. Read proii.columnLimiter.enabled from config
// 2. Read proii.columnLimiter.columns (default 80)
// 3. Provide working quick fixes
```

---

### 2.2 Code Quality Issues

#### Issue 4: No Type Safety in AST
**Severity:** MEDIUM  
**File:** `ast.ts`

```typescript
// ❌ Current: statementType is string
type UnitOperationNode = {
    statementType: string  // Could be anything!
}

// ✅ Better: Use union type
type UnitOperationNode = {
    statementType: 'FLASH' | 'COLUMN' | 'HX' | 'PUMP' | 'COMPRESSOR' | ...
}

// Benefits:
// - Compile-time checking
// - IDE autocomplete
// - Prevents typos
```

---

#### Issue 5: No Test Coverage for Parser
**Severity:** MEDIUM  
**Files:** `test/parser.smoke.test.ts`

```typescript
// Current: Only 1 smoke test!
test('basic parse test', () => {
    const input = `COMPONENT DATA
  COMPONENT C1 / METHANE / & /
    LIBID=2
    BANK = 01`;
    
    const parser = new Parser(new Lexer(input).tokenize());
    const ast = parser.parse();
    expect(ast).toBeDefined();
});

// ❌ Missing:
// - Individual statement parsing tests
// - Error recovery tests
// - Edge cases (empty sections, malformed input)
// - All unit operation types
// - Multi-line continuation handling
```

---

#### Issue 6: Inconsistent Error Handling
**Severity:** MEDIUM  
**Files:** `lexer.ts`, `parser.ts`, `server.ts`

```typescript
// ❌ Inconsistent approaches:
// lexer.ts: Just skips unknown characters
// parser.ts: Throws with detailed error message
// server.ts: Catches all errors silently

// ✅ Should standardize:
// - Define custom error types
// - Provide position/context in all errors
// - Log at appropriate levels
```

---

### 2.3 Performance Issues

#### Issue 7: No Caching of Results
**Severity:** MEDIUM  
**File:** `server.ts`

```typescript
// ❌ Current: Every request re-parses
connection.onHover((params) => {
    const document = documents.get(params.textDocument.uri)
    const text = document.getText()  // ← Full document
    const lexer = new Lexer(text)
    const tokens = lexer.tokenize()   // ← Parse again
    const parser = new Parser(tokens)
    const ast = parser.parse()        // ← Parse again!
    // ...
})

// ✅ Better: Cache at document level
const documentParseCache: Map<string, {
    text: string;
    tokens: Token[];
    ast: ProgramNode;
}> = new Map();

function getDocumentAST(uri: string, text: string) {
    const cached = documentParseCache.get(uri);
    if (cached && cached.text === text) {
        return cached.ast;
    }
    
    // Only parse if text changed
    const tokens = new Lexer(text).tokenize();
    const ast = new Parser(tokens).parse();
    documentParseCache.set(uri, { text, tokens, ast });
    return ast;
}
```

---

## Part 3: Extension Recommendations & Roadmap

### 3.1 High Priority Enhancements

#### E1: Implement Semantic Validation
**Complexity:** MEDIUM | **Effort:** 4-6 hours

**Features:**
- Undefined stream detection
- Unused stream warnings
- Duplicate definition errors
- Component library validation
- Parameter type checking

**Files to create:**
- `validator.ts` - Validation engine
- `validator.test.ts` - Test suite

**Example Usage:**
```typescript
const validator = new Validator(ast, symbolTable);
const errors = validator.validate();
// [
//   { line: 10, message: "Undefined stream 'FEED1'" },
//   { line: 15, message: "Duplicate unit UID 'FLASH1'" }
// ]
```

---

#### E2: Add String & Advanced Type Support
**Complexity:** LOW | **Effort:** 2-3 hours

**Current Gap:**
```typescript
// Not tokenized:
NAME = "Separator Unit"
DESCRIPTION = "A unit for separating"
```

**Implementation:**
```typescript
// In lexer.ts:
1. Add string scanning method
2. Handle escape sequences (\"→", \\→\)
3. Add STRING token type
4. Update parser to handle strings

// Test:
const lexer = new Lexer('NAME = "Test Unit"');
const tokens = lexer.tokenize();
// [UID, EQUALS, STRING("Test Unit"), EOF]
```

---

#### E3: Complete Configuration Support
**Complexity:** LOW | **Effort:** 2-3 hours

**Missing Configuration:**
```json
{
  "proii.columnLimiter.enabled": true,
  "proii.columnLimiter.columns": 80,
  "proii.semanticTokens.streamNames": true,
  "proii.hover.showExamples": true,
  "proii.completion.snippets": true
}
```

**Implementation:**
```typescript
// Add to server.ts:
connection.onDidChangeConfiguration((change) => {
    const settings = change.settings.proii || {};
    
    config = {
        columnLimiter: {
            enabled: settings.columnLimiter?.enabled ?? true,
            columns: settings.columnLimiter?.columns ?? 80
        },
        semanticTokens: {
            streamNames: settings.semanticTokens?.streamNames ?? true
        }
    };
    
    // Re-validate all open documents with new settings
    documents.all().forEach(validateDocument);
});
```

---

### 3.2 Medium Priority Enhancements

#### E4: Property Extraction from Stream Data
**Complexity:** MEDIUM | **Effort:** 3-4 hours

**Current Issue:**
```typescript
// Streams defined but properties not extracted
STREAM DATA
  S1        PROP(IN) TEMP=100 PRES=50 RATE=1000

// Symbol table stores:
// { name: 'S1', definedAt: line 2 }
// But metadata is empty! temp, pres, rate never populated
```

**Implementation:**
Add parser extension:
```typescript
// In parser.ts:
function parseStreamProperties(streamNode: IdentifierNode): StreamProperties {
    const props = {
        temp: undefined,
        pres: undefined,
        rate: undefined,
        rateUnit: 'kg/hr'
    };
    
    while (!this.isEndOfStatement()) {
        if (this.check(TokenType.TEMP)) {
            this.advance();
            props.temp = this.parseValue();
        } else if (this.check(TokenType.PRES)) {
            props.pres = this.parseValue();
        } else if (this.check(TokenType.RATE)) {
            props.rate = this.parseValue();
        }
    }
    
    return props;
}
```

**Benefit:** Hover tooltips can show:
```
Stream: INLET
├─ Temperature: 100°C
├─ Pressure: 50 bar
└─ Rate: 1000 kg/hr
```

---

#### E5: Component Database Integration
**Complexity:** MEDIUM | **Effort:** 4-5 hours

**Current Limitation:**
```typescript
// Parser knows libid=2 but not what component is
COMPONENT DATA
  COMPONENT C1 / METHANE / & /
    LIBID=2
    BANK=01

// Symbol table stores libid but not component name
// LIBID=2 should map to "METHANE" or "METHANE (C1)"
```

**Implementation:**
1. Add component database file:
   ```json
   {
     "2": { "name": "METHANE", "formula": "CH4", "type": "Hydrocarbon" },
     "3": { "name": "ETHANE", "formula": "C2H6", "type": "Hydrocarbon" },
     ...
   }
   ```

2. Update symbol table:
   ```typescript
   getComponent(libid: number): ComponentInfo | undefined {
       return COMPONENT_DB[libid];
   }
   ```

3. Enhance hover:
   ```
   Component: METHANE (LIBID: 2)
   ├─ Formula: CH4
   ├─ Type: Hydrocarbon
   └─ Molecular Weight: 16.04 g/mol
   ```

---

#### E6: Advanced Parameter Recognition
**Complexity:** MEDIUM | **Effort:** 4-5 hours

**Current Limitation:**
```typescript
// Generic parameter parsing treats all parameters the same
COLUMN UID C-1
  NSTAGE=20        ← parsed as generic UID=VALUE
  FEED=10/INLET    ← not recognized as NSTAGE with special handling
  REFLUX=2.5       ← not recognized as REFLUX parameter

// Should recognize unit-specific parameters:
// FLASH: TEMP, PRES
// COLUMN: NSTAGE, FEED stage, REFLUX, REBOIL
// HX: TEMP(inlet), TEMP(outlet), DUTY
// PUMP: HEAD, EFF, NPSH
```

**Implementation:**
```typescript
// Create unit-specific parameter schemas:
const UNIT_PARAMETERS = {
    'FLASH': {
        'TEMP': { type: 'number', unit: '°C', range: [-273, 500] },
        'PRES': { type: 'number', unit: 'bar', range: [0, 1000] },
        'ISOT': { type: 'boolean' }
    },
    'COLUMN': {
        'NSTAGE': { type: 'integer', range: [1, 1000] },
        'FEED': { type: 'stream-stage', format: 'STAGE/STREAM' },
        'REFLUX': { type: 'number', range: [0, 100] },
        'REBOIL': { type: 'number' }
    }
};

// Use for validation and hover:
function validateUnitParameter(unitType, paramName, value) {
    const schema = UNIT_PARAMETERS[unitType];
    if (!schema || !schema[paramName]) {
        return { valid: false, message: `Unknown parameter '${paramName}' for ${unitType}` };
    }
    
    const param = schema[paramName];
    // Type check, range check, etc.
}
```

---

### 3.3 Lower Priority Enhancements

#### E7: Workspace Symbol Search
**Complexity:** MEDIUM | **Effort:** 3-4 hours

**Feature:** Search all symbols across all documents
```typescript
// User: Ctrl+T → "Find all symbols"
// Searches for FLASH units, STREAM definitions, etc.
connection.onWorkspaceSymbol((params) => {
    const results: SymbolInformation[] = [];
    
    documents.all().forEach(doc => {
        const symbolTable = documentSymbolTables.get(doc.uri);
        for (const [name, symbol] of symbolTable.getAll()) {
            if (name.toUpperCase().includes(params.query.toUpperCase())) {
                results.push({
                    name: name,
                    kind: toSymbolKind(symbol.kind),
                    location: { uri: doc.uri, range: toRange(symbol.definedAt) }
                });
            }
        }
    });
    
    return results;
});
```

---

#### E8: Rename Support
**Complexity:** MEDIUM | **Effort:** 4-5 hours

**Feature:** Rename symbol across document
```typescript
// User: Right-click on "INLET" → "Rename Symbol"
// Renames all references to "INLET" to new name

connection.onRenameRequest((params) => {
    const document = documents.get(params.textDocument.uri);
    const symbolTable = documentSymbolTables.get(document.uri);
    
    const symbol = symbolTable.getSymbolAt(params.position);
    if (!symbol) return null;
    
    const edits: TextEdit[] = [];
    
    // Replace definition
    edits.push({
        range: toRange(symbol.definedAt),
        newText: params.newName
    });
    
    // Replace all references
    for (const ref of symbol.references) {
        edits.push({
            range: toRange(ref),
            newText: params.newName
        });
    }
    
    return { changes: { [document.uri]: edits } };
});
```

---

#### E9: Format Document Support
**Complexity:** MEDIUM | **Effort:** 5-6 hours

**Feature:** Auto-format PRO/II code
```typescript
// Rules:
// 1. Indent continuation lines
// 2. Align parameters
// 3. Add/remove spaces around =
// 4. Line wrap at 80 chars
// 5. Standardize comment format

connection.onDocumentFormatting((params) => {
    const document = documents.get(params.textDocument.uri);
    const formatted = formatProIICode(document.getText(), params.options);
    
    return [{
        range: {
            start: { line: 0, character: 0 },
            end: { line: document.lineCount, character: 0 }
        },
        newText: formatted
    }];
});
```

---

#### E10: Syntax Error Recovery
**Complexity:** HIGH | **Effort:** 6-8 hours

**Current Issue:**
```typescript
// Parser throws on errors
UNIT OPERATIONS
  FLASH UID F-1
    INVALID_PARAM=value  ← Parser may fail
    FEED INLET

// Should recover gracefully:
// 1. Skip unknown parameter
// 2. Continue parsing next statement
// 3. Report warning/error
// 4. Try to parse rest of file
```

**Implementation:**
```typescript
function parseUnitOperation(): UnitOperationNode | null {
    try {
        // ... normal parsing ...
    } catch (error) {
        // Error recovery mode
        connection.console.warn(`Parse error at line ${this.getCurrentLine()}: ${error}`);
        
        // Skip to next statement boundary
        while (!this.isAtEnd() && !this.isStatementStart()) {
            this.advance();
        }
        
        // Return partial AST node with error flag
        return {
            type: 'UnitOperation',
            hasError: true,
            error: error.message,
            // ... partial data collected so far ...
        };
    }
}
```

---

## Part 4: Testing Strategy

### Current Test Coverage

| Component | Tests | Status |
|-----------|-------|--------|
| Lexer | 22 | ✅ Good |
| Parser | 1 | ❌ Inadequate |
| Symbol Table | Partial | ⚠️ Needs expansion |
| Completion Provider | Basic | ⚠️ Needs unit tests |
| Hover Provider | Basic | ⚠️ Needs unit tests |
| Server | None | ❌ Missing |

### Recommended Test Coverage

```typescript
// Priority 1: Parser comprehensive tests
test('parses FLASH with all parameters', () => {...})
test('parses COLUMN with stage/feed notation', () => {...})
test('parses HX with dual feeds', () => {...})
test('handles multi-line continuation', () => {...})
test('recovers from syntax errors', () => {...})

// Priority 2: Symbol table validation
test('detects undefined stream usage', () => {...})
test('detects duplicate definitions', () => {...})
test('tracks stream usage correctly', () => {...})

// Priority 3: Feature providers
test('hover shows stream properties', () => {...})
test('completion suggests defined streams', () => {...})
test('go-to-def navigates correctly', () => {...})
test('diagnostics report errors', () => {...})

// Priority 4: Integration tests
test('end-to-end: parse → hover → navigate', () => {...})
test('handles large files (1000+ lines)', () => {...})
test('concurrent document editing', () => {...})
```

---

## Part 5: Implementation Priority Matrix

### Quick Wins (1-2 days)
1. ✅ **E1**: Semantic Validation (2-3 hours)
2. ✅ **E3**: Configuration Support (2-3 hours)
3. ✅ Fix String Tokenization (1-2 hours)
4. ✅ Add Parser Tests (1-2 hours)

### Medium Effort (3-5 days)
5. **E4**: Property Extraction (3-4 hours)
6. **E5**: Component Database (4-5 hours)
7. **E6**: Advanced Parameters (4-5 hours)
8. **E7**: Workspace Symbols (3-4 hours)

### Larger Effort (1+ weeks)
9. **E8**: Rename Support (4-5 hours)
10. **E9**: Format Document (5-6 hours)
11. **E10**: Error Recovery (6-8 hours)

---

## Conclusion

### Strengths of Current Implementation
✅ Solid foundation: Lexer + Parser + Basic LSP working  
✅ Good error recovery: Loop guards prevent infinite loops  
✅ Multi-feature support: 8 LSP features partially implemented  
✅ Clean architecture: Modular design, easy to extend  

### Critical Gaps
❌ No semantic validation (undefined streams, duplicates)  
❌ String literals not tokenized  
❌ Configuration not read  
❌ Parser tests minimal (1 test)  
❌ Stream properties not extracted  

### Next Steps
1. Fix string tokenization (blocks real files)
2. Add semantic validation (enables real diagnostics)
3. Expand parser tests (ensures robustness)
4. Implement configuration support (enables customization)
5. Extract stream properties (enhances hover)

**Estimated timeline for reaching v2.0.0 stable:** 2-3 weeks with focused development on the above items.
