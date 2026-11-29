/**
 * PRO/II Parser
 * Converts token stream into Abstract Syntax Tree (AST)
 */

import { Token, TokenType } from './types';
import {
    ProgramNode, SectionNode, StatementNode, UnitOperationNode,
    ParameterNode, StreamReferenceNode, ComponentDataNode,
    StreamDataNode, ThermodynamicDataNode, PrintStatementNode,
    NumberNode, IdentifierNode, StringNode, ListNode,
    ComponentNode, ValueNode, SectionType
} from './ast';

/**
 * Statements that carry a distillation/assay curve as a bare `pct, value` list.
 *
 * The manual (p. 133, "Streams With Assay Data") defines them as
 *   TBP or DATA= pct, value / pct, value / ..., D1160 {TEMP= C, STREAM=sid},
 *   {PRESSURE(MMHG)= 760.0}
 * and requires `DATA`; TBP is the true boiling point at 760 mmHg.
 */
const CURVE_KEYWORDS = new Set([
    'TBP', 'D86', 'D1160', 'D2887', 'D86C', 'SIMDIST', 'ASTM'
]);

/**
 * Statements written as a bare `index, value / index, value` list.
 *
 * Curves carry a `pct, value` pair list (manual p. 133). `LIGHTEND` carries a
 * light-ends composition instead.
 */
const LIST_KEYWORDS = new Set([
    'TBP', 'D86', 'D1160', 'D2887', 'D86C', 'SIMDIST', 'ASTM',
    'LIGHTEND', 'SPGR', 'API', 'WATSONK', 'MW'
]);

/**
 * Entry names that carry a metered list.
 *
 *   TBP  DATA= pct, value / ...
 *   LIGHTEND COMPOSITION(WT)= i, value / ...
 *   SPGR AVERAGE= value, {STREAM= sid}, SPGR or {DATA= pct, value / ...}
 */
const LIST_ENTRY_NAMES = new Set(['DATA', 'COMPOSITION', 'SPGR']);

/**
 * Distillation curve types that may follow the data list as a bare option:
 *   ..., D1160 {TEMP= C, STREAM=sid}, {PRESSURE(MMHG)= 760.0}
 */
const CURVE_TYPE_NAMES = new Set(['D86', 'D1160', 'D2887', 'D86C', 'TBP', 'ASTM', 'SIMDIST']);

/**
 * Trailer flags that follow a complete value and close a specification rather
 * than continuing a list:
 *
 *   RATE(W)=25, NORM              & $ Initial rate estimate
 *   COMP(WT)= 1, 100,NORM           $ Water
 */
const TRAILING_FLAGS = new Set([
    'NORM', 'NORMALIZE', 'NORMALIZED', 'NONORM', 'CALC'
]);

/**
 * Statements that declare a product stream. `PROD`/`PRODUCT` are handled
 * separately because they are lexer keywords.
 */
const PRODUCT_STATEMENT_KEYWORDS = new Set([
    'OVHD', 'BTMS', 'LDRAW', 'VDRAW', 'DRAW', 'DISTILLATE', 'SIDE',
    'SIDESTREAM', 'WATER'
]);

/**
 * Sub-statement keywords that keep a unit-operation block open. Without these
 * a `PARAMETER` or `OPER` line would terminate the block before its FEED and
 * PRODUCT statements are reached.
 */
const UNIT_SUB_STATEMENT_KEYWORDS = new Set([
    'PARAMETER', 'OPER', 'OPERATION', 'SPEC', 'VARY', 'CPARAM', 'CONSTR',
    'DEFINE', 'METHOD', 'SET', 'RXCALC', 'RXSTOIC', 'RXSET', 'REACTION',
    'BASE', 'COMPONENT', 'CONVERSION', 'EQUILIBRIUM', 'APPROACH', 'FRACTION', 'ENTRAINMENT',
    'ENTPROD', 'PERCENT', 'HOTVOL', 'WET', 'DRY', 'ERATE', 'TOLERANCE',
    'TMAX', 'TMIN', 'PRINT', 'PATH', 'SOLVE', 'CONTINUE', 'STOP', 'ITER',
    'IPRINT', 'NOPRINT', 'MEASUREMENT', 'ACTION', 'RETURNUNIT', 'ESTIMATE',
    'EVALUATE', 'CALCULATE', 'CALC', 'STRM', 'COMP', 'PROP', 'DATA', 'TBP',
    'ASSAY', 'CUTPOINTS', 'BLEND', 'BANK', 'LIBID', 'SEQUENCE', 'UTILITY',
    'TPSPEC', 'PSPEC', 'AREA', 'U', 'UA', 'LMTD', 'EFF', 'EFFICIENCY',
    'HEAD', 'RPM', 'WORK', 'DELTA-T', 'DPCALC', 'PTOP', 'DPCOL', 'DPCOLUMN',
    'CAPACITY', 'SIZE', 'HEIGHT', 'PACKING', 'STAGE', 'STAGES', 'TRAY',
    'TRAYS', 'SECTION', 'NORM', 'NORMALIZE', 'PETRO', 'TRANSPORT', 'FLPO',
    'CETA', 'DEFAULT', 'SYSTEM', 'SIMPLE', 'TEST', 'KETTLE', 'THERMOSIPHON',
    'BAFFLE', 'MIX', 'MIXED', 'BUBBLE', 'BUBB', 'PART', 'TFIX', 'VALUE',
    'ATOL', 'MAXI', 'MINI', 'EST2', 'ASENTERED', 'NATURAL', 'TRIALS',
    'RECYCLE', 'ALL', 'NONE', 'ENGLISH', 'SI', 'METRIC', 'PROJECT',
    'PROBLEM', 'USER', 'DATE', 'CASE', 'NEWFILE', 'PROFILE', 'INPUT',
    'MBALANCE', 'SEQMAP', 'PROPTABLE', 'RECOVERY', 'SUMMARY', 'TLOADING',
    'HTOTAL', 'LFRAC', 'VFRAC', 'SFRACTION', 'FWFRAC', 'CRATE', 'LRATE',
    'ARATE', 'SRATE', 'LIQUID', 'VAPOR', 'VAPOUR', 'DENSITY', 'SPGR', 'API',
    'VISC', 'VISCOSITY', 'CP', 'CV', 'TCOND', 'SURF', 'SURFACE', 'MW',
    'ZFACTOR', 'CPRATIO', 'TC', 'PC', 'CPCT', 'CFRAC', 'GV', 'ENTHALPY',
    'ENTROPY', 'HTEMP', 'CTEMP', 'HFLOW', 'CFLOW', 'HOTSIDE', 'COLDSIDE',
    'POLY', 'POUT', 'PIN', 'ENRATIO', 'RATIO', 'CONFIG', 'CONFIGURATION',
    'MEFF', 'PRATIO', 'WTOL', 'PDESIGN', 'COOLER', 'ACTEMP', 'ISOTHERMAL',
    'ADIABATIC', 'DPTO', 'BPTO', 'MITA', 'HLEAK', 'TSAME', 'TDUTY',
    'NUMBER', 'CELL', 'TCELL', 'METHODS', 'ANGLE', 'PSUBMERGED', 'RLIQUID',
    'RCAKE', 'RHEIGHT', 'OVERFLOW', 'UNDERFLOW', 'FILTRATE', 'CAKE',
    'LRATIO', 'WRATIO', 'VOLUME', 'VMAX', 'DPIN', 'TOUT', 'TSTR', 'TIN',
    'LENGTH', 'DIAMETER', 'FRICTION', 'FLOWEFF', 'TAMBIENT', 'DPMAX',
    'KFACTOR', 'VAVG', 'RROUGHNESS', 'AROUGH', 'CALCULATION', 'ASME', 'GPSA',
    'PRSWITCH', 'COPT', 'SINGLE', 'MULT', 'REFRPM', 'HBASIS', 'ENERGY',
    'XOPTION', 'FT', 'FTOL', 'DAMP', 'ERRINC', 'CUTOFF', 'IO', 'ENHANCEDIO',
    'FREEWATER', 'SIMSTOP', 'SEPARATE', 'NOTSEPARATE', 'TSEPARATE',
    'TNOTSEPARATE', 'SUPERCEDE', 'CESTIMATE', 'LIQU', 'VAPO', 'LFEST',
    'VFEST', 'RTEST', 'CEST', 'POINTS', 'SRXSTR', 'SMR', 'SWR', 'SHIFT',
    'SPASS', 'TPASS', 'SGVR', 'EQUR', 'DEWWATER', 'RESULT', 'CONFIGURE',
    'TSIZE', 'CONSTANT', 'TEFF', 'CEFF', 'EFACTOR', 'ISOT', 'ADIA', 'ISO', 'ISEN', 'BUBL',
    'DEW', 'TEMP', 'TEMPERATURE', 'PRES', 'PRESSURE', 'RATE', 'DUTY', 'DP',
    'DELP', 'DT', 'DTBB', 'DTAD', 'FACTOR', 'PHASE', 'TYPE', 'MODEL',
    'NSTAGE', 'COND', 'CONDENSER', 'REB', 'REBOILER', 'REFLUX', 'HOT',
    'COLD', 'PROCEDURE', 'RETURN', 'CALL', 'REAL', 'INTEGER', 'IF', 'THEN',
    'ELSE', 'ELSEIF', 'ENDIF', 'FOVHD', 'FBTMS', 'FPROD', 'ROVHD', 'RBTMS',
    'RPROD', 'XOVHD', 'XBTMS', 'XPROD', 'COVHD', 'CBTMS', 'CPROD'
]);

