/**
 * PRO/II Semantic Validator
 * Validates PRO/II code for semantic errors
 */

// Local diagnostic severity enum for Node.js 12 compatibility (vscode-languageserver requires Node 14+)
export enum LocalDiagnosticSeverity {
    Error = 1,
    Warning = 2,
    Information = 3,
    Hint = 4
}

// Simple diagnostic interface for Node.js 12 compatibility
export interface SimpleDiagnostic {
    severity: LocalDiagnosticSeverity | number;
    range: {
        start: { line: number; character: number };
        end: { line: number; character: number };
    };
    message: string;
    code?: string;
    source?: string;
}

import { ProgramNode } from './ast';
import { SymbolTable, SymbolKind } from './symbolTable';
import { UNIT_OPERATIONS } from './data/unitOperations';
import { analyseFlowsheet, FlowsheetOptions } from './flowsheetGraph';
import { scanDocument, stripComment } from './statementScanner';
import { findReadReferences, resolveReadName } from './readStatement';

/**
 * Unit operation keywords recognised by PRO/II.
 * Derived from the unit-operation dataset so docs and validation stay in sync.
 */
const KNOWN_UNIT_OPERATIONS: Set<string> = new Set(
    Object.keys(UNIT_OPERATIONS).map(k => k.toUpperCase())
);

/**
 * Keywords that appear in the unit-operation dataset but are really
 * sub-statements (flash types, column internals), not unit operations.
 */
const NON_UNIT_OPERATION_KEYWORDS: Set<string> = new Set([
    'ISOT', 'ADIA', 'BUBL', 'DEW', 'ISEN', 'SPEC', 'COMP'
]);

/** Unit operations that are genuinely recognised as unit-op keywords. */
const UNIT_OPERATION_KEYWORDS: Set<string> = new Set(
    [...KNOWN_UNIT_OPERATIONS].filter(k => !NON_UNIT_OPERATION_KEYWORDS.has(k))
);

/**
 * Statement keywords that may legitimately start a line inside
 * UNIT OPERATIONS without being a unit operation themselves.
 */
