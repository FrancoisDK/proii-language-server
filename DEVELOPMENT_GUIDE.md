# PRO/II LSP Development - Quick Start & Checklist

## 📋 Current Status (December 6, 2025)

### Completed ✅
- [x] Project structure initialized (client, server, shared)
- [x] Lexer implementation (tokenization)
- [x] Parser implementation (AST generation)
- [x] AST type definitions
- [x] Symbol table framework
- [x] Hover provider (basic)
- [x] Completion provider (basic)
- [x] Basic test suite
- [x] TextMate grammar for syntax highlighting
- [x] VSCode extension packaging (multiple .vsix builds)

### In Progress 🔄
- [ ] Phase 1: Parser Foundation (comprehensive testing)
- [ ] Lexer: Add edge case tests
- [ ] Parser: Handle all PRO/II statement types
- [ ] Symbol Table: Build & validation
- [ ] Documentation: Complete keyword database

### Planned 📅
- [ ] Phase 2: Core LSP Features
- [ ] Phase 3: Enhanced Hover & Completion
- [ ] Phase 4: Navigation (Go-to-def, Find refs)
- [ ] Phase 5: Validation & Quick Fixes
- [ ] Phase 6: Polish & v2.0.0 Release

---

## 🚀 Quick Start

### 1. Setup Development Environment

```powershell
# Navigate to project
cd d:\pyScripts\proii-language-server

# Install dependencies
npm install

# Verify everything is installed
npm list
```

### 2. Build the Project

```powershell
# Compile TypeScript
npm run build

# Or watch for changes (auto-compile)
npm run watch
```

### 3. Run Tests

```powershell
# Run all tests
npm test

# Run specific test file
npm test -- lexer.test.ts

# Run with coverage
npm test -- --coverage
```

### 4. Debug the Server

**Option A: Debug in VS Code**
```powershell
# Open project in VS Code
code .

# Press F5 to start debugging
# This launches "Debug Server & Client" configuration
# Opens a test window with the extension installed
```

**Option B: Debug Tests**
```powershell
# Install VS Code debugger
npm install --save-dev @types/jest

# Run tests in debug mode
node --inspect-brk node_modules/.bin/jest --runInBand
```

### 5. Package Extension

```powershell
# Install vsce (VS Code Extension CLI)
npm install -g @vscode/vsce

# Package into .vsix file
npm run vsce:package

# Output: proii-language-server-2.0.0-alpha.1.vsix
```

### 6. Install Extension Locally

```powershell
# Option 1: From VS Code UI
# 1. Open VS Code
# 2. Go to Extensions (Ctrl+Shift+X)
# 3. Click "..." menu → Install from VSIX
# 4. Select the .vsix file

# Option 2: From Command Line
code --install-extension proii-language-server-2.0.0-alpha.1.vsix
```

---

## 📁 File Navigation Guide

### Core Server Files
| File | Purpose | Priority |
|------|---------|----------|
| `server/src/server.ts` | LSP server entry point | **HIGH** |
| `server/src/lexer.ts` | Tokenization | **HIGH** |
| `server/src/parser.ts` | AST generation | **HIGH** |
| `server/src/types.ts` | Token type definitions | **HIGH** |
| `server/src/ast.ts` | AST node definitions | **HIGH** |
| `server/src/symbolTable.ts` | Symbol analysis | **MEDIUM** |
| `server/src/completionProvider.ts` | Auto-completion | **MEDIUM** |
| `server/src/symbolHoverProvider.ts` | Hover info | **MEDIUM** |
| `server/src/keywordDocs.ts` | Documentation DB | **MEDIUM** |

### Test Files
| File | Tests | Status |
|------|-------|--------|
| `server/src/test/lexer.test.ts` | Tokenization | ✅ Basic |
| `server/src/test/lexer.integration.test.ts` | Full lexing | ✅ Basic |
| `server/src/test/parser.smoke.test.ts` | AST generation | ✅ Basic |
| `server/src/test/symbolTable.test.ts` | Symbol analysis | ✅ Basic |
| `server/src/test/completionProvider.test.ts` | Completions | ✅ Basic |
| `server/src/test/symbolHoverProvider.test.ts` | Hover info | ✅ Basic |