export class Parser {
    private tokens: Token[];
    private position: number = 0;
    private currentLine: number = 1;

    constructor(tokens: Token[]) {
        this.tokens = tokens;
    }

    /**
     * Parse the entire token stream into a Program AST node
     */
    public parse(): ProgramNode {
        const sections: SectionNode[] = [];

        // Skip initial comments and newlines
        this.skipWhitespaceAndComments();

        let loopGuard = 0;
        const maxIterations = this.tokens.length * 2; // Allow 2 iterations per token
        
        while (!this.isAtEnd()) {
            const beforePos = this.position;
            
            if (++loopGuard > maxIterations) {
                const token = this.current();
                throw new Error(`Parser infinite loop detected at position ${this.position}/${this.tokens.length}, token: ${token.type} "${token.value}" on line ${token.line}`);
            }
            
            const section = this.parseSection();
            if (section) {
                sections.push(section);
            }
            this.skipWhitespaceAndComments();
            
            // Safety: if position didn't advance, force skip to prevent infinite loop
            if (this.position === beforePos && !this.isAtEnd()) {
                this.advance();
                this.skipWhitespaceAndComments();
            }
        }

        return {
            type: 'Program',
            startLine: 1,
            endLine: this.currentLine,
            sections
        };
    }

    /**
     * Parse a section (COMPONENT DATA, STREAM DATA, UNIT OPERATIONS, etc.)
     */
    private parseSection(): SectionNode | null {
        const startLine = this.getCurrentLine();
        let sectionType: SectionType = 'OTHER';
        const statements: StatementNode[] = [];

        // Detect section type
        if (this.check(TokenType.COMPONENT) && this.checkNext(TokenType.DATA)) {
            sectionType = 'COMPONENT_DATA';
            this.advance(); // COMPONENT
            this.advance(); // DATA
            this.consumeNewlines();

            // Parse component statements until next section
            while (!this.isAtEnd() && !this.isNextSection()) {
                const beforePos = this.position;
                const stmt = this.parseComponentStatement();
                if (stmt) statements.push(stmt);
                this.skipWhitespaceAndComments();
                
                // Safety: prevent infinite loop
                if (this.position === beforePos && !this.isAtEnd()) {
                    this.advanceLine();
                }
            }
        } else if (this.check(TokenType.STREAM) && this.checkNext(TokenType.DATA)) {
            sectionType = 'STREAM_DATA';
            this.advance(); // STREAM
            this.advance(); // DATA
            this.consumeNewlines();

            while (!this.isAtEnd() && !this.isNextSection()) {
                const beforePos = this.position;
                const stmt = this.parseStreamStatement();
                if (stmt) statements.push(stmt);
                this.skipWhitespaceAndComments();
                
                // Safety: prevent infinite loop
                if (this.position === beforePos && !this.isAtEnd()) {
                    this.advanceLine();
                }
            }
        } else if (this.check(TokenType.THERMODYNAMIC) && this.checkNext(TokenType.DATA)) {
            sectionType = 'THERMODYNAMIC_DATA';
            this.advance(); // THERMODYNAMIC
            this.advance(); // DATA
            this.consumeNewlines();

            while (!this.isAtEnd() && !this.isNextSection()) {
                const beforePos = this.position;
                const stmt = this.parseThermodynamicStatement();
                if (stmt) statements.push(stmt);
                this.skipWhitespaceAndComments();
                
                // Safety: prevent infinite loop
                if (this.position === beforePos && !this.isAtEnd()) {
                    this.advanceLine();
                }
            }
        } else if (this.isUnitOperationsHeader()) {
            sectionType = 'UNIT_OPERATIONS';
            this.advance(); // UNIT
            this.advance(); // OPERATIONS
            this.consumeNewlines();

            while (!this.isAtEnd() && !this.isNextSection()) {
                const beforePos = this.position;
                const stmt = this.parseUnitOperation();
                if (stmt) statements.push(stmt);
                this.skipWhitespaceAndComments();
                
                // Safety: if position didn't advance, force advance to prevent infinite loop
                if (this.position === beforePos && !this.isAtEnd()) {
                    this.advanceLine();
                }
            }
        } else if (this.check(TokenType.PRINT)) {
            sectionType = 'PRINT';
            const stmt = this.parsePrintStatement();
            if (stmt) statements.push(stmt);
            this.consumeNewlines();
        } else {
            // Unknown section, skip line
            this.advanceLine();
            return null;
        }

        return {
            type: 'Section',
            startLine,
            endLine: this.getCurrentLine(),
            sectionType,
            statements
        };
    }

