# PRO/II LSP Development - Technical Reference

## Quick Reference: From v1.0 to v2.0

### What Changed
The shift from **syntax highlighting only** (v1.0) to **Language Server Protocol** (v2.0) fundamentally changes how the tool understands and helps with PRO/II code.

#### v1.0 Approach (proii_syntax/)
```
Raw Text → Regex Pattern Matching → Colored Tokens
```
- Only looks at syntax patterns
- Cannot understand meaning
- No intelligent features possible

#### v2.0 Approach (proii-language-server/)
```
Raw Text → Lexer (Tokens) → Parser (AST) → Symbol Table → Intelligent Features
```
- Fully parses code structure
- Understands semantic meaning
- Enables intelligent IDE features

---

## The 3-Stage Processing Pipeline

### Stage 1: Lexical Analysis (Lexer)

**Input**: Raw text
```
FLASH UID FLASH1
  FEED INLET
  TEMP 100
```

**Process**: Scan character-by-character, recognize patterns

**Output**: Token Stream
```
Token(FLASH, "FLASH", line=1, col=1)
Token(UID, "UID", line=1, col=7)
Token(IDENTIFIER, "FLASH1", line=1, col=11)
Token(NEWLINE, "\n", line=1, col=17)
Token(IDENTIFIER, "FEED", line=2, col=3)
Token(IDENTIFIER, "INLET", line=2, col=8)
...
Token(EOF, "", line=4, col=1)
```

**Key Logic** (from `lexer.ts`):
- Recognize keywords vs identifiers
- Handle special characters (=, ,, &, $, %)
- Track line/column positions
- Skip whitespace (except newlines and continuations)

**Example Keyword Recognition**:
```typescript
// Keywords are case-insensitive
const keyword = this.scanIdentifier().toUpperCase();
if (KEYWORDS.includes(keyword)) {
    return TokenType[keyword];  // e.g., TokenType.FLASH
} else {
    return TokenType.IDENTIFIER;
}
```

---

### Stage 2: Syntax Analysis (Parser)

**Input**: Token Stream (from Lexer)

**Process**: Recursive descent parser builds tree structure

**Key Rules**:
```
Program ::= Section*

Section ::= SectionHeader Statement*

SectionHeader ::= "COMPONENT DATA" | "STREAM DATA" | "UNIT OPERATIONS" | etc.

Statement ::= UnitOperation | ComponentData | StreamData | etc.

UnitOperation ::= UnitType UID? (Parameter | Stream)*

Parameter ::= Identifier "=" Value

Stream ::= ("FEED" | "PROD") StreamName (StreamType)?
```

**Output**: Abstract Syntax Tree (AST)
```
Program
├─ Section (UNIT_OPERATIONS)
│  ├─ UnitOperation (FLASH)
│  │  ├─ UID: "FLASH1"
│  │  ├─ Parameter
│  │  │  ├─ name: "FEED"
│  │  │  └─ value: Identifier("INLET")
│  │  └─ Parameter
│  │     ├─ name: "TEMP"
│  │     └─ value: Number(100)
│  └─ ...
└─ ...
```

**Key Logic** (from `parser.ts`):
```typescript
function parseUnitOperation() {
    const unitType = this.current().value;  // FLASH, COLUMN, etc.
    this.advance();
    
    const uid = this.parseUID();
    const parameters = [];
    const feedStreams = [];
    const productStreams = [];
    
    while (!this.isEndOfStatement()) {
        if (this.check(TokenType.FEED)) {
            feedStreams.push(this.parseStream());
        } else if (this.check(TokenType.PROD)) {
            productStreams.push(this.parseStream());
        } else {
            parameters.push(this.parseParameter());
        }
    }
    
    return {
        type: 'UnitOperation',
        statementType: unitType,
        uid, parameters, feedStreams, productStreams
    };
}
```

---

### Stage 3: Semantic Analysis (Symbol Table & Features)

**Input**: AST (from Parser)

**Process**: Walk the AST, collect and analyze symbols

**Key Activities**:
1. **Collect Definitions**
   - All streams: INLET, OUTLET, VAPOR, LIQUID
   - All units: FLASH1, DIST1, HX1
   - All components: C1, C2, METHANE

2. **Record Usage**
   - Where each stream is used (feed, product)
   - What parameters each unit has
   - Component compositions

