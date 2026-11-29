# PRO/II LSP - Visual Reference & Diagrams

## Complete System Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                          USER (Developer)                            │
│  Opens .inp file, types code, uses IDE features                     │
└─────────────────────────┬───────────────────────────────────────────┘
                          │
                          │ Keyboard input, mouse hover, etc.
                          │
┌─────────────────────────▼───────────────────────────────────────────┐
│  VS CODE IDE                                                         │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │ ProII Extension (Client) - extension.ts                      │   │
│  │ ┌────────────────────────────────────────────────────────┐   │   │
│  │ │ • Listens for keyboard/mouse                           │   │   │
│  │ │ • Sends messages to server via LSP                     │   │   │
│  │ │ • Receives and displays results                        │   │   │
│  │ └────────────────────────────────────────────────────────┘   │   │
│  └──────────────────────────┬──────────────────────────────────┘   │
└─────────────────────────────┼────────────────────────────────────────┘
                              │
                    LSP JSON-RPC Protocol
                    (JSON messages over stdio)
                              │
┌─────────────────────────────▼────────────────────────────────────────┐
│  Language Server Process                                             │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │ Server (server.ts)                                           │   │
│  │ ┌────────────────────────────────────────────────────────┐   │   │
│  │ │ • Receives LSP requests                               │   │   │
│  │ │ • Dispatches to appropriate handler                   │   │   │
│  │ │ • Returns results to client                           │   │   │
│  │ └────────────────────────────────────────────────────────┘   │   │
│  │                          │                                    │   │
│  │    ┌─────────────────────┼─────────────────────────┐          │   │
│  │    │                     │                         │          │   │
│  │    ▼                     ▼                         ▼          │   │
│  │ ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │   │
│  │ │ Hover        │  │ Completion   │  │ Diagnostics  │        │   │
│  │ │ Provider     │  │ Provider     │  │ Provider     │        │   │
│  │ └──────┬───────┘  └──────┬───────┘  └──────┬───────┘        │   │
│  │        └────────────┬─────────────────────┘               │   │
│  │                     │                                     │   │
│  │                     ▼                                     │   │
│  │ ┌──────────────────────────────────────────────────────┐   │   │
│  │ │ Symbol Table (symbolTable.ts)                        │   │   │
│  │ │ ┌────────────────────────────────────────────────┐   │   │   │
│  │ │ │ • Streams: { INLET, OUTLET, ... }            │   │   │   │
│  │ │ │ • Units: { FLASH1, HX1, ... }                │   │   │   │
│  │ │ │ • Components: { C1, C2, ... }                │   │   │   │
│  │ │ │ • References & usage tracking                │   │   │   │
│  │ │ └────────────────────────────────────────────────┘   │   │   │
│  │ └──────┬───────────────────────────────────────────────┘   │   │
│  │        │                                                    │   │
│  │        ▼                                                    │   │
│  │ ┌──────────────────────────────────────────────────────┐   │   │
│  │ │ Parser (parser.ts)                                   │   │   │
│  │ │ ┌────────────────────────────────────────────────┐   │   │   │
│  │ │ │ Tokens → AST                                  │   │   │   │
│  │ │ │ Input:  [FLASH, UID, FLASH1, ...]           │   │   │   │
│  │ │ │ Output: UnitOperationNode { ... }            │   │   │   │
│  │ │ └────────────────────────────────────────────────┘   │   │   │
│  │ └──────┬───────────────────────────────────────────────┘   │   │
│  │        │                                                    │   │
│  │        ▼                                                    │   │
│  │ ┌──────────────────────────────────────────────────────┐   │   │
│  │ │ Lexer (lexer.ts)                                     │   │   │
│  │ │ ┌────────────────────────────────────────────────┐   │   │   │
│  │ │ │ Text → Tokens                                 │   │   │   │
│  │ │ │ Input:  "FLASH UID FLASH1"                   │   │   │   │
│  │ │ │ Output: [Token(FLASH), Token(UID), ...]      │   │   │   │
│  │ │ └────────────────────────────────────────────────┘   │   │   │
│  │ └──────┬───────────────────────────────────────────────┘   │   │
│  │        │                                                    │   │
│  │        ▼                                                    │   │
│  │ ┌──────────────────────────────────────────────────────┐   │   │
│  │ │ PRO/II Input File (.inp)                             │   │   │
│  │ │ COMPONENT DATA                                       │   │   │
│  │ │   LIBID C1/2 C2/3                                    │   │   │
│  │ │ STREAM DATA                                          │   │   │
│  │ │   PROP INLET ...                                     │   │   │
│  │ │ UNIT OPERATIONS                                      │   │   │
│  │ │   FLASH UID FLASH1 ...                               │   │   │
│  │ └──────────────────────────────────────────────────────┘   │   │
│  └──────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