    /**
     * Parse a unit operation (FLASH, COLUMN, etc.)
     */
    private parseUnitOperation(): UnitOperationNode | null {
        const startLine = this.getCurrentLine();
        const unitType = this.current();

        if (!this.isUnitOperationType(unitType.type)) {
            return null;
        }

        const statementType = unitType.value.toUpperCase();
        this.advance(); // Unit operation keyword

        let uid: IdentifierNode | undefined;
        const parameters: ParameterNode[] = [];
        const feedStreams: StreamReferenceNode[] = [];
        const productStreams: StreamReferenceNode[] = [];

        // Parse rest of line and continuations
        let unitLoopGuard = 0;
        while (!this.isAtEnd()) {
            if (++unitLoopGuard > 1000) {
                const token = this.current();
                throw new Error(`Infinite loop in parseUnitOperation at position ${this.position}, token: ${token.type} "${token.value}"`);
            }
            
            const beforePos = this.position;
            const currentToken = this.current();
            
            // Handle continuation
            if (this.check(TokenType.CONTINUATION)) {
                this.advance();
                // A trailing comment sits between the marker and the newline:
                //     RATE(W)=100,   & $ BL conditions
                //                    COMP(M)=...
                while (this.check(TokenType.COMMENT)) this.advance();
                this.consumeNewlines();
                while (this.check(TokenType.COMMENT)) this.advance();
                continue;
            }

            // End of this unit operation if we hit a NEWLINE and the next line isn't a continuation
            if (this.check(TokenType.NEWLINE)) {
                this.advance(); // Skip NEWLINE
                
                // Check if the next line continues this unit operation
                if (this.isAtEnd()) {
                    break;
                }
                if (this.check(TokenType.FEED) ||
                    this.check(TokenType.PROD) ||
                    this.check(TokenType.PRODUCT) ||
                    this.isProductStatementKeyword() ||
                    this.isUnitSubStatementKeyword()) {
                    continue;
                } else {
                    // Not a continuation, we're done with this unit operation
                    break;
                }
            }

            // UID value (supports both UID=F-1 and UID F-1)
            if (this.check(TokenType.UID)) {
                this.advance();
                if (this.check(TokenType.EQUALS)) {
                    this.advance();
                    uid = this.parseIdentifier();
                } else if (this.check(TokenType.IDENTIFIER)) {
                    // Handle UID value format (no equals sign)
                    uid = this.parseIdentifier();
                }
            }
            // NAME=... is free text and must not be read as a stream list
            else if (this.check(TokenType.NAME)) {
                this.advance();
                if (this.check(TokenType.EQUALS)) {
                    this.advance();
                }
                // Consume the description up to the next comma or end of line.
                while (!this.isAtEnd() &&
                       !this.check(TokenType.COMMA) &&
                       !this.check(TokenType.NEWLINE) &&
                       !this.check(TokenType.CONTINUATION)) {
                    this.advance();
                }
            }
            // FEED stream1, stream2, ... (may span continuation lines)
            else if (this.check(TokenType.FEED)) {
                this.advance();
                do {
                    const stream = this.parseStreamReference();
                    if (stream) feedStreams.push(stream);
                } while (this.consumeStreamListSeparator());
            }
            // PROD stream1, stream2 (may span continuation lines)
            else if (this.check(TokenType.PROD) || this.check(TokenType.PRODUCT)) {
                this.advance();
                do {
                    // `PRODUCT OVHD(W)=SOVD, BTMS=SBOT` — the product statement
                    // keyword follows PRODUCT rather than starting the line.
                    if (this.isProductStatementKeyword()) {
                        this.advance();
                        this.consumeBasisQualifier();
                        this.consume(TokenType.EQUALS);
                    }
                    const stream = this.parseStreamReference();
                    if (stream) productStreams.push(stream);
                } while (this.consumeStreamListSeparator());
            }
            // OVHD / BTMS / LDRAW / VDRAW are product streams too
            else if (this.isProductStatementKeyword()) {
                this.advance();
                this.consumeBasisQualifier();
                // `OVHD(W) =SOVD` — the `=` may follow the qualifier.
                this.consume(TokenType.EQUALS);
                do {
                    const stream = this.parseStreamReference();
                    if (stream) productStreams.push(stream);
                } while (this.consumeStreamListSeparator());
            }
            // Heat-exchanger side statements:
            //     HOT  FEED=HHPL M=HFXO
            //     COLD FEED=FPOU M=FHXO
            // `FEED=` is the side inlet and `M=` is the side outlet.
            else if (this.isHxSideStatement()) {
                this.advance(); // HOT / COLD
                while (this.isHxSideKey() && this.checkNext(TokenType.EQUALS)) {
                    const key = this.current().value.toUpperCase();
                    this.advance(); // key
                    this.advance(); // '='
                    const stream = this.parseStreamReference();
                    if (stream) {
                        if (key === 'FEED') feedStreams.push(stream);
                        else if (key === 'M' || key === 'V' || key === 'L') productStreams.push(stream);
                    }
                    this.consume(TokenType.COMMA);
                }
            }
            // Parameter=value
            else {
                const param = this.parseParameter();
                if (param) parameters.push(param);
            }

            // Skip comma
            this.consume(TokenType.COMMA);
            
            // Safety: if position didn't advance, force skip to prevent infinite loop
            if (this.position === beforePos && !this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
                this.advance(); // Force advance
            }
        }

        return {
            type: 'UnitOperation',
            statementType,
            startLine,
            endLine: this.getCurrentLine(),
            uid,
            parameters,
            feedStreams,
            productStreams
        };
    }

    /**
     * Parse a component data statement (LIBID, NAME, BANK)
     */
    private parseComponentStatement(): ComponentDataNode | null {
        const startLine = this.getCurrentLine();
        let statementType: 'LIBID' | 'NAME' | 'BANK';

        if (this.check(TokenType.LIBID)) {
            statementType = 'LIBID';
        } else if (this.check(TokenType.NAME)) {
            statementType = 'NAME';
        } else if (this.check(TokenType.BANK)) {
            statementType = 'BANK';
        } else {
            this.advanceLine();
            return null;
        }

        this.advance(); // Keyword

        const components: ComponentNode[] = [];

        // `LIBID 1,H2O/2,H2` — the leading number is the first component's
        // library ID, not a header, so it is parsed as part of the list.

        // Parse components separated by commas.
        //
        // The list ends at `BANK=`, which is a separate statement that often
        // sits on the same line:
        //
        //   LIBID 1,H2O/2,H2/.../29,NC20, &
        //         BANK=SIMSCI,PROCESS,SHLB=NONE
        while (!this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
            if (this.check(TokenType.CONTINUATION)) {
                this.advance();
                // A trailing comment sits between the marker and the newline:
                //     RATE(W)=100,   & $ BL conditions
                //                    COMP(M)=...
                while (this.check(TokenType.COMMENT)) this.advance();
                this.consumeNewlines();
                while (this.check(TokenType.COMMENT)) this.advance();
                continue;
            }

            // `BANK=` terminates the component list.
            if (this.check(TokenType.BANK)) break;

            const component = this.parseComponent();
            if (component) components.push(component);

            // A comma separates components, but the list may also continue
            // straight into a continuation marker or a slash:
            //     .../10,NC4/&
            //         11,IC5/12,NC5/...
            if (this.consume(TokenType.COMMA)) continue;
            if (this.consume(TokenType.SLASH)) continue;
            if (this.check(TokenType.CONTINUATION)) continue;
            break;
        }

        this.consumeNewlines();

        return {
            type: 'ComponentData',
            statementType,
            startLine,
            endLine: this.getCurrentLine(),
            components
        };
    }

    /**
     * Parse a component.
     *
     * PRO/II writes the list as `libid,NAME/libid,NAME/...`, so a component
     * can appear in three shapes:
     *
     *   1,H2O      libid then name, comma separated
     *   H2O/2      name then libid, slash separated
     *   NC4        name only (the libid belongs to the next entry)
     */
    private parseComponent(): ComponentNode | null {
        const startLine = this.getCurrentLine();

        if (this.check(TokenType.NUMBER)) {
            // `1,H2O` — libid, then the name after a comma.
            const libid = this.parseNumber();

            if (this.consume(TokenType.SLASH)) {
                const identifier = this.current().value;
                this.advance();
                return {
                    type: 'Component',
                    startLine,
                    endLine: this.getCurrentLine(),
                    identifier,
                    libid
                };
            }

            if (this.consume(TokenType.COMMA) && this.check(TokenType.IDENTIFIER)) {
                const identifier = this.current().value;
                this.advance();
                return {
                    type: 'Component',
                    startLine,
                    endLine: this.getCurrentLine(),
                    identifier,
                    libid
                };
            }

            return {
                type: 'Component',
                startLine,
                endLine: this.getCurrentLine(),
                identifier: '',
                libid
            };
        } else if (this.check(TokenType.IDENTIFIER)) {
            // Component name
            const identifier = this.current().value;
            this.advance();

            // Check for /libid
            let libid: NumberNode | undefined;
            if (this.consume(TokenType.SLASH) && this.check(TokenType.NUMBER)) {
                libid = this.parseNumber();
            }

            return {
                type: 'Component',
                startLine,
                endLine: this.getCurrentLine(),
                identifier,
                libid
            };
        }

        return null;
    }