3. **Build References**
   - Map each usage back to definition
   - Track dependencies

**Output**: Symbol Table + AST (used by IDE features)

```typescript
class SymbolTable {
    streams: Map<string, StreamDefinition> = {
        "INLET": { line: 5, type: "FEED", usage: [...] },
        "OUTLET": { line: 6, type: "PRODUCT", usage: [...] }
    }
    
    units: Map<string, UnitDefinition> = {
        "FLASH1": { line: 2, type: "FLASH", streams: [...], params: {...} }
    }
    
    components: Map<string, ComponentDefinition> = {
        "C1": { libid: 2, usage: [...] }
    }
}
```

---

## How Features Work

### 1. Hover Tooltips

**Trigger**: User hovers over a symbol
```
FLASH UID FLASH1        ← Hover over "FLASH"
       ↓
```

**Process**:
1. Get token at cursor position
2. Look up token in AST
3. Find symbol definition in symbol table
4. Format documentation from `keywordDocs.ts`
5. Send hover info with markdown

**Example (from `symbolHoverProvider.ts`)**:
```typescript
function provideHover(ast: ProgramNode, position: Position): Hover | null {
    const token = findTokenAtPosition(ast, position);
    
    if (token.type === TokenType.FLASH) {
        return {
            contents: "## FLASH Unit\n\nIsothermal flash calculation...",
            range: getTokenRange(token)
        };
    }
    
    if (token.type === TokenType.IDENTIFIER) {
        const symbol = symbolTable.lookup(token.value);
        if (symbol && symbol.type === 'STREAM') {
            return {
                contents: `Stream: ${symbol.name}\nTemp: ${symbol.temp}°C...`
            };
        }
    }
}
```

---

### 2. Auto-Completion

**Trigger**: User types completion trigger character (=, ,, space)
```
FLASH UID = ← Type space
     ↓
Show suggestions
```

**Process**:
1. Get current context (which section, unit, parameter)
2. Look at what's expected next in grammar
3. Get relevant symbols from symbol table
4. Generate suggestions with snippets

**Example (from `completionProvider.ts`)**:
```typescript
function getCompletions(position: Position, context: Context): CompletionItem[] {
    if (context.currentUnit === 'FLASH' && context.nextExpected === 'PARAMETER') {
        return [
            { label: 'FEED', kind: CompletionItemKind.Keyword },
            { label: 'PROD', kind: CompletionItemKind.Keyword },
            { label: 'TEMP', kind: CompletionItemKind.Property },
            { label: 'PRES', kind: CompletionItemKind.Property },
            ...
        ];
    }
    
    if (context.afterEquals && context.currentParam === 'FEED') {
        // Add existing streams from symbol table
        return symbolTable.getStreams().map(stream => ({
            label: stream.name,
            kind: CompletionItemKind.Reference,
            detail: `Stream (line ${stream.line})`
        }));
    }
}
```

---

### 3. Go-to-Definition (Planned)

**Trigger**: User Ctrl+Click on a symbol
```
FEED INLET    ← Ctrl+Click on "INLET"
      ↓
Jump to: "INLET" definition (line 5)
```

**Process**:
1. Get token at cursor
2. Look up definition in symbol table
3. Return location (file, line, column)

```typescript
function provideDefinition(position: Position): Location {
    const token = getTokenAtPosition(position);
    const definition = symbolTable.getDefinition(token.value);
    return {
        uri: currentDocument.uri,
        range: {
            start: { line: definition.line, character: definition.column },
            end: { line: definition.line, character: definition.column + definition.length }
        }
    };
}
```

---

### 4. Find References (Planned)

**Trigger**: User right-click → "Find All References"
```
INLET definition
     ↓
Find all uses:
- line 5: FEED INLET
- line 10: PROD INLET
- line 15: ... (etc.)
```

**Process**:
1. Get token at cursor
2. Find all uses in symbol table
3. Return list of locations

```typescript
function provideReferences(position: Position): Location[] {
    const token = getTokenAtPosition(position);
    const symbol = symbolTable.lookup(token.value);
    return symbol.usage.map(use => ({
        uri: currentDocument.uri,
        range: getRange(use)
    }));
}
```

---

## Real Example: Parsing a FLASH Unit