const KNOWN_STATEMENT_KEYWORDS: Set<string> = new Set([
    'UID', 'NAME', 'FEED', 'PROD', 'PRODUCT', 'OPER', 'OPERATION', 'METHOD',
    'DEFINE', 'SPEC', 'VARY', 'CPARAM', 'CONSTR', 'REFS', 'SET', 'TEMP',
    'TEMPERATURE', 'PRES', 'PRESSURE', 'RATE', 'DUTY', 'DP', 'DELP', 'DT',
    'DTBB', 'DTAD', 'FACTOR', 'PHASE', 'TYPE', 'MODEL', 'NSTAGE', 'COND',
    'CONDENSER', 'REB', 'REBOILER', 'REFLUX', 'DRAW', 'LDRAW', 'VDRAW',
    'OVHD', 'BTMS', 'FOVHD', 'FBTMS', 'FPROD', 'ROVHD', 'RBTMS', 'RPROD',
    'XOVHD', 'XBTMS', 'XPROD', 'COVHD', 'CBTMS', 'CPROD', 'HOT', 'COLD',
    'CONFIGURE', 'PROCEDURE', 'RETURN', 'CALL', 'REAL', 'INTEGER', 'IF',
    'THEN', 'ELSE', 'ELSEIF', 'ENDIF', 'RXCALC', 'RXSTOIC', 'RXSET',
    'REACTION', 'BASE', 'COMPONENT', 'EQUILIBRIUM', 'APPROACH', 'FRACTION',
    'ENTRAINMENT', 'ENTPROD', 'PERCENT', 'HOTVOL', 'WET', 'DRY', 'ERATE',
    'TOLERANCE', 'TMAX', 'TMIN', 'PRINT', 'PATH', 'SOLVE', 'CONTINUE',
    'STOP', 'ITER', 'IPRINT', 'NOPRINT', 'MEASUREMENT', 'ACTION',
    'RETURNUNIT', 'ESTIMATE', 'EVALUATE', 'CALCULATE', 'CALC', 'STRM',
    'COMP', 'PROP', 'DATA', 'TBP', 'ASSAY', 'CUTPOINTS', 'BLEND', 'BANK',
    'LIBID', 'SEQUENCE', 'UTILITY', 'TPSPEC', 'PSPEC', 'AREA', 'U', 'UA',
    'LMTD', 'EFF', 'EFFICIENCY', 'HEAD', 'RPM', 'WORK', 'DELTA-T', 'DPCALC',
    'PTOP', 'DPCOL', 'DPCOLUMN', 'TEFF', 'CEFF', 'EFACTOR', 'CAPACITY', 'SIZE', 'HEIGHT', 'PACKING', 'STAGE',
    'STAGES', 'TRAY', 'TRAYS', 'SIDE', 'SIDESTREAM', 'SECTION', 'DISTILLATE',
    'NORM', 'NORMALIZE', 'PETRO', 'TRANSPORT', 'FLPO', 'CETA', 'DEFAULT',
    'SYSTEM', 'SIMPLE', 'TEST', 'KETTLE', 'THERMOSIPHON', 'BAFFLE', 'MIX',
    'MIXED', 'BUBBLE', 'BUBB', 'PART', 'TFIX', 'VALUE', 'ATOL', 'MAXI',
    'MINI', 'EST2', 'ASENTERED', 'NATURAL', 'TRIALS', 'RECYCLE', 'ALL',
    'NONE', 'ENGLISH', 'SI', 'METRIC', 'PROJECT', 'PROBLEM', 'USER', 'DATE',
    'CASE', 'NEWFILE', 'PROFILE', 'INPUT', 'MBALANCE', 'SEQMAP', 'PROPTABLE',
    'RECOVERY', 'SUMMARY', 'TLOADING', 'HTOTAL', 'LFRAC', 'VFRAC', 'SFRACTION',
    'FWFRAC', 'CRATE', 'LRATE', 'ARATE', 'SRATE', 'LIQUID', 'VAPOR', 'VAPOUR',
    'DENSITY', 'SPGR', 'API', 'VISC', 'VISCOSITY', 'CP', 'CV', 'TCOND',
    'SURF', 'SURFACE', 'MW', 'ZFACTOR', 'CPRATIO', 'TC', 'PC', 'CPCT',
    'CFRAC', 'GV', 'ENTHALPY', 'ENTROPY', 'HTEMP', 'CTEMP', 'HFLOW', 'CFLOW',
    'HOTSIDE', 'COLDSIDE', 'POLY', 'POUT', 'PIN', 'ENRATIO', 'RATIO',
    'CONFIG', 'CONFIGURATION', 'MEFF', 'PRATIO', 'WTOL', 'PDESIGN', 'COOLER',
    'ACTEMP', 'ISOTHERMAL', 'ADIABATIC', 'DPTO', 'BPTO', 'MITA', 'HLEAK',
    'TSAME', 'TDUTY', 'NUMBER', 'CELL', 'TCELL', 'METHODS', 'ANGLE',
    'PSUBMERGED', 'RLIQUID', 'RCAKE', 'RHEIGHT', 'OVERFLOW', 'UNDERFLOW',
    'FILTRATE', 'CAKE', 'LRATIO', 'WRATIO', 'VOLUME', 'VMAX', 'DPIN',
    'TOUT', 'TSTR', 'TIN', 'LENGTH', 'DIAMETER', 'FRICTION', 'FLOWEFF',
    'TAMBIENT', 'DPMAX', 'KFACTOR', 'VAVG', 'RROUGHNESS', 'AROUGH',
    'CALCULATION', 'ASME', 'GPSA', 'PRSWITCH', 'COPT', 'SINGLE', 'MULT',
    'REFRPM', 'HBASIS', 'ENERGY', 'XOPTION', 'FT', 'FTOL', 'DAMP', 'ERRINC',
    'CUTOFF', 'IO', 'ENHANCEDIO', 'FREEWATER', 'SIMSTOP', 'SEPARATE',
    'NOTSEPARATE', 'TSEPARATE', 'TNOTSEPARATE', 'SUPERCEDE', 'CESTIMATE',
    'LIQU', 'VAPO', 'LFEST', 'VFEST', 'RTEST', 'CEST', 'POINTS', 'PARAMETER',
    'SRXSTR', 'SMR', 'SWR', 'SHIFT', 'SPASS', 'TPASS', 'SGVR', 'EQUR',
    'DEWWATER', 'RESULT', 'FLASH', 'CONFIGURE', 'UTILITY', 'TITLE', 'IDNO',
    'DBASE', 'DIMENSION', 'OUTPUT', 'FORMAT', 'FORMATION', 'WATER',
    'TFLOW', 'READ', 'SHLB', 'FIT', 'SPLINE', 'CONVERSION', 'TBPCUTS',
    'TSIZE', 'CONSTANT', 'PLUS', 'MINUS', 'TIMES', 'DIVIDE', 'SUM', 'DIFF',
    'SUBT', 'MULTIPLY', 'DIVIDEBY', 'OVER', 'RATIO', 'ISO', 'ISOT', 'ADIA',
    'LINE', 'CASESTUDY', 'OLDCASE', 'NEWCASE', 'CYCLES', 'STARTVAL',
    'STEPVALUE', 'ELEVATION', 'DPCORR', 'BBM', 'ZONES', 'SHELL', 'TUBES',
    'HXCALC', 'HXRIG', 'HCURVE', 'PROPTABLE', 'EXTENDED', 'DEWHC',
    'UPPERDEWPOINT', 'FRAC', 'VALUE', 'MINI', 'MAXI', 'EST2', 'STEP'
]);