    /**
     * Parse a stream data statement.
     *
     * Handles the property statements that name a stream:
     *
     *   PROP STRM=FOSF, TEMP=55, PRES=16.5
     *   PROPERTY STRM=UCOF, TEMP=60
     *   TBP STRM=FOSF, DATA=0.5, 135
     *   SPGR STRM=FOSF, AVERAGE=0.847
     *   MW STRM=UCOF, AVERAGE=874
     *   LIGHTEND STRM=UCOF, RATE(W)=550E-4
     *
     * `READ`, `OUTPUT` and `FORMAT` carry no stream properties and are skipped.
     */
    private parseStreamStatement(): StreamDataNode | null {
        const startLine = this.getCurrentLine();
        let statementType: 'PROP' | 'COMP';
        // Handle two formats:
        // Format 1: S1 PROP(IN)  - stream name first
        // Format 2: PROP DATA = S1, ... - old format
        
        if (this.check(TokenType.IDENTIFIER)) {
            // Format: S1 PROP(IN)
            const streamName = this.parseIdentifier();

            // `D86 STRM=S1, DATA= ...` — a curve keyword is not a stream name,
            // so the identifier just consumed is the statement keyword.
            if (LIST_KEYWORDS.has(streamName.name.toUpperCase())) {
                const keyword = streamName.name.toUpperCase();
                if (this.check(TokenType.LPAREN)) {
                    this.advance();
                    while (!this.isAtEnd() && !this.check(TokenType.RPAREN)) this.advance();
                    if (this.check(TokenType.RPAREN)) this.advance();
                }

                if (this.check(TokenType.IDENTIFIER) && String(this.current().value).toUpperCase() === 'STRM') {
                    this.advance();
                }
                this.consume(TokenType.EQUALS);
                const curveStream = this.parseIdentifier();
                this.consume(TokenType.COMMA);

                const parameters: ParameterNode[] = [];
                if (this.listFollows()) {
                    const data = this.parseCurveData(keyword, startLine);
                    if (data) parameters.push(data);
                    for (const option of this.parseCurveOptions()) parameters.push(option);
                }

                this.consumeNewlines();

                return {
                    type: 'StreamData',
                    statementType: 'PROP',
                    keyword,
                    startLine,
                    endLine: this.getCurrentLine(),
                    streamName: curveStream,
                    dataType: '',
                    parameters
                };
            }

            if (this.check(TokenType.PROP)) {
                statementType = 'PROP';
                this.advance();
            } else if (this.check(TokenType.COMP)) {
                statementType = 'COMP';
                this.advance();
            } else {
                this.advanceLine();
                return null;
            }            
            const parameters: ParameterNode[] = [];
            
            // Parse any parenthesized content like PROP(IN)
            if (this.check(TokenType.LPAREN)) {
                this.advance();
                while (!this.isAtEnd() && !this.check(TokenType.RPAREN)) {
                    this.advance();
                }
                if (this.check(TokenType.RPAREN)) {
                    this.advance();
                }
            }
            
            // Parse any trailing parameters
            while (!this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
                if (this.check(TokenType.CONTINUATION)) {
                    this.advance();
                    this.consumeNewlines();
                    continue;
                }
                const param = this.parseParameter();
                if (param) parameters.push(param);
                if (!this.consume(TokenType.COMMA)) break;
            }
            
            this.consumeNewlines();
            
            return {
                type: 'StreamData',
                statementType,
                startLine,
                endLine: this.getCurrentLine(),
                streamName,
                dataType: '',
                parameters
            };
        } else if (this.check(TokenType.PROP) ||
                   this.check(TokenType.PROPERTY) ||
                   this.check(TokenType.TBP) ||
                   this.check(TokenType.SPGR) ||
                   this.check(TokenType.MW) ||
                   this.check(TokenType.LIGHTEND) ||
                   this.isCurveKeyword()) {
            // Format: PROP STRM=S1, ... or PROP DATA = S1, ...
            statementType = 'PROP';
            const keyword = this.current().value.toUpperCase();
            this.advance();
            
            let dataType = '';
            if (this.check(TokenType.DATA)) {
                dataType = 'DATA';
                this.advance();
            } else if (this.check(TokenType.RATE)) {
                dataType = 'RATE';
                this.advance();
            }
            
            // `PROP STRM=FOSF` names the stream after STRM=, not the keyword.
            if (this.check(TokenType.IDENTIFIER) && this.current().value.toUpperCase() === 'STRM') {
                this.advance();
            }
            
            this.consume(TokenType.EQUALS);
            const streamName = this.parseIdentifier();
            this.consume(TokenType.COMMA);

            // Curve-producing statements carry a bare `pct, value` list:
            //   TBP  STRM=UCOF, DATA= 0.5, 495 / 5, 542 / 10, 566 / ...
            //   D86  STRM=S1,   DATA= 10, 120 / 50, 200 / 90, 300
            // The manual (p. 133) writes it as
            //   TBP or DATA= pct, value / pct, value / ..., D1160
            //                                       {TEMP= C, STREAM=sid}
            //                                       {PRESSURE(MMHG)= 760.0}
            if (LIST_KEYWORDS.has(keyword) && this.listFollows()) {
                const parameters: ParameterNode[] = [];
                const data = this.parseCurveData(keyword, startLine);
                if (data) parameters.push(data);
                for (const option of this.parseCurveOptions()) parameters.push(option);

                this.consumeNewlines();

                return {
                    type: 'StreamData',
                    statementType,
                    keyword,
                    startLine,
                    endLine: this.getCurrentLine(),
                    streamName,
                    dataType,
                    parameters
                };
            }

            const parameters: ParameterNode[] = [];
            while (!this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
                if (this.check(TokenType.CONTINUATION)) {
                    this.advance();
                    // A trailing comment sits between the marker and the newline:
                    //     RATE(W)=100,   & $ BL conditions
                    //                    COMP(M)=...
                    while (this.check(TokenType.COMMENT)) this.advance();
                    this.consumeNewlines();
                    while (this.check(TokenType.COMMENT)) this.advance();
                    continue;
                }
                const param = this.parseParameter();
                if (param) parameters.push(param);
                else break;
                this.skipTrailerFlags();
                if (this.consume(TokenType.COMMA)) continue;
                if (this.check(TokenType.CONTINUATION)) continue;
                if (this.canStartParameter()) continue;
                break;
            }
            
            this.consumeNewlines();
            
            return {
                type: 'StreamData',
                statementType,
                keyword,
                startLine,
                endLine: this.getCurrentLine(),
                streamName,
                dataType,
                parameters
            };
        } else if (this.check(TokenType.COMP)) {
            // `COMP(M)=` / `COMP(WT)=` are composition parameters belonging to
            // the preceding statement, not a new stream-data statement.
            if (this.checkNext(TokenType.LPAREN)) {
                this.advanceLine();
                return null;
            }

            // Format: COMP STRM=S1, ... or COMP DATA = S1, ...
            statementType = 'COMP';
            this.advance();
            
            let dataType = '';
            if (this.check(TokenType.DATA)) {
                dataType = 'DATA';
                this.advance();
            }
            
            // `COMP STRM=FOSF` names the stream after STRM=, not the keyword.
            if (this.check(TokenType.IDENTIFIER) && this.current().value.toUpperCase() === 'STRM') {
                this.advance();
            }
            
            this.consume(TokenType.EQUALS);

            // `COMP= &` continues on the next line; there is no stream name
            // here, so the values belong to the preceding statement.
            if (this.check(TokenType.CONTINUATION) || this.check(TokenType.NEWLINE) || this.isAtEnd()) {
                this.advanceLine();
                return null;
            }

            // `COMP= 1, 0.4963 / 2, 0.4808 / ...` — a bare composition list
            // with no stream name. The manual (p. 525) writes it as
            // `COMP(M)= 1, value / 2, value / ..., NORMALIZE`.
            if (this.check(TokenType.NUMBER)) {
                const parameters: ParameterNode[] = [];
                const value = this.parseCompositionList();
                if (value) {
                    parameters.push({
                        type: 'Parameter',
                        startLine,
                        endLine: this.getCurrentLine(),
                        name: { type: 'Identifier', startLine, endLine: startLine, name: 'COMP' },
                        value
                    });
                }
                this.consumeNewlines();
                return {
                    type: 'StreamData',
                    statementType,
                    keyword: 'COMP',
                    startLine,
                    endLine: this.getCurrentLine(),
                    streamName: { type: 'Identifier', startLine, endLine: startLine, name: '' },
                    dataType,
                    parameters
                };
            }

            const streamName = this.parseIdentifier();
            this.consume(TokenType.COMMA);
            
            const parameters: ParameterNode[] = [];
            while (!this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
                if (this.check(TokenType.CONTINUATION)) {
                    this.advance();
                    this.consumeNewlines();
                    continue;
                }
                const param = this.parseParameter();
                if (param) parameters.push(param);
                if (this.consume(TokenType.COMMA)) continue;
                if (this.canStartParameter()) continue;
                break;
            }
            
            this.consumeNewlines();
            
            return {
                type: 'StreamData',
                statementType,
                startLine,
                endLine: this.getCurrentLine(),
                streamName,
                dataType,
                parameters
            };
        } else {
            this.advanceLine();
            return null;
        }
    }