### Input File
```
UNIT OPERATIONS
  FLASH UID FLASH1
    FEED INLET
    PROD V=VAPOR L=LIQUID
    TEMP 100
    PRES 300
```

### Step 1: Lexer Output
```
Token 1:  UNIT_OPERATIONS  "UNIT OPERATIONS" (line 1, col 1)
Token 2:  NEWLINE "\n" (line 1, col 19)
Token 3:  FLASH "FLASH" (line 2, col 3)
Token 4:  UID "UID" (line 2, col 9)
Token 5:  IDENTIFIER "FLASH1" (line 2, col 13)
Token 6:  NEWLINE "\n" (line 2, col 19)
Token 7:  IDENTIFIER "FEED" (line 3, col 5)
Token 8:  IDENTIFIER "INLET" (line 3, col 10)
Token 9:  NEWLINE "\n" (line 3, col 15)
Token 10: IDENTIFIER "PROD" (line 4, col 5)
...
```

### Step 2: Parser Output (AST)
```javascript
{
  type: "Program",
  sections: [
    {
      type: "Section",
      sectionType: "UNIT_OPERATIONS",
      statements: [
        {
          type: "UnitOperation",
          statementType: "FLASH",
          startLine: 2,
          endLine: 6,
          uid: {
            type: "Identifier",
            name: "FLASH1"
          },
          feedStreams: [
            {
              type: "StreamReference",
              streamName: { type: "Identifier", name: "INLET" }
            }
          ],
          productStreams: [
            {
              type: "StreamReference",
              streamName: { type: "Identifier", name: "VAPOR" },
              streamType: "V"
            },
            {
              type: "StreamReference",
              streamName: { type: "Identifier", name: "LIQUID" },
              streamType: "L"
            }
          ],
          parameters: [
            {
              type: "Parameter",
              name: { type: "Identifier", name: "TEMP" },
              value: { type: "Number", value: 100, raw: "100" }
            },
            {
              type: "Parameter",
              name: { type: "Identifier", name: "PRES" },
              value: { type: "Number", value: 300, raw: "300" }
            }
          ]
        }
      ]
    }
  ]
}
```

### Step 3: Symbol Table
```javascript
{
  units: {
    "FLASH1": {
      type: "UNIT_OPERATION",
      unitType: "FLASH",
      line: 2,
      feeds: ["INLET"],
      products: ["VAPOR", "LIQUID"],
      parameters: {
        "TEMP": 100,
        "PRES": 300
      }
    }
  },
  streams: {
    "INLET": {
      type: "STREAM",
      line: 3,
      uses: [{ unitId: "FLASH1", role: "FEED" }]
    },
    "VAPOR": {
      type: "STREAM",
      line: 4,
      uses: [{ unitId: "FLASH1", role: "PRODUCT", qualifier: "V" }]
    },
    "LIQUID": {
      type: "STREAM",
      line: 4,
      uses: [{ unitId: "FLASH1", role: "PRODUCT", qualifier: "L" }]
    }
  }
}
```

---

## Common Parsing Patterns

### Pattern 1: Multi-line Continuation
```
COLUMN UID DIST1 &
  FEED INLET &
  PROD OVERHEAD BOTTOMS &
  NSTAGE 30
```

**Lexer Handles**:
- `&` is CONTINUATION token
- Parser merges continued lines

**Parser Handles**:
- Collects all parameters across multiple lines
- Builds single UnitOperationNode

### Pattern 2: Feed/Product with Types
```
PROD V=VAPOR L=LIQUID
     ^                 
     stream type qualifier
```

**Lexer Output**:
```
Token: PROD "PROD"
Token: IDENTIFIER "V=VAPOR"  ← Combined in lexer
Token: IDENTIFIER "L=LIQUID"
```

**Parser Handles**:
- Splits "V=VAPOR" into type ('V') and stream name ('VAPOR')
- Records stream type for validation

### Pattern 3: Component with Library ID
```
LIBID C1/2 C2/3 C3/4
```

**Lexer Output**:
```
Token: LIBID "LIBID"
Token: IDENTIFIER "C1"
Token: SLASH "/"
Token: NUMBER "2"
Token: IDENTIFIER "C2"
Token: SLASH "/"
Token: NUMBER "3"
...
```