### Configuration Files
| File | Purpose |
|------|---------|
| `package.json` | Dependencies, scripts, metadata |
| `server/src/tsconfig.json` | TypeScript settings |
| `client/src/tsconfig.json` | TypeScript settings |
| `server/jest.config.js` | Test configuration |
| `language-configuration.json` | VS Code language config |
| `syntaxes/proii.tmLanguage.json` | Grammar for highlighting |

---

## 🛠️ Development Workflow

### Adding a New Feature

#### Example: Support DISTILLATION unit operation

**Step 1: Add Token Type**
```typescript
// In server/src/types.ts
export enum TokenType {
    // ... existing types
    DISTILLATION = 'DISTILLATION',  // Add this
}

// And in KEYWORDS list
const KEYWORDS = ['DISTILLATION', ...];
```

**Step 2: Update Lexer (if needed)**
- Usually automatic - lexer recognizes any keyword
- Only custom logic needed for special syntax

**Step 3: Update Parser (if needed)**
```typescript
// In server/src/parser.ts - parseUnitOperation()
private parseUnitOperation(): UnitOperationNode {
    const unitType = this.current().value.toUpperCase();
    
    // Automatically handles all unit types
    // Just needs to extract parameters
    // Already works for DISTILLATION!
}
```

**Step 4: Update Symbol Table (if needed)**
```typescript
// In server/src/symbolTable.ts
if (unit.statementType === 'DISTILLATION') {
    // Add any special processing for DISTILLATION
}
```

**Step 5: Update Completion Provider (if needed)**
```typescript
// In server/src/completionProvider.ts
if (context.currentUnit === 'DISTILLATION') {
    return [
        { label: 'FEED', kind: CompletionItemKind.Keyword },
        { label: 'NSTAGE', kind: CompletionItemKind.Property },
        // Add DISTILLATION-specific parameters
    ];
}
```

**Step 6: Add Documentation**
```typescript
// In server/src/keywordDocs.ts
export const keywordDocs = {
    'DISTILLATION': {
        type: 'unit-operation',
        description: 'Distillation column simulation',
        parameters: ['NSTAGE', 'FEED', 'PROD', 'CONDENSER', 'REBOILER'],
        example: `DISTILLATION UID DIST1
  FEED INLET
  PROD OVERHEAD BOTTOMS
  NSTAGE 30`
    },
    // ... other keywords
};
```

**Step 7: Write Tests**
```typescript
// In server/src/test/parser.test.ts
describe('DISTILLATION Unit Operation', () => {
    test('parses DISTILLATION with basic parameters', () => {
        const input = `DISTILLATION UID DIST1
  FEED INLET
  PROD OVERHEAD BOTTOMS
  NSTAGE 30`;
        const tokens = lexer.tokenize();
        const ast = parser.parse(tokens);
        
        const unit = ast.sections[0].statements[0];
        expect(unit.statementType).toBe('DISTILLATION');
        expect(unit.uid.name).toBe('DIST1');
    });
});
```

**Step 8: Test Manually**
```powershell
# Create test file
echo 'UNIT OPERATIONS
  DISTILLATION UID DIST1
    FEED INLET
    PROD OVERHEAD BOTTOMS
    NSTAGE 30' > test-distillation.inp

# Start debugging (F5 in VS Code)
# Open test-distillation.inp
# Test hover, completion, etc.
```

---

## 📊 Testing Checklist

### For Each Component

