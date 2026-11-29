# PRO/II Language Support - Codebase Overview

## Project Goal
Develop an improved PRO/II language support tool using Language Server Protocol (LSP), building on the lessons learned from the existing syntax-highlighting-only implementation.

---

## Directory Structure

### 1. **`proii_syntax/`** - Legacy Syntax Highlighting (v1.0)
**Location**: `d:\pyScripts\proii_syntax`  
**Status**: Reference implementation  
**Key Files**:
- `main.py` - Basic entry point
- `pyproject.toml` - Python project configuration

**What It Does**:
- Syntax highlighting without language server
- Basic code pattern recognition
- VS Code integration via TextMate grammar rules

**Limitations**:
- No intelligent features (no go-to-definition, no hover tooltips, no auto-completion)
- Limited to regex-based pattern matching
- Cannot understand semantic relationships between code elements
- Single-file analysis only

---

### 2. **`proii-language-server/`** - LSP Implementation (v2.0)
**Location**: `d:\pyScripts\proii-language-server`  
**Status**: Alpha development (in progress)  
**Version**: 2.0.0-alpha.1

#### Architecture

```
proii-language-server/
├── client/                          # VS Code Extension (thin client)
│   ├── src/
│   │   └── extension.ts             # Extension activation & commands
│   ├── package.json
│   └── tsconfig.json
│
├── server/                          # Language Server (core logic)
│   ├── src/
│   │   ├── server.ts                # LSP server entry point
│   │   ├── lexer.ts                 # Tokenizer (text → tokens)
│   │   ├── parser.ts                # Parser (tokens → AST)
│   │   ├── ast.ts                   # AST node type definitions
│   │   ├── types.ts                 # Token types & interfaces
│   │   ├── symbolTable.ts           # Symbol tracking & analysis
│   │   ├── keywordDocs.ts           # Keyword documentation database
│   │   ├── completionProvider.ts    # Auto-completion provider
│   │   ├── symbolHoverProvider.ts   # Hover tooltip provider
│   │   └── test/                    # Unit & integration tests
│   ├── package.json
│   └── tsconfig.json
│
├── shared/                          # Shared Types (currently empty)
│   └── (future: shared types)
│
├── package.json                     # Root workspace config
├── language-configuration.json      # VS Code language rules
├── syntaxes/
│   └── proii.tmLanguage.json        # TextMate grammar for highlighting
│
├── Documentation/
│   ├── PHASE1_PARSER.md             # Parser development roadmap
│   ├── PHASE1_PROGRESS.md
│   ├── PHASE1_WEEK1_COMPLETE.md
│   ├── README.md                    # Full project documentation
│   └── TESTING_HOVER.md
│
└── Build Artifacts/
    ├── proii-language-server-2.0.0-alpha.1.vsix
    └── (various testing .vsix files)
```

---

## Core Components Deep Dive

### **1. Lexer** (`lexer.ts`)
**Purpose**: Convert raw PRO/II text into a stream of tokens

**Key Features**:
- Tokenizes PRO/II input files (.inp, .out, .sdf, .p2i)
- Recognizes:
  - Keywords (COMPONENT, DATA, STREAM, UNIT OPERATIONS, FLASH, COLUMN, etc.)
  - Identifiers (stream names, UIDs, variables)
  - Numbers (including scientific notation: 1.5E-3)
  - Operators (=, ,, /, +, -, *, parentheses)
  - Comments ($ and %)
  - Line continuations (&)
  - Strings and special characters

**Output**: Token stream with position information (line, column, length)

**Token Types** (from `types.ts`):
```typescript
enum TokenType {
  // Sections
  COMPONENT, DATA, STREAM, THERMODYNAMIC, UNIT_OPERATIONS, PRINT, INPUT, RESULT,
  
  // Unit Operations
  FLASH, COLUMN, HCURVE, HX, COMPRESSOR, PUMP, MIXER, SPLITTER, VALVE, REACTOR,
  
  // Parameters
  UID, NAME, FEED, PROD, TEMP, PRES, RATE, COMP, METHOD, SPEC, VARY, SET,
  
  // Thermodynamic Methods
  SRK, PR, NRTL,
  
  // Operators & Special
  EQUALS, COMMA, SLASH, LPAREN, RPAREN, COMMENT, CONTINUATION, NEWLINE, EOF
}
```

---

### **2. Parser** (`parser.ts`)
**Purpose**: Build Abstract Syntax Tree from token stream

**Key Features**:
- Recursive descent parser
- Handles all major PRO/II sections:
  - COMPONENT DATA (with LIBID, NAME, BANK)
  - STREAM DATA (with PROP and COMP)
  - THERMODYNAMIC DATA (METHOD, SET)
  - UNIT OPERATIONS (FLASH, COLUMN, HX, etc.)
  - PRINT statements
- Extracts:
  - Unit operations with all parameters
  - Feed and product streams
  - Component specifications
  - Stream properties
- Handles multi-line statements with continuation characters