**Parser Handles**:
- Recognizes C1/2 as component with LIBID=2
- Records full reference in symbol table

---

## Testing Strategy

### Unit Tests (Lexer)
```typescript
describe('Lexer', () => {
    test('recognizes FLASH keyword', () => {
        const lexer = new Lexer('FLASH');
        const tokens = lexer.tokenize();
        expect(tokens[0].type).toBe(TokenType.FLASH);
    });
    
    test('handles scientific notation', () => {
        const lexer = new Lexer('1.5E-3');
        const tokens = lexer.tokenize();
        expect(tokens[0].value).toBe('1.5E-3');
        expect(tokens[0].type).toBe(TokenType.NUMBER);
    });
    
    test('recognizes continuation character', () => {
        const lexer = new Lexer('FLASH &\nFLASH2');
        const tokens = lexer.tokenize();
        expect(tokens[1].type).toBe(TokenType.CONTINUATION);
    });
});
```

### Unit Tests (Parser)
```typescript
describe('Parser', () => {
    test('parses simple FLASH unit', () => {
        const input = 'FLASH UID FLASH1\n  TEMP 100\n  PRES 200';
        const lexer = new Lexer(input);
        const parser = new Parser(lexer.tokenize());
        const ast = parser.parse();
        
        expect(ast.sections[0].statements[0].statementType).toBe('FLASH');
        expect(ast.sections[0].statements[0].uid.name).toBe('FLASH1');
    });
});
```

### Integration Tests
```typescript
describe('End-to-End Parsing', () => {
    test('parses real PRO/II file', () => {
        const file = fs.readFileSync('test.inp', 'utf-8');
        const lexer = new Lexer(file);
        const parser = new Parser(lexer.tokenize());
        const ast = parser.parse();
        
        // Should successfully parse without errors
        expect(ast.sections.length).toBeGreaterThan(0);
    });
});
```

---

## Common Issues & Debugging

### Issue 1: "Parser infinite loop detected"
**Cause**: Parser position not advancing  
**Solution**: Check that all parse functions properly call `this.advance()`

### Issue 2: Wrong token recognized as keyword
**Cause**: Case sensitivity  
**Solution**: Lexer converts keywords to UPPERCASE before lookup

### Issue 3: Continuation lines parsed as separate statements
**Cause**: CONTINUATION token not handled in parser  
**Solution**: Skip CONTINUATION tokens when building statements

### Issue 4: Stream references not captured
**Cause**: FEED/PROD not recognized after unit type  
**Solution**: Parser must handle variable keyword order

---

## Performance Considerations

### Large File Parsing (1000+ lines)
- **Target**: < 100ms parse time
- **Strategy**:
  - Single-pass lexer (linear time)
  - Single-pass parser (linear time)
  - Lazy symbol table construction

### Memory Usage
- **AST**: One node per parsed element (~100 bytes per unit)
- **Symbol Table**: One entry per unique symbol
- **Caching**: Store AST/symbol table per document

### Optimization Opportunities
1. **Parallel Processing**: Parse sections independently
2. **Incremental Updates**: Only re-parse changed sections
3. **Lazy Evaluation**: Build symbol table only when needed

---

## Next Development Focus

### Immediate (Phase 1 - Parser)
- [ ] Comprehensive lexer tests (20+ cases)
- [ ] Comprehensive parser tests (30+ cases)
- [ ] Handle all UNIT_OPERATIONS types
- [ ] Handle all parameter types

### Short-term (Phase 2-3)
- [ ] Implement semantic validation
- [ ] Add diagnostic messages
- [ ] Enhance hover provider with real data
- [ ] Context-aware completion

### Medium-term (Phase 4-5)
- [ ] Go-to-definition
- [ ] Find references
- [ ] Rename refactoring
- [ ] Code formatting

---

## Resources

### PRO/II Syntax Resources
- `PHASE1_PARSER.md` - Grammar specification
- `PHASE1_PROGRESS.md` - Development status
- `keywordDocs.ts` - Keyword database

### Test Files
- `test.inp` - Basic test file
- `hover-demo.inp` - Hover feature demo
- `test-undefined.inp` - Error case testing

### External References
- LSP Spec: https://microsoft.github.io/language-server-protocol/
- TypeScript: https://www.typescriptlang.org/
- Jest: https://jestjs.io/