#### Lexer Tests
- [ ] Recognizes all keywords (case-insensitive)
- [ ] Handles numbers (integers, decimals, scientific notation)
- [ ] Handles identifiers (stream names, UIDs)
- [ ] Handles operators (=, ,, /, &, +, -, *)
- [ ] Handles comments ($ and %)
- [ ] Handles strings (quoted)
- [ ] Handles continuation (&)
- [ ] Tracks line/column correctly
- [ ] EOF token at end
- [ ] Unknown characters handled

#### Parser Tests
- [ ] Parses COMPONENT DATA section
- [ ] Parses STREAM DATA section
- [ ] Parses THERMODYNAMIC DATA section
- [ ] Parses UNIT OPERATIONS section
- [ ] Parses all unit types (FLASH, COLUMN, HX, etc.)
- [ ] Extracts UID correctly
- [ ] Extracts feeds and products
- [ ] Extracts parameters with values
- [ ] Handles multi-line statements
- [ ] Handles parameter lists
- [ ] Generates correct AST structure
- [ ] Recovers from errors gracefully

#### Symbol Table Tests
- [ ] Collects all stream definitions
- [ ] Collects all unit definitions
- [ ] Collects all component definitions
- [ ] Records usage of each symbol
- [ ] Maps definitions to usages
- [ ] Handles undefined references
- [ ] Reports statistics correctly

#### Feature Tests
- [ ] Hover shows correct information
- [ ] Completion suggests relevant items
- [ ] Completion respects context
- [ ] Go-to-definition jumps to right location
- [ ] Find references finds all uses
- [ ] Validation detects errors
- [ ] Quick fixes apply correctly

---

## 🐛 Debugging Tips

### Check if File Parsed Correctly
```powershell
# Open Debug Console in VS Code (Ctrl+Shift+Y)
# The language server logs parsing results:

# Shows:
# ✅ Parsed <file>: 3 sections, 5 streams, 2 units

# Or error:
# ❌ Parse error in <file>: ...
```

### Inspect AST Structure
Add to `server/src/server.ts`:
```typescript
// After parsing
const jsonAst = JSON.stringify(ast, null, 2);
connection.console.log(`\n\nAST:\n${jsonAst}\n\n`);
```

### Trace Token Stream
Add to test:
```typescript
const lexer = new Lexer(testInput);
const tokens = lexer.tokenize();
console.log('Tokens:', tokens.map(t => `${t.type}:"${t.value}"`));
```

### Watch Tests Running
```powershell
npm test -- --watch

# Automatically reruns tests when files change
```

### Check Completion Suggestions
1. Open test file in VS Code
2. Type `FLASH UID FLASH1` and press Enter
3. Start typing parameter name (e.g., `T`)
4. Check if suggestions appear
5. Check Debug Console for completion debug info

---

## 📚 Understanding Key Algorithms

### Lexer Main Loop
```
Position 0
├─ Read character
├─ Classify (keyword, operator, whitespace, etc.)
├─ Consume appropriate characters
├─ Create token
├─ Advance position
└─ Repeat
```

### Parser Main Loop
```
Token 0
├─ Check if section header
│  └─ If yes: parse section, return SectionNode
├─ Check if statement keyword
│  └─ If yes: parse statement, return StatementNode
├─ Skip whitespace/comments
├─ Advance token position
└─ Repeat until EOF
```

### Symbol Table Build
```
AST Node
├─ Walk all sections
├─ For each statement:
│  ├─ Collect definitions (UID, stream names)
│  ├─ Record usage context (line, role)
│  └─ Add to symbol table
└─ Build reference map
```

---

## ✅ Pre-Commit Checklist

Before pushing changes:
- [ ] Tests pass: `npm test`
- [ ] Build succeeds: `npm run build`
- [ ] No TypeScript errors
- [ ] No console errors/warnings
- [ ] Code follows existing style
- [ ] Comments added for complex logic
- [ ] Related tests updated
- [ ] Documentation updated

---

## 🔍 Common Fixes

### Parser Stuck at Position
**Symptom**: "Parser infinite loop detected"
**Fix**: Ensure all parse functions advance() position or return