export interface ValidationError {
    line: number;
    column?: number;
    severity: LocalDiagnosticSeverity | number;
    message: string;
    code?: string;
}

/**
 * Component indices referenced by a statement.
 *
 * Handles the forms PRO/II uses:
 *
 *   COMP=4              single index
 *   COMP=1,4            list of indices
 *   COMP(M)=1,100       basis qualifier, then index/value pairs
 *   CPCT(W,1,2)         indices inside a qualifier
 *   CRATE(WT,1,16)      indices inside a qualifier
 *
 * Only the leading index of each pair is returned, because the second number
 * in `COMP=1,100` is a value, not a component.
 */
function componentIndices(text: string): number[] {
    const result: number[] = [];

    // `COMP=...` / `COMP(M)=...` — index/value pairs.
    //
    // Values may be in scientific notation (`5.902515853E-02`) and may be
    // followed by arithmetic (`COMP=2 TIMES 100`), so only comma-separated
    // standalone integers are treated as indices.
    const compMatch = text.match(/\bCOMP(?:\([^)]*\))?\s*=\s*(.+)$/i);
    if (compMatch) {
        const tokens = compMatch[1].split(',').map(t => t.trim()).filter(Boolean);
        for (let i = 0; i < tokens.length; i += 2) {
            const token = tokens[i];
            if (/^\d+$/.test(token)) result.push(parseInt(token, 10));
        }
    }

    // `CPCT(W,1,2)` / `CRATE(WT,1,16)` — indices inside the qualifier.
    const qualifierMatch = text.match(/\b(?:CPCT|CRATE|XCOMP|YCOMP)\s*\(([^)]*)\)/i);
    if (qualifierMatch) {
        const parts = qualifierMatch[1].split(',');
        for (const part of parts.slice(1)) {
            const trimmed = part.trim();
            if (/^\d+$/.test(trimmed)) result.push(parseInt(trimmed, 10));
        }
    }

    return result;
}