---

## Data Flow Examples

### Example 1: Hover Over Stream Name

```
User Action: Hover mouse over "INLET"
             ▼
Check position in text
             ▼
Find token at position
             ▼
Token = Identifier("INLET")
             ▼
Look up "INLET" in symbol table
             ▼
Found: Stream definition at line 5
       Usage at lines: 3, 12, 23
             ▼
Format hover info:
"Stream: INLET
 Defined: line 5
 Used: 3 times
 Temperature: 100°C (from STREAM DATA)"
             ▼
Send Hover message to client
             ▼
VS Code displays tooltip
```

---

### Example 2: Type Completion Trigger

```
User Types: "FLASH UID FLASH1"
            Press space
             ▼
Server receives completion request
             ▼
Current context:
- Section: UNIT_OPERATIONS
- Unit: FLASH
- After parameters start
             ▼
Get completions for FLASH parameters:
- FEED (stream reference)
- PROD (stream reference)  
- TEMP (number parameter)
- PRES (number parameter)
- (other parameters...)
             ▼
Get available streams from symbol table:
- INLET
- OUTLET
- VAPOR
- (others...)
             ▼
Send completion list:
- Label: "FEED"
  Detail: "Feed stream"
- Label: "PROD"
  Detail: "Product stream"
- Label: "TEMP"
  Detail: "Temperature"
- ...and more
             ▼
VS Code shows autocomplete dropdown
User selects one
```

---

### Example 3: Parsing a Complete Unit

```
Raw Text Input:
┌─────────────────────────────────┐
│ FLASH UID FLASH1                │
│   FEED INLET                    │
│   PROD V=VAPOR L=LIQUID         │
│   TEMP 100                      │
│   PRES 300                      │
└─────────────────────────────────┘

                    LEXER
                      │
                      ▼
Token Stream:
┌─────────────────────────────────┐
│ [FLASH, UID, IDENTIFIER("FLASH1")
│  IDENTIFIER("FEED"), IDENTIFIER("INLET"),
│  IDENTIFIER("PROD"), IDENTIFIER("VAPOR"),
│  IDENTIFIER("LIQUID"),
│  IDENTIFIER("TEMP"), NUMBER(100),
│  IDENTIFIER("PRES"), NUMBER(300)]
└─────────────────────────────────┘

                    PARSER
                      │
                      ▼
Abstract Syntax Tree:
┌─────────────────────────────────────────────────────────┐
│ UnitOperationNode {                                     │
│   type: "UnitOperation",                                │
│   statementType: "FLASH",                               │
│   startLine: 1,                                         │
│   endLine: 5,                                           │
│   uid: IdentifierNode { name: "FLASH1" },              │
│   feedStreams: [                                        │
│     StreamReferenceNode { streamName: "INLET" }         │
│   ],                                                    │
│   productStreams: [                                     │
│     StreamReferenceNode { streamName: "VAPOR", type: "V" },
│     StreamReferenceNode { streamName: "LIQUID", type: "L" }
│   ],                                                    │
│   parameters: [                                         │
│     ParameterNode { name: "TEMP", value: 100 },         │
│     ParameterNode { name: "PRES", value: 300 }          │
│   ]                                                     │
│ }                                                       │
└─────────────────────────────────────────────────────────┘

               SYMBOL TABLE ANALYSIS
                      │
                      ▼
┌──────────────────────────────────────────┐
│ Streams:                                 │
│   INLET:                                 │
│     type: "FEED"                         │
│     usedIn: ["FLASH1"]                   │
│     line: 2                              │
│   VAPOR:                                 │
│     type: "PRODUCT"                      │
│     usedIn: ["FLASH1"]                   │
│     qualifier: "V"                       │
│   LIQUID:                                │
│     type: "PRODUCT"                      │
│     usedIn: ["FLASH1"]                   │
│     qualifier: "L"                       │
│                                          │
│ Units:                                   │
│   FLASH1:                                │
│     type: "FLASH"                        │
│     feeds: ["INLET"]                     │
│     products: ["VAPOR", "LIQUID"]        │
│     params: { TEMP: 100, PRES: 300 }     │
│     line: 1                              │
└──────────────────────────────────────────┘

          IDE FEATURES NOW AVAILABLE
     ┌─────────┬──────────┬───────────┐
     │          │          │           │
     ▼          ▼          ▼           ▼
   Hover    Completion  Go-to-Def  Validation
   "INLET"  suggests    jumps to   checks if
   shows    existing    "INLET"    "INLET"
   tooltip  streams     line 2     exists
```

---

## Token Types Quick Reference