### Lexer Doesn't Recognize Keyword
**Symptom**: FLASH tokenized as IDENTIFIER
**Fix**: Add to KEYWORDS list, check case sensitivity

### Completion Not Showing
**Symptom**: No suggestions when typing
**Fix**: 
1. Check triggerCharacters in server.ts
2. Check completionProvider returns items
3. Check Debug Console for errors

### Hover Not Working
**Symptom**: No tooltip when hovering
**Fix**:
1. Check hoverProvider enabled in server.ts
2. Check symbolHoverProvider returns Hover object
3. Verify token position detection

### Extension Won't Load
**Symptom**: Extension inactive in VS Code
**Fix**:
1. Check language activation events (package.json)
2. Check file extension matches (.inp, .out, .sdf, .p2i)
3. Check extension.ts logs in Debug Console

---

## 📈 Performance Targets

| Operation | Current | Target | Notes |
|-----------|---------|--------|-------|
| Parse 1000-line file | ? | < 100ms | Should be linear |
| Completion response | ? | < 50ms | User-facing, critical |
| Hover response | ? | < 50ms | User-facing, critical |
| Symbol table build | ? | < 50ms | Per-document |
| Memory per file | ? | < 1MB | Should scale linearly |

---

## 🎯 Next Steps (Priority Order)

### Immediate (This Week)
1. [ ] Run full test suite, fix any failures
2. [ ] Verify lexer handles all PRO/II syntax
3. [ ] Verify parser extracts all information correctly
4. [ ] Test with real PRO/II input files
5. [ ] Document any parsing edge cases

### Short-term (Next 2 Weeks)
1. [ ] Add semantic validation (check references exist)
2. [ ] Enhance symbol table with more detail
3. [ ] Improve hover provider with real documentation
4. [ ] Enhance completion with context awareness
5. [ ] Create comprehensive test suite

### Medium-term (Next Month)
1. [ ] Implement go-to-definition
2. [ ] Implement find references
3. [ ] Add code validation/diagnostics
4. [ ] Implement rename refactoring
5. [ ] Optimize performance for large files

---

## 📞 Getting Help

### Check These Files First
1. **Parser Issues**: `PHASE1_PARSER.md` - Grammar specification
2. **PRO/II Syntax**: `TECHNICAL_REFERENCE.md` - Real examples
3. **Current Progress**: `PHASE1_PROGRESS.md` - Development notes
4. **Test Examples**: Look at `server/src/test/` files

### Debug Strategies
1. Add console.log to trace execution
2. Check TypeScript compiler errors
3. Check Debug Console in VS Code (F5)
4. Use test files to isolate issues
5. Compare with working reference (proii_syntax)

---

## 📝 Useful Commands

```powershell
# Install dependencies
npm install

# Build
npm run build
npm run watch         # Watch mode

# Tests
npm test              # Run all tests
npm test -- --watch  # Watch mode
npm test -- --coverage

# Debug
# Press F5 in VS Code

# Package
npm run vsce:package

# Compile TypeScript only
npm run compile
```

---

## 🎓 Learning Resources

### Quick References
- **Token Types**: `server/src/types.ts` lines 5-70
- **AST Nodes**: `server/src/ast.ts` lines 20-120
- **Grammar**: `PHASE1_PARSER.md` section "PRO/II Grammar"
- **Examples**: `TECHNICAL_REFERENCE.md` section "Real Example"

### Deep Dives
- **Lexer Algorithm**: `TECHNICAL_REFERENCE.md` - "Stage 1"
- **Parser Algorithm**: `TECHNICAL_REFERENCE.md` - "Stage 2"
- **Features**: `TECHNICAL_REFERENCE.md` - "How Features Work"
- **Testing**: `TECHNICAL_REFERENCE.md` - "Testing Strategy"

### External
- LSP Spec: https://microsoft.github.io/language-server-protocol/
- TypeScript: https://www.typescriptlang.org/docs/
- VS Code API: https://code.visualstudio.com/api