export class Validator {
    private ast: ProgramNode;
    private symbolTable: SymbolTable;
    private documentText: string;
    private documentUri: string;
    private errors: ValidationError[] = [];
    private flowsheetOptions: FlowsheetOptions;

    constructor(
        ast: ProgramNode,
        symbolTable: SymbolTable,
        documentText: string = '',
        flowsheetOptions: FlowsheetOptions = {},
        documentUri: string = ''
    ) {
        this.ast = ast;
        this.symbolTable = symbolTable;
        this.documentText = documentText;
        this.documentUri = documentUri;
        this.errors = [];
        this.flowsheetOptions = flowsheetOptions;
    }

    /**
     * Run all validations
     */
    public validate(): ValidationError[] {
        this.errors = [];

        // Run validation passes
        this.validateUndefinedStreams();
        this.validateUnusedStreams();
        this.validateDuplicateDefinitions();
        this.validateStreamHierarchy();
        this.validateUnknownUnitOperations();
        this.validateUnknownStatements();
        this.validateRequiredParameters();
        this.validateComponentReferences();
        this.validateReadStatements();
        this.validateFlowsheet();

        return this.errors;
    }

    /**
     * Report a READ statement that names the input file itself.
     *
     * The manual (p. 35) states that the input file cannot read itself, so
     * `READ C1.DAT` inside `C1.DAT` is an error.
     */
    private validateReadStatements(): void {
        const inputName = this.documentUri.split('/').pop() || '';
        if (!inputName) return;

        for (const reference of findReadReferences(this.documentText)) {
            const resolved = resolveReadName(reference.written, inputName);
            if (!resolved.selfReference) continue;

            this.errors.push({
                code: 'self-referencing-read',
                message: `READ ${reference.written} refers to the input file itself; a file cannot read itself.`,
                line: reference.line,
                column: reference.startCharacter,
                severity: LocalDiagnosticSeverity.Error
            });
        }
    }

    /**
     * Report structural flowsheet problems: disconnected sub-flowsheets and
     * units that have no feed or no product.
     *
     * Stream-level checks (unconsumed products, missing sources, recycle loops)
     * are opt-in because final products, fresh feeds and tear streams are all
     * normal in a converged flowsheet.
     */
    private validateFlowsheet(): void {
        for (const issue of analyseFlowsheet(this.ast, this.flowsheetOptions)) {
            this.errors.push({
                line: issue.line,
                severity:
                    issue.severity === 'error'
                        ? LocalDiagnosticSeverity.Error
                        : issue.severity === 'warning'
                            ? LocalDiagnosticSeverity.Warning
                            : LocalDiagnosticSeverity.Information,
                message: issue.message,
                code: issue.code
            });
        }
    }

    /**
     * Check for unit operation keywords that PRO/II does not recognise.
     *
     * Catches typos such as `PRODOCT` (should be `PRODUCT`) that would
     * otherwise be silently ignored.
     */
    private validateUnknownUnitOperations(): void {
        for (const section of this.ast.sections) {
            if (section.sectionType !== 'UNIT_OPERATIONS') continue;

            for (const stmt of section.statements) {
                const unitStmt = stmt as any;
                if (unitStmt.type !== 'UnitOperation') continue;

                const unitType = String(unitStmt.statementType || '').toUpperCase();
                if (!unitType) continue;
                if (KNOWN_UNIT_OPERATIONS.has(unitType)) continue;

                this.errors.push({
                    line: unitStmt.startLine,
                    severity: LocalDiagnosticSeverity.Error,
                    message: `Unknown unit operation '${unitType}'`,
                    code: 'unknown-unit-operation'
                });
            }
        }
    }