    /**
     * Parse a thermodynamic data statement
     */
    private parseThermodynamicStatement(): ThermodynamicDataNode | null {
        const startLine = this.getCurrentLine();
        let statementType: 'METHOD' | 'SET';
        let method: string | undefined;

        if (this.check(TokenType.METHOD)) {
            statementType = 'METHOD';
            this.advance();
        } else if (this.check(TokenType.SET)) {
            statementType = 'SET';
            this.advance();
        } else {
            this.advanceLine();
            return null;
        }

        // Check for method type (SRK, PR, NRTL)
        if (this.check(TokenType.SRK) || this.check(TokenType.PR) || this.check(TokenType.NRTL)) {
            method = this.current().value.toUpperCase();
            this.advance();
        }

        const parameters: ParameterNode[] = [];

        while (!this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
            if (this.check(TokenType.CONTINUATION)) {
                this.advance();
                // A trailing comment sits between the marker and the newline:
                //     RATE(W)=100,   & $ BL conditions
                //                    COMP(M)=...
                while (this.check(TokenType.COMMENT)) this.advance();
                this.consumeNewlines();
                while (this.check(TokenType.COMMENT)) this.advance();
                continue;
            }

            const param = this.parseParameter();
            if (param) parameters.push(param);

            // A comma normally separates parameters, but two assignments may
            // simply abut:
            //     RATE(W)=1E-6 COMP(M)=1,100      $ NNF
            this.skipTrailerFlags();
            if (this.consume(TokenType.COMMA)) continue;
            if (this.canStartParameter()) continue;
            break;
        }

        this.consumeNewlines();

        return {
            type: 'ThermodynamicData',
            statementType,
            startLine,
            endLine: this.getCurrentLine(),
            method,
            parameters
        };
    }

    /**
     * Parse a print statement
     */
    private parsePrintStatement(): PrintStatementNode | null {
        const startLine = this.getCurrentLine();

        if (!this.check(TokenType.PRINT)) {
            return null;
        }

        this.advance(); // PRINT

        const parameters: ParameterNode[] = [];

        while (!this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
            const param = this.parseParameter();
            if (param) parameters.push(param);

            if (!this.consume(TokenType.COMMA)) break;
        }

        this.consumeNewlines();

        return {
            type: 'PrintStatement',
            statementType: 'PRINT',
            startLine,
            endLine: this.getCurrentLine(),
            parameters
        };
    }

    /**
     * Parse a parameter (NAME=VALUE)
     *
     * PRO/II allows a basis qualifier between the name and the `=`:
     *
     *   RATE(W)=100        mass rate
     *   RATE(W,TM/D)=100   mass rate in tonnes per day
     *   COMP(M)=1,100      molar composition
     *   PRES(BAR)=16.5     pressure in bar
     *
     * The qualifier is recorded on the parameter so callers can tell a mass
     * rate from a molar one.
     */
    private parseParameter(): ParameterNode | null {
        const startLine = this.getCurrentLine();

        if (!this.check(TokenType.IDENTIFIER) &&
            !this.isParameterKeyword(this.current().type) &&
            !this.check(TokenType.STREAM)) {
            return null;
        }

        const name = this.parseIdentifier();

        // Optional basis qualifier: `(W)`, `(W,TM/D)`, `(M)`.
        let qualifier: string | undefined;
        if (this.check(TokenType.LPAREN)) {
            qualifier = this.consumeParameterQualifier();
        }

        if (!this.consume(TokenType.EQUALS)) {
            return null;
        }

        const value = this.parseValue();

        return {
            type: 'Parameter',
            startLine,
            endLine: this.getCurrentLine(),
            name,
            value,
            qualifier
        };
    }

    /**
     * True when a bare `pct, value` list follows, rather than a `TEMP=` style
     * option:
     *
     *   TBP      STRM=UCOF, DATA= 0.5, 495 / 5, 542
     *   LIGHTEND STRM=UCOF, COMPOSITION(WT)= 1, 100 / 2, 50
     *   TBP      STRM=S1,   TEMP=C
     */
    private listFollows(): boolean {
        if (this.check(TokenType.NUMBER)) return true;
        if (this.check(TokenType.CONTINUATION)) return true;
        // The entry name may not have been consumed yet: `DATA=`, `SPGR=`,
        // `COMPOSITION(WT)=`.
        if (this.check(TokenType.DATA)) return true;
        if (this.check(TokenType.IDENTIFIER) && this.peek()?.type === TokenType.EQUALS) return true;
        if (this.check(TokenType.IDENTIFIER) && this.peek()?.type === TokenType.LPAREN) return true;
        return false;
    }

    /**
     * Parse a metered list into a single parameter whose value is a flat
     * `index, value` sequence.
     *
     *   DATA= 0.5, 495 / 5, 542 / 10, 566
     *   COMPOSITION(WT)= 1, 100 / 2, 50
     *
     * The manual (p. 133) writes curve points as `pct, value / pct, value`
     * and light ends as `i, value / i, value`.
     */
    private parseCurveData(keyword: string, startLine: number): ParameterNode | null {
        // The written entry name may already have been consumed, and may be
        // `DATA` or `COMPOSITION`, with an optional basis qualifier.
        let entryName = 'DATA';
        let qualifier: string | undefined;

        if (this.check(TokenType.DATA)) {
            this.advance();
            if (this.check(TokenType.LPAREN)) qualifier = this.consumeParameterQualifier();
            if (!this.consume(TokenType.EQUALS)) return null;
        } else if (this.check(TokenType.IDENTIFIER)) {
            const written = String(this.current().value || '').toUpperCase();
            const next = this.peek();
            const isEntry = next !== null && (
                next.type === TokenType.LPAREN || next.type === TokenType.EQUALS
            );
            if (isEntry && LIST_ENTRY_NAMES.has(written)) {
                entryName = written;
                this.advance();
                if (this.check(TokenType.LPAREN)) qualifier = this.consumeParameterQualifier();
                if (!this.consume(TokenType.EQUALS)) return null;
            }
        }

        this.skipContinuations();

        const values: ValueNode[] = [];
        let guard = 0;

        while (!this.isAtEnd() && ++guard < 20000) {
            while (this.check(TokenType.COMMENT)) this.advance();

            if (this.check(TokenType.CONTINUATION)) {
                this.advance();
                while (this.check(TokenType.COMMENT)) this.advance();
                this.consumeNewlines();
                continue;
            }

            if (this.check(TokenType.NEWLINE)) break;

            if (this.check(TokenType.COMMA) || this.check(TokenType.SLASH)) {
                this.advance();
                continue;
            }

            if (this.check(TokenType.NUMBER)) {
                values.push(this.parseNumber());
                continue;
            }

            // A curve type such as `D1160` after a comma ends the data list and
            // is picked up as an option, together with anything after it:
            //   DATA= 10, 120 / 90, 300, D1160, TEMP=C
            if (this.check(TokenType.IDENTIFIER) &&
                CURVE_TYPE_NAMES.has(String(this.current().value || '').toUpperCase())) {
                break;
            }

            // A named option ends the data list too:
            //   MW DATA= 10, 120 / 90, 300, AVERAGE=180
            if (this.canStartParameter()) break;

            // A curve option such as `TEMP=C` ends the data list.
            break;
        }

        if (values.length === 0) return null;

        return {
            type: 'Parameter',
            startLine,
            endLine: this.getCurrentLine(),
            name: { type: 'Identifier', startLine, endLine: startLine, name: entryName },
            value: {
                type: 'List',
                startLine,
                endLine: this.getCurrentLine(),
                values,
                separator: '/'
            },
            qualifier
        };
    }