```
KEYWORDS (recognize as TokenType.<NAME>)
├─ SECTION HEADERS
│  ├─ COMPONENT, DATA, STREAM, THERMODYNAMIC
│  ├─ COMPONENT_DATA, STREAM_DATA, THERMODYNAMIC_DATA
│  ├─ UNIT_OPERATIONS, PRINT, INPUT, RESULT
│  
├─ UNIT OPERATIONS
│  ├─ FLASH, COLUMN, HCURVE, HX
│  ├─ COMPRESSOR, PUMP, MIXER, SPLITTER
│  ├─ VALVE, REACTOR, CALCULATOR, STCALC
│  
├─ PARAMETERS
│  ├─ UID, NAME, FEED, PROD, PRODUCT
│  ├─ TEMP, TEMPERATURE, PRES, PRESSURE
│  ├─ RATE, COMP, LIBID, BANK
│  ├─ METHOD, SET, SPEC, VARY, DEFINE
│  ├─ PROP, NSTAGE, COND, TYPE
│  
└─ THERMODYNAMIC METHODS
   ├─ SRK, PR, NRTL

OPERATORS
├─ EQUALS (=), COMMA (,), SLASH (/)
├─ PLUS (+), MINUS (-), TIMES (*)
├─ LPAREN, RPAREN
├─ CONTINUATION (&), COMMENT ($, %)

VALUES
├─ NUMBER (100, 3.14, 1.5E-3)
├─ IDENTIFIER (stream names, UIDs)
├─ STRING ("quoted text")

SPECIAL
├─ NEWLINE, EOF, UNKNOWN
```

---

## AST Node Structure

```
ProgramNode
└─ sections: SectionNode[]
   ├─ SectionNode (COMPONENT_DATA)
   │  └─ statements: StatementNode[]
   │     └─ ComponentDataNode
   │        └─ components: ComponentNode[]
   │           ├─ identifier: "C1"
   │           └─ libid: 2
   │
   ├─ SectionNode (STREAM_DATA)
   │  └─ statements: StatementNode[]
   │     └─ StreamDataNode
   │        ├─ streamName: "INLET"
   │        ├─ dataType: "PROP"
   │        └─ parameters: ParameterNode[]
   │           ├─ name: "TEMP"
   │           └─ value: Number(100)
   │
   └─ SectionNode (UNIT_OPERATIONS)
      └─ statements: StatementNode[]
         └─ UnitOperationNode
            ├─ statementType: "FLASH"
            ├─ uid: "FLASH1"
            ├─ feedStreams: StreamReferenceNode[]
            ├─ productStreams: StreamReferenceNode[]
            └─ parameters: ParameterNode[]
```

---

## Symbol Table Structure

```
SymbolTable
├─ streams: Map<string, StreamDef>
│  ├─ "INLET": {
│  │    type: "FEED",
│  │    line: 5,
│  │    column: 3,
│  │    usages: [{unit:"FLASH1", role:"FEED", line:2}]
│  │  }
│  ├─ "OUTLET": { ... }
│  └─ "VAPOR": { ... }
│
├─ units: Map<string, UnitDef>
│  ├─ "FLASH1": {
│  │    type: "FLASH",
│  │    line: 2,
│  │    feeds: ["INLET"],
│  │    products: ["VAPOR", "LIQUID"],
│  │    parameters: {TEMP: 100, PRES: 300}
│  │  }
│  └─ "HX1": { ... }
│
├─ components: Map<string, ComponentDef>
│  ├─ "C1": {
│  │    libid: 2,
│  │    usages: [{line:12, composition:0.5}]
│  │  }
│  └─ "C2": { ... }
│
└─ stats: Statistics
   ├─ streamCount: 5
   ├─ unitCount: 2
   ├─ componentCount: 3
   └─ ...
```

---

## Feature Implementation Patterns

### Pattern 1: Hover Provider

```
onHover(position) {
  // 1. Find token at position
  token = findTokenAtPosition(AST, position)
  
  // 2. Handle different token types
  if (token.type == KEYWORD) {
    docs = getKeywordDocs(token.value)
    return formatHover(docs)
  }
  
  if (token.type == IDENTIFIER) {
    symbol = symbolTable.lookup(token.value)
    if (symbol) {
      info = formatSymbolInfo(symbol)
      return info
    }
  }
  
  return null
}
```

### Pattern 2: Completion Provider

```
onCompletion(position, context) {
  // 1. Determine context
  unit = getCurrentUnit(position)
  section = getCurrentSection(position)
  after = getTokenBefore(position)
  
  // 2. Generate suggestions based on context
  if (after == "UID") {
    return [
      { label: "FLASH1", kind: "Reference" },
      { label: "COLUMN1", kind: "Reference" }
    ]
  }
  
  if (unit == "FLASH" && after == "FEED") {
    streams = symbolTable.getStreams()
    return streams.map(s => ({
      label: s.name,
      kind: "Variable",
      detail: "Stream"
    }))
  }
  
  // 3. Fall back to defaults
  return getDefaultCompletions(unit, section)
}
```