    /**
     * Check that each unit operation declares the parameters PRO/II requires.
     *
     * The AST's `endLine` stops at the first non-FEED/PROD line, so the block
     * structure comes from the statement scanner instead.
     */
    private validateRequiredParameters(): void {
        if (!this.documentText) return;

        const doc = scanDocument(this.documentText);

        for (const section of doc.sections) {
            if (section.type !== 'UNIT_OPERATIONS') continue;

            for (const unit of section.units) {
                const statements = new Set<string>([unit.keyword]);

                // UID and NAME usually sit on the unit-operation line itself,
                // e.g. `MIXER UID=TGAS, NAME=TOTAL TREAT GAS`.
                const header = stripComment(doc.lines[unit.line - 1] ?? '').toUpperCase();
                if (/\bUID\s*=/.test(header)) statements.add('UID');
                if (/\bNAME\s*=/.test(header)) statements.add('NAME');

                for (const statement of unit.statements) {
                    statements.add(statement.keyword);
                }

                this.checkRequired(unit.keyword, unit.line, statements);
            }
        }
    }

    /** Compare a unit operation's statements against its required list. */
    private checkRequired(unitType: string, line: number, statements: Set<string>): void {
        const data = UNIT_OPERATIONS[unitType];
        if (!data) return;

        const missing: string[] = [];

        for (const requirement of data.parameters.required || []) {
            if (this.isRequirementSatisfied(requirement, statements)) continue;
            missing.push(requirement);
        }

        if (missing.length === 0) return;

        this.errors.push({
            line,
            severity: LocalDiagnosticSeverity.Warning,
            message: `${unitType} is missing required parameter(s): ${missing.join(', ')}`,
            code: 'missing-required-parameter'
        });
    }

    /** True when any alternative of a requirement is present. */
    private isRequirementSatisfied(requirement: string, statements: Set<string>): boolean {
        // "PRESSURE or PSPEC" → either satisfies the requirement.
        const alternatives = requirement
            .split(/\s+or\s+/i)
            .map(a => a.trim().toUpperCase())
            .filter(Boolean);

        for (const alt of alternatives) {
            if (statements.has(alt)) return true;

            // PRODUCT is satisfied by any product-declaring statement.
            if (alt === 'PRODUCT' &&
                (statements.has('PROD') || statements.has('OVHD') || statements.has('BTMS') ||
                 statements.has('LDRAW') || statements.has('VDRAW') || statements.has('DRAW'))) {
                return true;
            }

            // A heat exchanger declares its outlets on HOT / COLD side
            // statements (`HOT FEED=A M=B`), not with PRODUCT.
            if (alt === 'PRODUCT' && (statements.has('HOT') || statements.has('COLD'))) {
                return true;
            }

            // PRESSURE is commonly written as PRES.
            if (alt === 'PRESSURE' && statements.has('PRES')) return true;
            if (alt === 'PRES' && statements.has('PRESSURE')) return true;
        }

        return false;
    }