**Safety Features**:
- Loop guard to prevent infinite loops
- Position tracking with advance guards
- Comprehensive error messages

**Output**: `ProgramNode` (root AST with nested sections, statements, parameters)

---

### **3. Abstract Syntax Tree** (`ast.ts`)
**Purpose**: Type definitions for parsed code structure

**Key Node Types**:

```typescript
// Root
ProgramNode {
  sections: SectionNode[]
}

// Sections
SectionNode {
  sectionType: 'COMPONENT_DATA' | 'STREAM_DATA' | 'THERMODYNAMIC_DATA' | 'UNIT_OPERATIONS' | 'PRINT' | 'OTHER'
  statements: StatementNode[]
}

// Unit Operations (most important)
UnitOperationNode {
  statementType: 'FLASH' | 'COLUMN' | 'HX' | ... (unit type)
  uid?: IdentifierNode
  parameters: ParameterNode[]
  feedStreams: StreamReferenceNode[]
  productStreams: StreamReferenceNode[]
}

// Parameters
ParameterNode {
  name: IdentifierNode     // e.g., "TEMP", "PRES"
  value: ValueNode         // Number, Identifier, String, or List
}

// Values
NumberNode { value: number; raw: string }
IdentifierNode { name: string }
StringNode { value: string }
ListNode { items: ValueNode[] }
```

**Benefits**:
- Semantic understanding (not just pattern matching)
- Enables intelligent features (go-to-definition, find references, etc.)
- Enables validation and quick fixes

---

### **4. Symbol Table** (`symbolTable.ts`)
**Purpose**: Track and analyze symbols (streams, units, components)

**Key Data**:
- Stream definitions and usage
- Unit operation definitions
- Component library references
- Parameter assignments

**Statistics Tracked**:
- Number of streams
- Number of components
- Number of units
- Streams per unit
- etc.

**Used By**:
- Hover provider (show stream/unit info)
- Completion provider (suggest existing names)
- Diagnostics (validate references exist)

---

### **5. Completion Provider** (`completionProvider.ts`)
**Purpose**: Intelligent auto-completion suggestions

**Features**:
- **Keyword completions**: Section headers, unit operation types
- **Unit operation snippets**: Pre-filled templates (FLASH, COLUMN, etc.)
- **Section completions**: Suggest next logical sections
- **Parameter completions**: Available parameters for current unit
- **Thermodynamic method completions**: SRK, PR, NRTL, etc.
- **Context-aware completions**: Different suggestions based on current section

**Trigger Characters**: `=`, `,`, space

---

### **6. Hover Provider** (`symbolHoverProvider.ts`)
**Purpose**: Display information when hovering over code

**Information Provided**:
- Stream definitions (composition, temperature, pressure)
- Unit operation details
- Parameter documentation
- Component information
- References to other code elements

---

### **7. Server** (`server.ts`)
**Purpose**: Main LSP server implementation

**Lifecycle**:
1. Client (VS Code extension) sends initialization request
2. Server responds with capabilities
3. Client opens/edits documents
4. Server parses and analyzes each document
5. Server sends back:
   - Diagnostics (errors/warnings)
   - Hover information
   - Completions
   - etc.

**Current LSP Features**:
- ✅ Hover provider
- ✅ Completion provider (with resolve)
- ❌ Definition provider (planned)
- ❌ References provider (planned)
- ❌ Document symbols (planned)
- ❌ Code actions/quick fixes (planned)

---

### **8. Keyword Documentation** (`keywordDocs.ts`)
**Purpose**: Database of documentation for PRO/II keywords

**Contains**:
- Descriptions of all keywords
- Parameter documentation
- Usage examples
- Common patterns

**Used By**:
- Hover provider (show docs)
- Completion provider (show descriptions)

---

## Development Phases

### Phase 1: Parser Foundation ✅ (In Progress)
- Build lexer → parser → AST pipeline
- Unit tests for tokenization and parsing
- **Timeline**: November 15 - December 15, 2025

### Phase 2: Core LSP (Next)
- Server infrastructure
- Symbol table management
- Basic diagnostics
- **Timeline**: December 15 - January 15, 2026

### Phase 3: Hover & Completion (Planned)
- Enhanced hover provider
- Context-aware completion
- **Timeline**: January 15 - February 15, 2026

### Phase 4: Navigation (Planned)
- Go-to-definition
- Find references
- Document symbols

### Phase 5: Validation (Planned)
- Semantic validation
- Type checking
- Quick fixes

### Phase 6: Polish & Release (Planned)
- Performance optimization
- Full test coverage
- v2.0.0 release

---

## Tech Stack

### Server (Node.js / TypeScript)
- **vscode-languageserver**: LSP implementation
- **vscode-languageserver-textdocument**: Document management
- **TypeScript**: Type-safe development

### Client (VS Code Extension)
- **vscode**: Extension API
- **vscode-languageclient**: LSP client communication

### Testing
- **Jest**: Unit test framework
- **Integration tests**: Real file parsing