    /**
     * Parse the options that follow a distillation curve.
     *
     * Per the manual (p. 133):
     *   ..., D1160 {TEMP= K or C or R or F, STREAM=sid}, {PRESSURE(MMHG)= 760.0}
     */
    private parseCurveOptions(): ParameterNode[] {
        const options: ParameterNode[] = [];

        let guard = 0;
        while (!this.isAtEnd() && ++guard < 200) {
            while (this.check(TokenType.COMMENT)) this.advance();

            if (this.check(TokenType.CONTINUATION)) {
                this.advance();
                while (this.check(TokenType.COMMENT)) this.advance();
                this.consumeNewlines();
                continue;
            }

            if (this.check(TokenType.NEWLINE)) break;

            if (this.check(TokenType.COMMA) || this.check(TokenType.SLASH)) {
                this.advance();
                continue;
            }

            if (this.canStartParameter()) {
                const param = this.parseParameter();
                if (param) options.push(param);
                continue;
            }

            // A bare identifier after the data is a curve type such as
            // `D1160` or `D86`.
            // A bare identifier after the data is a keyword option such as
            // `D1160` or `SPGR`.
            if (this.check(TokenType.IDENTIFIER) || this.check(TokenType.DATA) ||
                this.check(TokenType.SPGR) || this.check(TokenType.STREAM) ||
                this.check(TokenType.TYPE)) {
                const startLine = this.getCurrentLine();
                const name = this.parseIdentifier();
                options.push({
                    type: 'Parameter',
                    startLine,
                    endLine: this.getCurrentLine(),
                    name,
                    value: name
                });
                continue;
            }

            break;
        }

        return options;
    }

    /**
     * Consume a parenthesised basis qualifier and return its text.
     *
     * `(W,TM/D)` → `W,TM/D`
     */
    private consumeParameterQualifier(): string | undefined {
        if (!this.check(TokenType.LPAREN)) return undefined;

        this.advance(); // '('
        const parts: string[] = [];

        let guard = 0;
        while (!this.isAtEnd() && !this.check(TokenType.RPAREN) && ++guard < 50) {
            parts.push(this.current().value);
            this.advance();
        }
        if (this.check(TokenType.RPAREN)) this.advance();

        return parts.join('');
    }

    /**
     * Parse a bare composition list.
     *
     * The manual (p. 525) writes stream composition as:
     *
     *   COMP(M)= 1, 0.4963 / 2, 0.4808 / 3, 0.029 / 4, 0.0001, NORMALIZE
     *
     * Index/value pairs separated by `/`, optionally ending in `NORMALIZE`.
     * The list may continue across `&` lines.
     */
    private parseCompositionList(): ListNode | null {
        const startLine = this.getCurrentLine();
        const values: ValueNode[] = [];

        let guard = 0;
        while (!this.isAtEnd() && ++guard < 5000) {
            if (this.check(TokenType.CONTINUATION)) {
                this.advance();
                while (this.check(TokenType.COMMENT)) this.advance();
                this.consumeNewlines();
                while (this.check(TokenType.COMMENT)) this.advance();
                continue;
            }

            if (this.check(TokenType.NEWLINE)) break;

            if (this.check(TokenType.NUMBER)) {
                values.push(this.parseNumber());
            } else if (this.check(TokenType.IDENTIFIER)) {
                // `NORMALIZE` and similar trailing flags.
                values.push(this.parseIdentifier());
            } else {
                break;
            }

            // `/` separates pairs; `,` separates index from value.
            if (this.consume(TokenType.SLASH)) continue;
            if (this.consume(TokenType.COMMA)) continue;
            break;
        }

        if (values.length === 0) return null;

        return {
            type: 'List',
            startLine,
            endLine: this.getCurrentLine(),
            values,
            separator: '/'
        };
    }

    /**
     * Parse a value (number, identifier, string, or list)
     */
    private parseValue(): ValueNode {
        // The value itself may sit on the next line:
        //     PROP STRM=RGCI, TEMP=56.7, PRES=44, &
        //          COMP= &
        //          1, 5.9E-02 / 2, 13.2 / ...
        // Without crossing the marker the value would be the `&` token.
        this.skipContinuations();

        // Check for list (comma or slash separated)
        if (this.isListStart()) {
            return this.parseList();
        }

        // Single value
        if (this.check(TokenType.NUMBER)) {
            return this.parseNumber();
        } else if (this.check(TokenType.STRING)) {
            return this.parseString();
        } else {
            return this.parseIdentifier();
        }
    }

    /**
     * True when the value starting here is a genuine list.
     *
     * A single number followed by a comma is *not* a list — the comma
     * separates parameters:
     *
     *   TEMP=55, PRES=16.5     ← two parameters, not a list
     *   COMP=1,100             ← a list
     *
     * The distinction matters because a `List` value is not a `Number`, so
     * treating `TEMP=55` as a list silently discards the temperature.
     */
    private isListStart(): boolean {
        if (!this.check(TokenType.NUMBER) && !this.check(TokenType.IDENTIFIER)) {
            return false;
        }

        const next = this.peek();
        if (next === null) return false;

        // A slash always introduces a list (`1,15,1 / 17,999,1`).
        if (next.type === TokenType.SLASH) return true;

        if (next.type !== TokenType.COMMA) return false;

        // `NAME=value,` is a list only when another value follows the comma.
        // `TEMP=55, PRES=16.5` has a parameter name after it, so it is not.
        const after = this.peekAt(2);
        if (after === null) return false;

        if (after.type === TokenType.NUMBER) return true;

        // `COMP=1, NORM` — an identifier after the comma is a list element
        // only when it is not a parameter assignment and not a trailer flag
        // such as `NORM`, which closes a specification:
        //     RATE(W)=25, NORM                &
        //     COMP(M)= 2, 96.0
        if (after.type === TokenType.IDENTIFIER) {
            if (TRAILING_FLAGS.has(String(after.value || '').toUpperCase())) {
                return false;
            }
            // A qualified parameter such as `PRESSURE(MMHG)=760` is not a list
            // element, even though it looks like a bare identifier here.
            const afterNext = this.peekAt(3);
            if (afterNext?.type === TokenType.LPAREN) {
                let depth = 0;
                let offset = 3;
                let guard = 0;
                while (++guard < 100) {
                    const t = this.peekAt(offset);
                    if (t === null) break;
                    if (t.type === TokenType.LPAREN) depth++;
                    else if (t.type === TokenType.RPAREN) {
                        depth--;
                        if (depth === 0) break;
                    }
                    offset++;
                }
                return this.peekAt(offset + 1)?.type !== TokenType.EQUALS;
            }
            return afterNext === null || afterNext.type !== TokenType.EQUALS;
        }

        return false;
    }