    /**
     * Check for misspelled statement keywords inside unit operations.
     *
     * A typo such as `PRODOCT L=FPOU` is parsed as a parameter, so the
     * product stream is silently lost. Only lines that look like a statement
     * keyword followed by a parameter list are considered, which avoids
     * flagging continuation lines, arithmetic operators and free text.
     */
    private validateUnknownStatements(): void {
        if (!this.documentText) return;

        const doc = scanDocument(this.documentText);

        for (const section of doc.sections) {
            if (section.type !== 'UNIT_OPERATIONS') continue;

            for (const unit of section.units) {
                for (const statement of unit.statements) {
                    // A statement keyword is followed by a parameter list, e.g.
                    // `PRODUCT L=FPOU` or `FEED FOSF`. Require that shape so
                    // bare identifiers, arithmetic and free text are not flagged.
                    if (!/^[A-Za-z][A-Za-z0-9_-]*\s+[A-Za-z][A-Za-z0-9_-]*\s*[=(]/.test(statement.text)) {
                        continue;
                    }

                    const keyword = statement.keyword;
                    if (KNOWN_UNIT_OPERATIONS.has(keyword)) continue;
                    if (KNOWN_STATEMENT_KEYWORDS.has(keyword)) continue;

                    this.errors.push({
                        line: statement.line,
                        severity: LocalDiagnosticSeverity.Error,
                        message: `Unknown statement '${keyword}' in UNIT OPERATIONS`,
                        code: 'unknown-statement'
                    });
                }
            }
        }
    }

    /**
     * Check that component indices refer to a component that exists.
     *
     * PRO/II addresses components by their position in the LIBID list, so
     * `COMP=4` means "the fourth component". An index past the end of the
     * list is silently ignored by the simulator, which makes the mistake hard
     * to spot.
     */
    private validateComponentReferences(): void {
        if (!this.documentText) return;

        const componentCount = this.symbolTable.getComponents().size;
        if (componentCount === 0) return;

        const doc = scanDocument(this.documentText);

        for (const section of doc.sections) {
            const statements = section.type === 'UNIT_OPERATIONS'
                ? section.units.flatMap(u => u.statements)
                : section.statements;

            for (const statement of statements) {
                for (const index of componentIndices(statement.text)) {
                    if (index >= 1 && index <= componentCount) continue;

                    this.errors.push({
                        line: statement.line,
                        severity: LocalDiagnosticSeverity.Warning,
                        message:
                            `Component index ${index} is out of range ` +
                            `(only ${componentCount} component${componentCount === 1 ? '' : 's'} defined)`,
                        code: 'invalid-component-index'
                    });
                }
            }
        }
    }

    /**
     * Check for streams used but not defined
     */
    private validateUndefinedStreams(): void {
        for (const symbol of this.symbolTable.getUndefinedSymbols()) {
            // Report on the first usage site so the squiggle lands on the typo.
            const firstRef = symbol.references[0];
            if (!firstRef) continue;

            this.errors.push({
                line: firstRef.line,
                column: firstRef.column,
                severity: LocalDiagnosticSeverity.Warning,
                message: `Stream '${symbol.name}' is used but never defined (no NAME or STREAM DATA entry)`,
                code: 'undefined-stream'
            });
        }
    }

    /**
     * Check for streams defined but never used
     */
    private validateUnusedStreams(): void {
        for (const [name, symbol] of this.symbolTable.getStreams()) {
            if (symbol.kind !== SymbolKind.STREAM) continue;

            // Count usage references (exclude definition)
            const usageCount = symbol.references.filter(
                r => r.context !== 'definition'
            ).length;

            // Warn if defined but never used
            if (usageCount === 0) {
                this.errors.push({
                    line: symbol.definedAt.line,
                    severity: LocalDiagnosticSeverity.Warning,
                    message: `Stream '${name}' is defined but never used in any unit operation`,
                    code: 'unused-stream'
                });
            }
        }
    }

    /**
     * Check for duplicate symbol definitions
     */
    private validateDuplicateDefinitions(): void {
        const definedAt: Map<string, number[]> = new Map();
        // Scan AST for duplicate stream definitions.
        //
        // A stream is legitimately described by several statements — `PROP`
        // for conditions, then `TBP`, `SPGR`, `MW` and `LIGHTEND` for its
        // assay. Only a repeated PROP/COMP statement is a real duplicate.
        for (const section of this.ast.sections) {
            if (section.sectionType === 'STREAM_DATA') {
                for (const stmt of section.statements) {
                    const streamStmt = stmt as any;
                    if (streamStmt.type !== 'StreamData' || !streamStmt.streamName) continue;

                    const keyword = String(streamStmt.keyword ?? streamStmt.statementType ?? '').toUpperCase();
                    if (keyword !== 'PROP' && keyword !== 'PROPERTY' && keyword !== 'COMP') continue;

                    const key = streamStmt.streamName.name.toUpperCase();
                    if (!definedAt.has(key)) {
                        definedAt.set(key, []);
                    }
                    definedAt.get(key)!.push(streamStmt.startLine);
                }
            }
        }

        // Check for duplicates
        for (const [name, lines] of definedAt) {
            if (lines.length > 1) {
                // Report error on all but first definition
                for (let i = 1; i < lines.length; i++) {
                    this.errors.push({
                        line: lines[i],
                        severity: LocalDiagnosticSeverity.Error,
                        message: `Duplicate stream definition '${name}' (first defined at line ${lines[0]})`,
                        code: 'duplicate-definition'
                    });
                }
            }
        }

        // Check for duplicate units
        const unitDefined: Map<string, number[]> = new Map();
        for (const section of this.ast.sections) {
            if (section.sectionType === 'UNIT_OPERATIONS') {
                for (const stmt of section.statements) {
                    const unitStmt = stmt as any;
                    if (unitStmt.type === 'UnitOperation' && unitStmt.uid) {
                        const key = unitStmt.uid.name.toUpperCase();
                        if (!unitDefined.has(key)) {
                            unitDefined.set(key, []);
                        }
                        unitDefined.get(key)!.push(unitStmt.startLine);
                    }
                }
            }
        }

        for (const [name, lines] of unitDefined) {
            if (lines.length > 1) {
                for (let i = 1; i < lines.length; i++) {
                    this.errors.push({
                        line: lines[i],
                        severity: LocalDiagnosticSeverity.Error,
                        message: `Duplicate unit UID '${name}' (first defined at line ${lines[0]})`,
                        code: 'duplicate-unit'
                    });
                }
            }
        }
    }

    /**
     * Check stream hierarchy (e.g., products are used as feeds later)
     */
    private validateStreamHierarchy(): void {
        // Map each stream to where it's produced and where it's used
        const streamProducedAt: Map<string, number> = new Map();
        const streamUsedAt: Map<string, number[]> = new Map();

        for (const [name, symbol] of this.symbolTable.getStreams()) {
            // Product references indicate where stream is produced
            const productRefs = symbol.references.filter(r => r.context === 'product');
            if (productRefs.length > 0) {
                streamProducedAt.set(name.toUpperCase(), productRefs[0].line);
            }

            // Feed references indicate where stream is used
            const feedRefs = symbol.references.filter(r => r.context === 'feed');
            if (feedRefs.length > 0) {
                const lines = feedRefs.map(r => r.line);
                streamUsedAt.set(name.toUpperCase(), lines);
            }
        }

        // Check if product comes after its usage (potential error)
        for (const [streamName, usedAtLines] of streamUsedAt) {
            const producedAt = streamProducedAt.get(streamName);
            if (producedAt !== undefined) {
                for (const usedAtLine of usedAtLines) {
                    if (producedAt > usedAtLine) {
                        this.errors.push({
                            line: usedAtLine,
                            severity: LocalDiagnosticSeverity.Warning,
                            message: `Stream '${streamName}' is used at line ${usedAtLine} but produced at line ${producedAt} (downstream reference)`,
                            code: 'downstream-reference'
                        });
                    }
                }
            }
        }
    }

    /**
     * Convert validation errors to LSP diagnostics
     */
    public toDiagnostics(): SimpleDiagnostic[] {
        return this.errors.map(error => ({
            severity: error.severity,
            range: {
                start: { line: error.line - 1, character: (error.column || 1) - 1 },
                end: { line: error.line - 1, character: (error.column || 80) }
            },
            message: error.message,
            code: error.code,
            source: 'proii-lsp-semantic'
        }));
    }
}

/**
 * Helper: Create validator from AST and symbol table
 */
export function createValidator(
    ast: ProgramNode,
    symbolTable: SymbolTable,
    documentText: string,
    flowsheetOptions: FlowsheetOptions = {},
    documentUri: string = ''
): Validator {
    return new Validator(ast, symbolTable, documentText, flowsheetOptions, documentUri);
}