### Build
- **TypeScript Compiler**: tsc
- **npm**: Dependency management
- **VS Code Extension**: vsix packaging

---

## Testing

### Test Files (in `server/src/test/`)
1. `lexer.test.ts` - Lexer unit tests
2. `lexer.integration.test.ts` - End-to-end lexing
3. `parser.smoke.test.ts` - Basic parser tests
4. `symbolTable.test.ts` - Symbol analysis
5. `keywordDocs.test.ts` - Documentation database
6. `completionProvider.test.ts` - Auto-completion
7. `symbolHoverProvider.test.ts` - Hover information

### Test Coverage Goals
- 95%+ test coverage
- All major code paths covered
- Real PRO/II file parsing tests

---

## File Format Support

**Supported Extensions**:
- `.inp` - Input files
- `.out` - Output files
- `.sdf` - Stream definition files
- `.p2i` - PRO/II input files

**Language ID**: `proii`

---

## Configuration

### VS Code Settings (`language-configuration.json`)
```json
{
  "lineComment": "$",                    // Comment syntax
  "brackets": [["(", ")"]],              // Bracket matching
  "autoClosingPairs": [...],             // Auto-close characters
  "wordPattern": "[A-Za-z0-9_-]+"        // Word recognition
}
```

### Extension Manifest
- Activates on `.inp`, `.out`, `.sdf`, `.p2i` files
- Registers grammar for syntax highlighting
- Declares LSP server capabilities

---

## Key Improvements Over v1.0

| Feature | v1.0 (Syntax Only) | v2.0 (LSP) |
|---------|-------------------|-----------|
| Syntax Highlighting | ✅ Regex-based | ✅ Grammar-based |
| Auto-completion | ❌ | ✅ Context-aware |
| Hover tooltips | ❌ | ✅ Semantic info |
| Go-to-definition | ❌ | 🔄 Planned |
| Find references | ❌ | 🔄 Planned |
| Validation | ❌ | 🔄 Planned |
| Quick fixes | ❌ | 🔄 Planned |
| Multi-file analysis | ❌ | ✅ |
| Semantic understanding | ❌ | ✅ (AST-based) |
| Refactoring | ❌ | 🔄 Planned |

---

## Common Patterns in PRO/II

### Basic Structure
```
COMPONENT DATA
  LIBID C1/2 C2/3 C3/4

STREAM DATA
  PROP INLET TEMP 100 PRES 300
  COMP INLET C1 0.5 C2 0.3 C3 0.2

UNIT OPERATIONS
  FLASH UID FLASH1
    FEED INLET
    PROD V=VAPOR L=LIQUID
    TEMP 80
    PRES 200
```

### Multi-line Continuation
```
COLUMN UID DIST1 &
  FEED INLET &
  PROD OVERHEAD BOTTOMS &
  NSTAGE 30
```

### References
- Streams: Used as FEED, PROD (with optional type: V, L, VAPOR, LIQUID)
- Units: Referenced by UID
- Components: Referenced by short ID (C1, C2) or name (METHANE, ETHANE)

---

## Development Setup

### Install Dependencies
```bash
cd proii-language-server
npm install
```

### Build
```bash
npm run build
```

### Run Tests
```bash
npm test
```

### Build Extension
```bash
npm run vsce:package
```

### Debug in VS Code
1. Open the project in VS Code
2. Press F5 to launch debug window
3. Edit `.inp` files to test
4. Check Debug Console and server output

---

## Next Steps for Development

1. **Complete Phase 1**: Finalize parser with comprehensive test coverage
2. **Implement Phase 2**: Server infrastructure and symbol table
3. **Add validation**: Semantic checks for stream/unit references
4. **Enhance completion**: Context-aware suggestions based on AST
5. **Add navigation**: Go-to-definition and find references
6. **Performance**: Optimize for large files (1000+ line inputs)
7. **Documentation**: Update keyword database with real PRO/II syntax

---

## Resources

- **LSP Specification**: https://microsoft.github.io/language-server-protocol/
- **PRO/II Documentation**: Check `keywordDocs.ts` for current database
- **VS Code Extension API**: https://code.visualstudio.com/api
- **TextMate Grammar**: https://macromates.com/manual/en/language_grammars

---

## Key Files to Watch

### Must Understand
- `server/src/parser.ts` (778 lines) - Core parsing logic
- `server/src/lexer.ts` (328 lines) - Tokenization
- `server/src/types.ts` (157 lines) - Type definitions
- `server/src/server.ts` (312 lines) - LSP server

### Important
- `server/src/ast.ts` (270 lines) - AST node types
- `server/src/symbolTable.ts` - Symbol analysis
- `server/src/completionProvider.ts` - Auto-completion
- `server/src/symbolHoverProvider.ts` - Hover info

### Reference
- `proii_syntax/` - Legacy implementation (for comparison)
- `PHASE1_PARSER.md` - Development roadmap
- `PHASE1_PROGRESS.md` - Current status