    /**
     * Parse a list of values
     */
    private parseList(): ListNode {
        const startLine = this.getCurrentLine();
        const values: ValueNode[] = [];
        let separator: ',' | '/' = ',';

        // Parse first value
        if (this.check(TokenType.NUMBER)) {
            values.push(this.parseNumber());
        } else if (this.check(TokenType.IDENTIFIER)) {
            values.push(this.parseIdentifier());
        }

        // Determine separator
        if (this.check(TokenType.SLASH)) {
            separator = '/';
        }

        // Parse remaining values, crossing `&` continuations:
        //     COMP(M)= 1, 0.5 /& $ note
        //              2, 0.3
        let guard = 0;
        while (++guard < 5000) {
            // A separator may be followed by a continuation marker, and a
            // continuation may be followed by the next value.
            if (this.check(TokenType.CONTINUATION)) {
                this.advance();
                while (this.check(TokenType.COMMENT)) this.advance();
                this.consumeNewlines();
                while (this.check(TokenType.COMMENT)) this.advance();
                continue;
            }

            if (this.check(TokenType.COMMA) || this.check(TokenType.SLASH)) {
                this.advance(); // separator
                continue;
            }

            if (this.check(TokenType.NUMBER)) {
                values.push(this.parseNumber());
                continue;
            }
            if (this.check(TokenType.IDENTIFIER)) {
                values.push(this.parseIdentifier());
                continue;
            }

            break;
        }

        return {
            type: 'List',
            startLine,
            endLine: this.getCurrentLine(),
            values,
            separator
        };
    }

    /**
     * Parse a stream reference
     * Stream names can be identifiers or keywords (e.g., FEED, VAPOR)
     */
    private parseStreamReference(): StreamReferenceNode | null {
        const startLine = this.getCurrentLine();

        if (this.isAtEnd()) {
            return null;
        }

        let streamType: string | undefined;

        // Handle product stream selectors like M=STREAM, V=STREAM, L=STREAM, W=STREAM.
        if (this.check(TokenType.IDENTIFIER) && this.checkNext(TokenType.EQUALS)) {
            streamType = this.current().value.toUpperCase();
            this.advance(); // selector
            this.advance(); // '='
            if (this.isAtEnd()) {
                return null;
            }
        }

        if (this.check(TokenType.COMMA) || this.check(TokenType.NEWLINE) || this.check(TokenType.CONTINUATION)) {
            return null;
        }

        // Only a name can be a stream. Punctuation such as `=` (from
        // `HOT FEED=HHPL`) must never be registered as a stream name, but a
        // name that happens to collide with a lexer keyword (FEED, TEMP, ...)
        // is still a valid stream reference.
        if (this.isPunctuation(this.current().type)) {
            return null;
        }

        // A decimal number in a FEED/PROD list is a rate or fraction, not a
        // stream name (e.g. `FEED FOSL,1.0`). Integer tokens are still valid
        // stream names in PRO/II, so only decimals are rejected here.
        if (this.check(TokenType.NUMBER) && /[.eE]/.test(this.current().value)) {
            return null;
        }

        const token = this.advance();
        const streamName: IdentifierNode = {
            type: 'Identifier',
            name: token.value.toUpperCase(),
            startLine: token.line,
            endLine: token.line,
            column: token.column
        };

        return {
            type: 'StreamReference',
            startLine,
            endLine: this.getCurrentLine(),
            streamName,
            streamType
        };
    }

    /**
     * Parse a number
     */
    private parseNumber(): NumberNode {
        const token = this.current();
        const startLine = token.line;
        this.advance();

        return {
            type: 'Number',
            startLine,
            endLine: startLine,
            value: parseFloat(token.value),
            raw: token.value
        };
    }

    /**
     * Parse an identifier
     */
    private parseIdentifier(): IdentifierNode {
        const token = this.current();
        const startLine = token.line;
        this.advance();

        return {
            type: 'Identifier',
            startLine,
            endLine: startLine,
            name: token.value
        };
    }

    /**
     * Parse a string
     */
    private parseString(): StringNode {
        const token = this.current();
        const startLine = token.line;
        this.advance();

        // Remove quotes
        let value = token.value;
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }

        return {
            type: 'String',
            startLine,
            endLine: startLine,
            value
        };
    }

    // ===== Helper Methods =====

    private current(): Token {
        return this.tokens[this.position];
    }

    private previous(): Token {
        return this.tokens[this.position - 1];
    }

    private peek(): Token | null {
        if (this.position + 1 >= this.tokens.length) return null;
        return this.tokens[this.position + 1];
    }

    /** Look ahead `offset` tokens from the current position. */
    private peekAt(offset: number): Token | null {
        const index = this.position + offset;
        if (index >= this.tokens.length) return null;
        return this.tokens[index];
    }

    private check(type: TokenType): boolean {
        if (this.isAtEnd()) return false;
        return this.current().type === type;
    }

    private checkNext(type: TokenType): boolean {
        const next = this.peek();
        return next !== null && next.type === type;
    }

    private advance(): Token {
        if (!this.isAtEnd()) {
            const token = this.current();
            this.position++;
            this.currentLine = token.line;
            return token;
        }
        return this.current();
    }

    private consume(type: TokenType): boolean {
        if (this.check(type)) {
            this.advance();
            return true;
        }
        return false;
    }

    /**
     * True when the current position looks like the start of a parameter
     * assignment: `NAME=` or `NAME(qual)=`.
     *
     * Lets two assignments abut without a comma:
     *     RATE(W)=1E-6 COMP(M)=1,100      $ NNF
     */
    private canStartParameter(): boolean {
        if (this.isAtEnd()) return false;

        const isKeywordToken = this.isParameterKeyword(this.current().type) ||
            this.current().type === TokenType.STREAM;

        if (!this.check(TokenType.IDENTIFIER) && !isKeywordToken) {
            return false;
        }

        let offset = 1;
        if (this.peekAt(offset)?.type === TokenType.LPAREN) {
            // Skip to the matching `)`.
            let depth = 0;
            let guard = 0;
            while (++guard < 100) {
                const t = this.peekAt(offset);
                if (t === null) return false;
                if (t.type === TokenType.LPAREN) depth++;
                else if (t.type === TokenType.RPAREN) {
                    depth--;
                    if (depth === 0) { offset++; break; }
                }
                offset++;
            }
        }

        return this.peekAt(offset)?.type === TokenType.EQUALS;
    }

    /**
     * Skip a specification trailer flag such as `NORM`.
     *
     *   RATE(W)=25, NORM            &
     *   COMP(M)= 2, 96.0
     *
     * `NORM` is not a parameter and not a list element; it closes the value.
     */
    private skipTrailerFlags(): void {
        let guard = 0;
        while (++guard < 20) {
            if (!this.check(TokenType.COMMA)) return;
            const flag = this.peek();
            if (flag === null || flag.type !== TokenType.IDENTIFIER) return;
            if (!TRAILING_FLAGS.has(String(flag.value || '').toUpperCase())) return;

            // `BLEND` and `AVERAGE` are also parameter names, so a flag only
            // counts as a trailer when it is not followed by `=`:
            //     RATE(WT)=100, BLEND=UCOF, ASSAY=WT
            const after = this.peekAt(2);
            if (after !== null && after.type === TokenType.EQUALS) return;

            this.advance(); // `,`
            this.advance(); // the flag
        }
    }

    private consumeNewlines(): void {
        while (this.check(TokenType.NEWLINE)) {
            this.advance();
        }
    }

    /**
     * Skip a continuation marker and the newline it crosses.
     *
     * Used where a value or operand legitimately starts on the next line:
     *
     *   COMP= &
     *   1, 0.4963 / 2, 0.4808
     */
    private skipContinuations(): void {
        let guard = 0;
        while (++guard < 1000) {
            while (this.check(TokenType.COMMENT)) this.advance();
            if (!this.check(TokenType.CONTINUATION) && !this.check(TokenType.SLASH)) break;
            // A bare `/` at this position is a separator, not a continuation
            // marker, so only consume it when a `&` follows on the line.
            if (this.check(TokenType.SLASH) && !this.checkNext(TokenType.CONTINUATION)) break;
            if (this.check(TokenType.SLASH)) this.advance();
            this.advance(); // `&`
            while (this.check(TokenType.COMMENT)) this.advance();
            this.consumeNewlines();
        }
        while (this.check(TokenType.COMMENT)) this.advance();
    }

    /**
     * Consume the separator between stream names in a FEED/PROD list.
     *
     * Handles the common PRO/II layouts where a list is split across lines and
     * where a stream carries a rate or fraction:
     *
     *   FEED      FOSE,                     & $ Fossil effluent
     *             UCOE,                     & $ UCO effluent
     *             EX70                        $ Treat gas
     *
     *   FEED      SFEE,1                   /& $ Liquid feed
     *             LPS, 8                      $ Stripping steam to bottom
     *
     * Returns true when another stream name follows.
     */
    private consumeStreamListSeparator(): boolean {
        // `,` separates plain names; `/` separates stream/rate pairs.
        const hadComma = this.consume(TokenType.COMMA);
        const hadSlash = this.consume(TokenType.SLASH);
        if (!hadComma && !hadSlash) {
            return false;
        }

        // An optional rate or fraction follows the stream name: `FEED SFEE,1`.
        if (this.check(TokenType.NUMBER)) {
            this.advance();
            // `FEED A,1, B` — a comma after a rate starts the next name.
            this.consume(TokenType.COMMA);
        }

        // Skip a trailing continuation marker (`&` or `/&`) and its newline.
        let crossedContinuation = false;
        while (this.check(TokenType.SLASH) ||
               this.check(TokenType.CONTINUATION) ||
               this.check(TokenType.COMMENT)) {
            if (this.check(TokenType.CONTINUATION)) crossedContinuation = true;
            this.advance();
        }
        if (crossedContinuation) {
            this.consumeNewlines();
            while (this.check(TokenType.COMMENT)) this.advance();
        }

        // A list only continues if a name is actually present.
        return this.check(TokenType.IDENTIFIER);
    }

    private skipWhitespaceAndComments(): void {
        while (this.check(TokenType.NEWLINE) || this.check(TokenType.COMMENT)) {
            this.advance();
        }
    }

    private advanceLine(): void {
        let safety = 0;
        while (!this.isAtEnd() && !this.check(TokenType.NEWLINE)) {
            if (++safety > 1000) {
                break;
            }
            this.advance();
        }
        this.consumeNewlines();
    }

    private isAtEnd(): boolean {
        if (this.position >= this.tokens.length) return true;
        return this.current().type === TokenType.EOF;
    }

    private getCurrentLine(): number {
        if (this.isAtEnd()) return this.currentLine;
        return this.current().line;
    }

    /**
     * True when the current token starts a product-stream statement
     * (OVHD, BTMS, LDRAW, VDRAW, ...).
     */
    private isProductStatementKeyword(): boolean {
        if (!this.check(TokenType.IDENTIFIER)) return false;
        const value = this.current().value.toUpperCase();
        return PRODUCT_STATEMENT_KEYWORDS.has(value);
    }

    /**
     * True when the current token is a unit-operation sub-statement keyword
     * (PARAMETER, OPER, SPEC, ...) that keeps the unit block open.
     */
    private isUnitSubStatementKeyword(): boolean {
        if (!this.check(TokenType.IDENTIFIER)) return false;
        return UNIT_SUB_STATEMENT_KEYWORDS.has(this.current().value.toUpperCase());
    }

    /**
     * True for tokens that can never be a stream name: punctuation, operators
     * and structural markers.
     */
    private isPunctuation(type: TokenType): boolean {
        return type === TokenType.EQUALS ||
            type === TokenType.COMMA ||
            type === TokenType.SLASH ||
            type === TokenType.LPAREN ||
            type === TokenType.RPAREN ||
            type === TokenType.CONTINUATION ||
            type === TokenType.NEWLINE ||
            type === TokenType.COMMENT ||
            type === TokenType.EOF ||
            type === TokenType.UNKNOWN;
    }

    /**
     * True when the current token is a heat-exchanger side statement
     * (`HOT` or `COLD`), which carries the side's inlet and outlet streams.
     */
    private isHxSideStatement(): boolean {
        if (!this.check(TokenType.IDENTIFIER)) return false;
        const value = this.current().value.toUpperCase();
        return value === 'HOT' || value === 'COLD';
    }

    /**
     * True when the current token can be a key in a HOT/COLD side statement.
     * `FEED` is a lexer keyword, so it is not an IDENTIFIER token.
     */
    private isHxSideKey(): boolean {
        return this.check(TokenType.IDENTIFIER) || this.check(TokenType.FEED);
    }

    /**
     * Consume an optional basis qualifier such as `(W)` or `(M,WT)` that
     * follows a product statement keyword, e.g. `OVHD(W)=SOVD`.
     */
    private consumeBasisQualifier(): void {
        if (!this.check(TokenType.LPAREN)) return;
        let guard = 0;
        while (!this.isAtEnd() && !this.check(TokenType.RPAREN) && ++guard < 50) {
            this.advance();
        }
        if (this.check(TokenType.RPAREN)) this.advance();
    }

    private isUnitOperationType(type: TokenType): boolean {        return type === TokenType.FLASH ||
               type === TokenType.COLUMN ||
               type === TokenType.HCURVE ||
               type === TokenType.HX ||
               type === TokenType.COMPRESSOR ||
               type === TokenType.PUMP ||
               type === TokenType.MIXER ||
               type === TokenType.SPLITTER ||
               type === TokenType.VALVE ||
               type === TokenType.REACTOR ||
               type === TokenType.CONREACTOR ||
               type === TokenType.EQUIREACTOR ||
               type === TokenType.CALCULATOR ||
               type === TokenType.STCALC ||
               type === TokenType.CALC ||
               type === TokenType.CONTROLLER ||
               type === TokenType.PIPE;
    }

    /**
     * True when the current token is a distillation-curve keyword such as
     * `D86`, `D1160` or `D2887`.
     *
     * They are ordinary identifiers to the lexer, so they are matched by text
     * rather than by a token type.
     */
    /**
     * True when the current token starts a curve, gravity or light-ends
     * statement that carries a `pct, value` list.
     */
    private isCurveKeyword(): boolean {
        if (this.check(TokenType.TBP) || this.check(TokenType.SPGR) || this.check(TokenType.MW)) {
            return true;
        }
        if (!this.check(TokenType.IDENTIFIER)) return false;
        return LIST_KEYWORDS.has(String(this.current().value || '').toUpperCase());
    }

    private isParameterKeyword(type: TokenType): boolean {
        return type === TokenType.TEMP ||
               type === TokenType.TEMPERATURE ||
               type === TokenType.PRES ||
               type === TokenType.PRESSURE ||
               type === TokenType.RATE ||
               type === TokenType.COMP ||
               type === TokenType.DATA ||
               type === TokenType.TYPE ||
               type === TokenType.INPUT ||
               type === TokenType.RESULT;
    }

    private isNextSection(): boolean {
        if (this.isUnitOperationsHeader()) return true;
        // Indented PRINT is a unit-operation sub-statement, not a section.
        if (this.isAtEnd() || this.current().column !== 1) return false;

        return (this.check(TokenType.COMPONENT) && this.checkNext(TokenType.DATA)) ||
               (this.check(TokenType.STREAM) && this.checkNext(TokenType.DATA)) ||
               (this.check(TokenType.THERMODYNAMIC) && this.checkNext(TokenType.DATA)) ||
               this.check(TokenType.PRINT);
    }

    private isUnitOperationsHeader(): boolean {
        if (!this.check(TokenType.UNIT_OPERATIONS)) return false;
        const token = this.current();
        const next = this.peek();
        const previous = this.tokens[this.position - 1];
        return (!previous || previous.line !== token.line) &&
            next?.line === token.line && next.value.toUpperCase() === 'OPERATIONS';
    }
}