### Pattern 3: Definition Provider (planned)

```
onDefinition(position) {
  // 1. Find symbol at position
  symbol = getSymbolAtPosition(position)
  
  // 2. Look up definition in symbol table
  definition = symbolTable.getDefinition(symbol.name)
  
  // 3. Return location
  if (definition) {
    return {
      uri: document.uri,
      range: {
        start: { line: definition.line-1, char: definition.column },
        end: { line: definition.line-1, char: definition.column + definition.length }
      }
    }
  }
  
  return null
}
```

---

## Error Recovery

```
Parsing Error Scenario:
"FLASH UID FLASH1 UNKNOWN_PARAM 100"
                  ↑ Parser doesn't recognize

Recovery Strategy:
1. Log error: "Unknown parameter: UNKNOWN_PARAM"
2. Skip token: UNKNOWN_PARAM
3. Continue parsing: 100
4. Complete unit with partial info:
   UnitOperationNode {
     uid: "FLASH1",
     parameters: [100],  // Partial
     errors: ["Unknown parameter: UNKNOWN_PARAM"]
   }
5. Report error to user
```

---

## File Relationships

```
server.ts (main entry)
├── imports lexer.ts
│   └── imports types.ts (Token, TokenType)
│
├── imports parser.ts
│   ├── imports types.ts
│   └── imports ast.ts (node definitions)
│
├── imports symbolTable.ts
│   ├── imports ast.ts
│   └── imports types.ts
│
├── imports completionProvider.ts
│   ├── imports ast.ts
│   └── imports symbolTable.ts
│
├── imports symbolHoverProvider.ts
│   ├── imports symbolTable.ts
│   └── imports keywordDocs.ts
│
└── imports keywordDocs.ts
    └── documentation database
```

---

## Testing Pyramid

```
                    End-to-End Tests
                  (Real .inp files)
                   /              \
                  /                \
                 /                  \
        Integration Tests    Integration Tests
     (Lexer→Parser chain)   (Parser→Symbol)
           /        \              /     \
          /          \            /       \
    Unit Tests    Unit Tests  Unit Tests  Unit Tests
   (Lexer only)  (Parser)    (Symbol)   (Providers)

Total: 50+ tests across 7 test files
```

---

## Debugging Checklist

```
Issue: Parser infinite loop
Steps:
  ☐ Check position.advance() called in all branches
  ☐ Check loop guard value (should be > 0)
  ☐ Add console.log to trace position changes
  ☐ Run test with simple input first
  ☐ Check for missing return statements

Issue: Completion not showing
Steps:
  ☐ Check triggerCharacters in server.ts
  ☐ Check completionProvider returns CompletionItem[]
  ☐ Check Debug Console for errors
  ☐ Verify position detection works
  ☐ Test with simple file first

Issue: Extension won't activate
Steps:
  ☐ Check activationEvents in package.json
  ☐ Check file extension matches (.inp, .out, etc.)
  ☐ Check language ID matches ("proii")
  ☐ Reload VS Code (Cmd+Shift+P → Reload Window)
  ☐ Check Debug Console for errors
```

---

## Performance Profile (Estimated)

```
File: 1000 lines
Structure: 10 units, 20 streams, 50 parameters

Lexer:      5ms  (scanning 1000 lines)
Parser:     10ms (building AST)
Symbol:     3ms  (collecting symbols)
─────────────────
Total:      18ms

Total Response Time to User:
  Parse + Analysis: 18ms
  Hover Lookup:     5ms
  Format Results:   2ms
  Network/Draw:    30ms (VS Code overhead)
─────────────────
User sees tooltip: ~55ms ✅ (< 100ms acceptable)
```

---

## Build & Release Pipeline

```
Local Development
├─ npm install      (install deps)
├─ npm run build    (compile TS)
├─ npm test         (run tests)
└─ F5 debug         (launch extension)
     │
     ▼
Test Extension
├─ Open .inp file
├─ Try hover
├─ Try completion
└─ Check Console
     │
     ▼
Code Review
├─ Check tests pass
├─ Verify documentation
└─ Review PR
     │
     ▼
Package Extension
├─ npm run vsce:package
└─ Creates: .vsix file
     │
     ▼
Release
├─ Push to GitHub
├─ Create GitHub Release
└─ Upload .vsix to VS Code Marketplace
```

---

## Summary

These diagrams show:
- ✅ Complete system architecture
- ✅ Data flow through components
- ✅ Real example: parsing a FLASH unit
- ✅ Token types and AST structure
- ✅ Symbol table organization
- ✅ Feature implementation patterns
- ✅ File dependencies
- ✅ Testing strategy
- ✅ Debugging tips
- ✅ Performance profile
- ✅ Build pipeline

Use these as references when learning or developing!

