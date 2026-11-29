/**
 * Symbol Table for PRO/II Language Server
 * Tracks all symbols (streams, units, components) in the document
 */

import {
    ProgramNode, SectionNode, StatementNode, UnitOperationNode,
    ComponentDataNode, StreamDataNode, StreamReferenceNode,
    IdentifierNode, ComponentNode, ParameterNode
} from './ast';

/**
 * Statements whose data reaches the symbol table as a metered list.
 *
 * Curves carry `pct, value` pairs (manual p. 133):
 *   TBP or DATA= pct, value / pct, value / ..., D1160 {TEMP= C, STREAM=sid},
 *   {PRESSURE(MMHG)= 760.0}
 *
 * `LIGHTEND` carries a light-ends composition instead:
 *   LIGHTEND COMPOSITION(M or WT or LV or GV)= i, value / ...,
 *            {RATE(...)= value or FRACTION(...)= value or PERCENT(...)= value
 *             or MATCH or NOMATCH},
 *            {STREAM= sid, NORMALIZE}
 */
const CURVE_STATEMENTS = new Set([
    'TBP', 'D86', 'D1160', 'D2887', 'D86C', 'SIMDIST', 'ASTM'
]);

const LIGHTEND_STATEMENTS = new Set(['LIGHTEND']);

    /** Statements that define the assay gravity (manual pp. 128, 135). */
const GRAVITY_STATEMENTS = new Set(['SPGR', 'API', 'WATSONK']);

/**
 * Symbol types in PRO/II
 */
export enum SymbolKind {
    STREAM = 'stream',
    UNIT = 'unit',
    COMPONENT = 'component',
    PARAMETER = 'parameter'
}

/**
 * Symbol information
 */
export interface Symbol {
    name: string;
    kind: SymbolKind;
    definedAt: {
        line: number;
        column?: number;
    };
    references: Array<{
        line: number;
        column?: number;
        context: string; // 'definition', 'feed', 'product', 'parameter'
    }>;
    metadata?: {
        unitType?: string; // For units: FLASH, COLUMN, etc.
        libid?: number; // For components: library ID
        componentName?: string; // For components: full name
        value?: string; // For parameters
        // Stream properties
        temp?: number;
        pres?: number;
        rate?: number;
        rateUnit?: string;
        phase?: string; // 'vapor', 'liquid', 'mixed'
        description?: string; // From NAME statements
        assayBasis?: string; // From ASSAY on the PROPERTY statement: 'LV' or 'WT'
        // Stream composition: component index → value, as last written
        composition?: Array<{ index: number; value: number }>;
        compositionBasis?: string; // 'M', 'WT', 'V', 'L'
        // Distillation assay curve (TBP, D86, D1160, D2887)
        boilingCurve?: {
            type: string; // 'TBP', 'D86', 'D1160', 'D2887'
            basis: string; // 'WT' or 'LV', from ASSAY; defaults to LV
            points: Array<{ percent: number; value: number }>;
            temperatureUnit?: string; // 'C', 'F', 'K', 'R'
            pressure?: number; // mmHg, from PRESSURE(MMHG)=
        };
        // Liquid gravity of the assay (GRV, SPGR, WATSONK)
        gravity?: {
            type: string; // 'SPGR', 'API', 'WATSONK'
            average?: number; // from AVERAGE=; required by the manual
            stream?: string; // from STREAM=sid
            points?: Array<{ percent: number; value: number }>; // from DATA=
        };
        // Molecular weight curve (MW). DATA is required when the statement is
        // used; AVERAGE and STREAM are optional (manual p. 136).
        mwCurve?: {
            points: Array<{ percent: number; value: number }>;
            average?: number;
            stream?: string;
        };
        // Component properties
        formula?: string;
        type?: string; // 'Hydrocarbon', 'Inorganic Gas', etc.
        molecularWeight?: string;
    };
}

/**
 * Symbol Table Manager
 */
export class SymbolTable {
    private symbols: Map<string, Symbol> = new Map();
    private streamSymbols: Map<string, Symbol> = new Map();
    private unitSymbols: Map<string, Symbol> = new Map();

    /**
     * Build symbol table from AST
     */
    public build(ast: ProgramNode, documentText?: string): void {
        this.symbols.clear();
        this.streamSymbols.clear();
        this.unitSymbols.clear();
        this.documentText = documentText || '';

        for (const section of ast.sections) {
            this.processSection(section);
        }

        this.processNameDescriptions();
    }

    private documentText: string = '';

    /**
     * Parse stream documentation from NAME sections.
     * NAME entries use a comma-separated layout, for example:
     * NAME CLPL       ,HC LIQUID   ,FROM        ,CLPS        /*
     * SOVD            ,STRIPPER    ,OVERHEAD    ,            /*
     */
    private processNameDescriptions(): void {
        if (!this.documentText) return;

        const lines = this.documentText.split(/\r?\n/);
        let sectionMode: 'other' | 'component' | 'stream' = 'other';
        let inStreamNameSection = false;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();

            if (/^COMPONENT\s+DATA\b/i.test(trimmed)) {
                sectionMode = 'component';
                inStreamNameSection = false;
                continue;
            }
            if (/^(STREAM\s+DATA|THERMODYNAMIC\s+DATA|UNIT\s+OPERATIONS)\b/i.test(trimmed)) {
                sectionMode = /^STREAM\s+DATA\b/i.test(trimmed) ? 'stream' : 'other';
                inStreamNameSection = false;
                continue;
            }

            if (/^\s*NAME\b/i.test(line)) {
                inStreamNameSection = sectionMode !== 'component';
                if (!inStreamNameSection) continue;

                const directMatch = line.match(/^\s*NAME\s+([A-Z][A-Z0-9_-]*)\s*,(.*)$/i);
                if (directMatch) {
                    this.addNameStream(directMatch[1], directMatch[2], i + 1);
                }
                continue;
            }

            if (!inStreamNameSection) continue;

            // Blank and comment-only lines do not end the NAME block.
            if (!trimmed || /^(\$|%|\/\*)/.test(trimmed)) continue;

            const continuationMatch = line.match(/^\s*([A-Z][A-Z0-9_-]*)\s*,(.*)$/i);
            if (continuationMatch) {
                this.addNameStream(continuationMatch[1], continuationMatch[2], i + 1);
                continue;
            }

            // Any other statement ends the NAME block. Without this, later
            // comma-separated lists (e.g. `FORMAT IDNO=GEN, TITLE=..., LINE,
            // TC, CPRATIO`) would be registered as stream names.
            inStreamNameSection = false;
        }
    }

    private addNameStream(name: string, remainder: string, line: number): void {
        const fields = remainder
            .replace(/\/\*.*$/, '')
            .replace(/\$.*$/, '')
            .split(',')
            .map(field => field.trim())
            .filter(Boolean);

        const description = fields.join(' ');
        this.addStream(name, line, 'definition', undefined);

        const symbol = this.streamSymbols.get(name.toUpperCase());
        if (symbol) {
            symbol.metadata = {
                ...(symbol.metadata || {}),
                ...(description ? { description } : {})
            };
        }
    }

    /**
     * Process a section node
     */
    private processSection(section: SectionNode): void {
        switch (section.sectionType) {
            case 'COMPONENT_DATA':
                this.processComponentData(section);
                break;
            case 'STREAM_DATA':
                this.processStreamData(section);
                break;
            case 'UNIT_OPERATIONS':
                this.processUnitOperations(section);
                break;
            default:
                break;
        }
    }

    /**
     * Process COMPONENT DATA section
     */
    private processComponentData(section: SectionNode): void {
        for (const stmt of section.statements) {
            if (stmt.type === 'ComponentData') {
                const compStmt = stmt as ComponentDataNode;
                for (const comp of compStmt.components) {
                    this.addComponent(comp);
                }
            }
        }
    }

    /**
     * Process STREAM DATA section
     */
    private processStreamData(section: SectionNode): void {
        for (const stmt of section.statements) {
            if (stmt.type === 'StreamData') {
                const streamStmt = stmt as StreamDataNode;
                
                // Extract stream name from PROP DATA or COMP DATA
                if (streamStmt.streamName) {
                    // Get the line text if available
                    const lineText = this.getLineText(streamStmt.startLine);
                    
                    this.addStream(
                        streamStmt.streamName.name,
                        streamStmt.startLine,
                        'definition',
                        lineText
                    );
                    
                    // Extract properties from parsed parameters
                    const props = this.extractPropertiesFromParameters(streamStmt.parameters);

                    // A distillation curve is its own statement, so it is
                    // collected here rather than in the parameter loop.
                    const curve = this.extractBoilingCurve(streamStmt);
                    if (curve) props.boilingCurve = curve;

                    const gravity = this.extractGravity(streamStmt);
                    if (gravity) props.gravity = gravity;

                    const mw = this.extractMolecularWeight(streamStmt);
                    if (mw) props.mwCurve = mw;

                    // Update symbol with extracted properties
                    const upperName = streamStmt.streamName.name.toUpperCase();
                    const symbol = this.streamSymbols.get(upperName);
                    if (symbol && symbol.metadata) {
                        Object.assign(symbol.metadata, props);
                    }
                }
            }
        }
    }

    /**
     * Build a boiling-point curve from a `TBP` / `D86` / `D1160` / `D2887`
     * statement.
     *
     * The manual (p. 133) writes the data as
     *   TBP or DATA= pct, value / pct, value / ..., D1160
     *                          {TEMP= K or C or R or F, STREAM=sid},
     *                          {PRESSURE(MMHG)= 760.0}
     * where the percentage is distilled and the value is the boiling point at
     * 760 mmHg. `ASSAY` on the owning `PROPERTY` statement selects the basis
     * (LV by default, WT when D2887 data are supplied).
     */
    private extractBoilingCurve(stmt: StreamDataNode): Symbol['metadata'] extends infer _ ? {
        type: string;
        basis: string;
        points: Array<{ percent: number; value: number }>;
        temperatureUnit?: string;
        pressure?: number;
    } | undefined : never {
        const keyword = (stmt.keyword || '').toUpperCase();
        if (!CURVE_STATEMENTS.has(keyword)) return undefined;

        const dataParam = (stmt.parameters || []).find(p => this.parameterName(p) === 'DATA');
        const list = dataParam && dataParam.value;
        if (!list || list.type !== 'List' || !Array.isArray(list.values)) {
            return undefined;
        }

        const numbers: number[] = [];
        for (const item of list.values) {
            if (item && item.type === 'Number') {
                const n = typeof item.value === 'number' ? item.value : parseFloat(String(item.value));
                if (!Number.isNaN(n)) numbers.push(n);
            }
        }

        const points: Array<{ percent: number; value: number }> = [];
        for (let i = 0; i + 1 < numbers.length; i += 2) {
            points.push({ percent: numbers[i], value: numbers[i + 1] });
        }
        if (points.length === 0) return undefined;

        const basis = this.assayBasisFor(stmt.streamName?.name, keyword);
        const temperatureUnit = this.optionValue(stmt, 'TEMP');
        const pressureValue = this.optionValue(stmt, 'PRESSURE');

        return {
            type: keyword,
            basis,
            points,
            temperatureUnit: typeof temperatureUnit === 'string' ? temperatureUnit : undefined,
            pressure: typeof pressureValue === 'number' ? pressureValue : undefined
        };
    }

    /**
     * Build the assay gravity from a `SPGR` / `API` / `WATSONK` statement.
     *
     * The manual (pp. 128, 135) writes it as
     *   API or AVERAGE= value, {STREAM= sid}, SPGR or {DATA= pct, value / ...}
     *   WATSONK
     * `AVERAGE` is required; `DATA` is optional because PRO/II generates a
     * gravity curve from the distillation data when it is omitted.
     */
    private extractGravity(stmt: StreamDataNode) {
        const keyword = (stmt.keyword || '').toUpperCase();
        if (!GRAVITY_STATEMENTS.has(keyword)) return undefined;

        const result: {
            type: string;
            average?: number;
            stream?: string;
            points?: Array<{ percent: number; value: number }>;
        } = { type: keyword };

        const average = this.optionValue(stmt, 'AVERAGE');
        if (typeof average === 'number') result.average = average;

        const stream = this.optionValue(stmt, 'STREAM');
        if (typeof stream === 'string') result.stream = stream;

        const dataParam = (stmt.parameters || []).find(p => this.parameterName(p) === 'DATA');
        const list = dataParam && dataParam.value;
        if (list && list.type === 'List' && Array.isArray(list.values)) {
            const numbers: number[] = [];
            for (const item of list.values) {
                if (item && item.type === 'Number') {
                    const n = typeof item.value === 'number' ? item.value : parseFloat(String(item.value));
                    if (!Number.isNaN(n)) numbers.push(n);
                }
            }
            const points: Array<{ percent: number; value: number }> = [];
            for (let i = 0; i + 1 < numbers.length; i += 2) {
                points.push({ percent: numbers[i], value: numbers[i + 1] });
            }
            if (points.length > 0) result.points = points;
        }

        // A statement with nothing but its own keyword carries no information.
        if (result.average === undefined && result.stream === undefined && !result.points) {
            return undefined;
        }
        return result;
    }

    /**
     * Build the molecular weight curve from an `MW` statement.
     *
     * The manual (p. 136) writes it as
     *   MW DATA= pct, value / pct, value / ..., {AVERAGE= value, STREAM= sid}
     * and states that DATA must appear when the statement is used, while
     * AVERAGE and STREAM are always optional. Without an MW statement PRO/II
     * estimates the curve from the method chosen on ASSAY.
     */
    private extractMolecularWeight(stmt: StreamDataNode) {
        if ((stmt.keyword || '').toUpperCase() !== 'MW') return undefined;

        const points: Array<{ percent: number; value: number }> = [];

        const dataParam = (stmt.parameters || []).find(p => this.parameterName(p) === 'DATA');
        const list = dataParam && dataParam.value;
        if (list && list.type === 'List' && Array.isArray(list.values)) {
            const numbers: number[] = [];
            for (const item of list.values) {
                if (item && item.type === 'Number') {
                    const n = typeof item.value === 'number' ? item.value : parseFloat(String(item.value));
                    if (!Number.isNaN(n)) numbers.push(n);
                }
            }
            for (let i = 0; i + 1 < numbers.length; i += 2) {
                points.push({ percent: numbers[i], value: numbers[i + 1] });
            }
        }

        const result: {
            points: Array<{ percent: number; value: number }>;
            average?: number;
            stream?: string;
        } = { points };

        const average = this.optionValue(stmt, 'AVERAGE');
        if (typeof average === 'number') result.average = average;

        const stream = this.optionValue(stmt, 'STREAM');
        if (typeof stream === 'string') result.stream = stream;

        if (points.length === 0 && result.average === undefined && result.stream === undefined) {
            return undefined;
        }
        return result;
    }

    /**
     * Basis declared by the `ASSAY` option of the owning `PROPERTY` statement.
     *
     * The manual (p. 132) says LV is the default unless D2887 data are
     * supplied, in which case WT is the only option.
     */
    private assayBasisFor(streamName: string | undefined, curveType: string): string {
        if (curveType === 'D2887') return 'WT';
        if (!streamName) return 'LV';

        const symbol = this.streamSymbols.get(String(streamName).toUpperCase());
        const basis = symbol?.metadata?.assayBasis;
        return basis ? String(basis).toUpperCase() : 'LV';
    }

    /** Name of a parameter, whether node or string. */
    private parameterName(param: any): string {
        if (!param || !param.name) return '';
        if (typeof param.name === 'string') return param.name.toUpperCase();
        return String(param.name.name || '').toUpperCase();
    }

    /** Numeric or textual value of a named curve option. */
    private optionValue(stmt: StreamDataNode, name: string): number | string | undefined {
        const param = (stmt.parameters || []).find(p => this.parameterName(p) === name);
        if (!param) return undefined;

        const value: any = param.value;
        if (!value) return undefined;
        if (value.type === 'Number') return value.value;
        if (value.type === 'Identifier') return value.name;
        return undefined;
    }

    /**
     * Get line text by line number (1-based)
     */
    private getLineText(lineNumber: number): string {
        if (!this.documentText) return '';
        const lines = this.documentText.split(/\r?\n/);
        return lines[lineNumber - 1] || '';
    }

    /**
     * Process UNIT OPERATIONS section
     */
    private processUnitOperations(section: SectionNode): void {
        const streamSelectors = new Set(['M', 'V', 'L', 'W']);
        for (const stmt of section.statements) {
            if (stmt.type === 'UnitOperation') {
                const unitStmt = stmt as UnitOperationNode;
                
                // Add unit definition
                if (unitStmt.uid) {
                    this.addUnit(
                        unitStmt.uid.name,
                        unitStmt.startLine,
                        unitStmt.statementType
                    );
                }
                
                // Add stream references (feeds)
                for (const feed of unitStmt.feedStreams) {
                    if (streamSelectors.has(feed.streamName.name.toUpperCase())) {
                        continue;
                    }
                    this.addStreamReference(
                        feed.streamName.name,
                        feed.streamName.startLine,
                        'feed',
                        feed.streamName.column
                    );
                }
                
                // Add stream references (products)
                for (const prod of unitStmt.productStreams) {
                    if (streamSelectors.has(prod.streamName.name.toUpperCase())) {
                        continue;
                    }
                    this.addStreamReference(
                        prod.streamName.name,
                        prod.streamName.startLine,
                        'product',
                        prod.streamName.column
                    );
                }
            }
        }
    }

    /**
     * Get 1-based column of `word` on `line` (1-based) in the document text.
     * Returns undefined if the text is not available.
     */
    private findColumn(line1: number, word: string): number | undefined {
        const lineText = this.getLineText(line1);
        if (!lineText) return undefined;
        const col = lineText.toUpperCase().indexOf(word.toUpperCase());
        return col >= 0 ? col + 1 : undefined; // 1-based
    }

    /**
     * Add a component to the symbol table
     */
    private addComponent(comp: ComponentNode): void {
        const name = comp.identifier.toUpperCase();
        
        if (!this.symbols.has(name)) {
            const details = this.getComponentDetails(name);
            this.symbols.set(name, {
                name,
                kind: SymbolKind.COMPONENT,
                definedAt: { line: comp.startLine, column: this.findColumn(comp.startLine, name) },
                references: [],
                metadata: {
                    libid: comp.libid ? comp.libid.value : undefined,
                    componentName: comp.identifier,
                    ...details
                }
            });
        }
    }

    /**
     * Get detailed information about common components
     */
    private getComponentDetails(name: string): Record<string, any> {
        const components: { [key: string]: { type: string; formula: string; molecularWeight?: string } } = {
            'H2O': { type: 'Inorganic', formula: 'H₂O', molecularWeight: '18.02' },
            'H2': { type: 'Inorganic Gas', formula: 'H₂', molecularWeight: '2.02' },
            'N2': { type: 'Inorganic Gas', formula: 'N₂', molecularWeight: '28.01' },
            'O2': { type: 'Inorganic Gas', formula: 'O₂', molecularWeight: '32.00' },
            'CO2': { type: 'Inorganic Gas', formula: 'CO₂', molecularWeight: '44.01' },
            'CO': { type: 'Inorganic Gas', formula: 'CO', molecularWeight: '28.01' },
            'H2S': { type: 'Inorganic Gas', formula: 'H₂S', molecularWeight: '34.08' },
            'NH3': { type: 'Inorganic Gas', formula: 'NH₃', molecularWeight: '17.03' },
            'C1': { type: 'Hydrocarbon', formula: 'CH₄ (Methane)', molecularWeight: '16.04' },
            'CH4': { type: 'Hydrocarbon', formula: 'CH₄ (Methane)', molecularWeight: '16.04' },
            'C2': { type: 'Hydrocarbon', formula: 'C₂H₆ (Ethane)', molecularWeight: '30.07' },
            'C2H6': { type: 'Hydrocarbon', formula: 'C₂H₆ (Ethane)', molecularWeight: '30.07' },
            'ETHANE': { type: 'Hydrocarbon', formula: 'C₂H₆ (Ethane)', molecularWeight: '30.07' },
            'C3': { type: 'Hydrocarbon', formula: 'C₃H₈ (Propane)', molecularWeight: '44.10' },
            'C3H8': { type: 'Hydrocarbon', formula: 'C₃H₈ (Propane)', molecularWeight: '44.10' },
            'PROPANE': { type: 'Hydrocarbon', formula: 'C₃H₈ (Propane)', molecularWeight: '44.10' },
            'IC4': { type: 'Hydrocarbon', formula: 'C₄H₁₀ (i-Butane)', molecularWeight: '58.12' },
            'ISOBUTANE': { type: 'Hydrocarbon', formula: 'C₄H₁₀ (i-Butane)', molecularWeight: '58.12' },
            'NC4': { type: 'Hydrocarbon', formula: 'C₄H₁₀ (n-Butane)', molecularWeight: '58.12' },
            'N-BUTANE': { type: 'Hydrocarbon', formula: 'C₄H₁₀ (n-Butane)', molecularWeight: '58.12' },
            'IC5': { type: 'Hydrocarbon', formula: 'C₅H₁₂ (i-Pentane)', molecularWeight: '72.15' },
            'NC5': { type: 'Hydrocarbon', formula: 'C₅H₁₂ (n-Pentane)', molecularWeight: '72.15' },
            'NC6': { type: 'Hydrocarbon', formula: 'C₆H₁₄ (n-Hexane)', molecularWeight: '86.18' },
            'NC7': { type: 'Hydrocarbon', formula: 'C₇H₁₆ (n-Heptane)', molecularWeight: '100.20' },
            'NC8': { type: 'Hydrocarbon', formula: 'C₈H₁₈ (n-Octane)', molecularWeight: '114.23' },
            'NC9': { type: 'Hydrocarbon', formula: 'C₉H₂₀ (n-Nonane)', molecularWeight: '128.26' },
            'NC10': { type: 'Hydrocarbon', formula: 'C₁₀H₂₂ (n-Decane)', molecularWeight: '142.28' },
            'NC12': { type: 'Hydrocarbon', formula: 'C₁₂H₂₆ (n-Dodecane)', molecularWeight: '170.34' },
            'NC13': { type: 'Hydrocarbon', formula: 'C₁₃H₂₈ (n-Tridecane)', molecularWeight: '184.36' },
            'NC14': { type: 'Hydrocarbon', formula: 'C₁₄H₃₀ (n-Tetradecane)', molecularWeight: '198.39' },
            'NC15': { type: 'Hydrocarbon', formula: 'C₁₅H₃₂ (n-Pentadecane)', molecularWeight: '212.41' },
            'NC16': { type: 'Hydrocarbon', formula: 'C₁₆H₃₄ (n-Hexadecane)', molecularWeight: '226.44' },
            'BENZENE': { type: 'Aromatic', formula: 'C₆H₆', molecularWeight: '78.11' },
            'TOLUENE': { type: 'Aromatic', formula: 'C₇H₈', molecularWeight: '92.14' },
            'ETHYLBENZENE': { type: 'Aromatic', formula: 'C₈H₁₀', molecularWeight: '106.17' },
            'XYLENE': { type: 'Aromatic', formula: 'C₈H₁₀', molecularWeight: '106.17' },
        };

        return components[name] || {};
    }

    /**
     * Add a stream to the symbol table
     */
    private addStream(name: string, line: number, context: string, lineText?: string): void {
        const upperName = name.toUpperCase();

        if (!this.streamSymbols.has(upperName)) {
            const stream: Symbol = {
                name: upperName,
                kind: SymbolKind.STREAM,
                definedAt: { line, column: this.findColumn(line, upperName) },
                references: [{ line, column: this.findColumn(line, upperName), context }],
                metadata: this.extractStreamProperties(lineText || '')
            };
            this.streamSymbols.set(upperName, stream);
            if (!this.symbols.has(upperName)) {
                this.symbols.set(upperName, stream);
            }
        } else {
            const symbol = this.streamSymbols.get(upperName)!;
            if (symbol.kind === SymbolKind.STREAM) {
                symbol.references.push({ line, column: this.findColumn(line, upperName), context });
                // Merge properties if this is a definition
                if (context === 'definition' && lineText) {
                    const props = this.extractStreamProperties(lineText);
                    symbol.metadata = { ...symbol.metadata, ...props };
                }
            }
        }
    }

    /**
     * Extract stream properties from PROP statement
     */
    private extractStreamProperties(lineText: string): Record<string, any> {
        const props: Record<string, any> = {};

        // Extract TEMP=
        const tempMatch = lineText.match(/TEMP\s*=\s*([\d.]+)/i);
        if (tempMatch) {
            props.temp = parseFloat(tempMatch[1]);
        }

        // Extract PRES=
        const presMatch = lineText.match(/PRES(?:SURE)?\s*(?:\([^)]+\))?\s*=\s*([\d.]+)/i);
        if (presMatch) {
            props.pres = parseFloat(presMatch[1]);
        }

        // Extract RATE=
        const rateMatch = lineText.match(/RATE\s*(?:\(([^)]+)\))?\s*=\s*([\d.]+)/i);
        if (rateMatch) {
            props.rate = parseFloat(rateMatch[2]);
            if (rateMatch[1]) {
                props.rateUnit = rateMatch[1];
            }
        }

        return props;
    }

    /**
     * Extract stream properties from parsed parameters
     */
    private extractPropertiesFromParameters(parameters: any[]): Record<string, any> {
        const props: Record<string, any> = {};

        if (!parameters || parameters.length === 0) {
            return props;
        }

        for (const param of parameters) {
            if (!param.name) continue;

            const paramName = param.name && param.name.name ? param.name.name.toUpperCase() : (typeof param.name === 'string' ? param.name.toUpperCase() : '');
            const value = this.numericValue(param.value);

            // Map PRO/II parameter names to symbol metadata fields
            if (paramName === 'TEMP' || paramName === 'TEMPERATURE') {
                if (value !== undefined) props.temp = value;
            } else if (paramName === 'PRES' || paramName === 'PRESSURE') {
                if (value !== undefined) props.pres = value;
            } else if (paramName === 'RATE') {
                if (value !== undefined) {
                    props.rate = value;
                    // `RATE(W,TM/D)` — the qualifier carries the basis and units.
                    if (param.qualifier) {
                        const parts = String(param.qualifier).split(',');
                        props.rateUnit = parts.length > 1 ? parts[1] : parts[0];
                    }
                }
            } else if (paramName === 'PHASE') {
                props.phase = param.value && param.value.value ? param.value.value : param.value;
            } else if (paramName === 'ASSAY') {
                // `ASSAY=WT` / `ASSAY=LV` — the basis for the distillation
                // curve and composition (manual p. 132).
                const basis = param.value && (param.value.name || param.value.value);
                if (basis) props.assayBasis = String(basis).toUpperCase();
            } else if (paramName === 'COMP') {
                // `COMP(M)= 1, 0.5 / 2, 0.3` — index/value pairs, `/`-separated.
                const pairs = this.compositionPairs(param.value);
                if (pairs.length > 0) {
                    props.composition = pairs;
                    if (param.qualifier) props.compositionBasis = String(param.qualifier).split(',')[0];
                }
            }
        }

        return props;
    }

    /**
     * Turn a parsed composition list into index/value pairs.
     *
     * The manual (p. 525) writes composition as `index, value / index, value`,
     * optionally ending in a flag such as `NORMALIZE`. A trailing odd value or
     * a non-numeric flag is ignored rather than producing a bogus pair.
     */
    private compositionPairs(value: any): Array<{ index: number; value: number }> {
        if (!value || !Array.isArray(value.values)) return [];

        const numbers: number[] = [];
        for (const item of value.values) {
            if (item && item.type === 'Number') {
                const n = typeof item.value === 'number' ? item.value : parseFloat(item.value);
                if (!Number.isNaN(n)) numbers.push(n);
            } else if (item && item.type === 'Identifier') {
                // A flag such as `NORMALIZE` ends the numeric pairs.
                break;
            }
        }

        const pairs: Array<{ index: number; value: number }> = [];
        for (let i = 0; i + 1 < numbers.length; i += 2) {
            pairs.push({ index: numbers[i], value: numbers[i + 1] });
        }
        return pairs;
    }

    /**
     * Numeric value of a parameter, whether it was parsed as a bare number or
     * as a single-element list.
     *
     * `TEMP=55` and `TEMP=55, PRES=16.5` both yield 55.
     */
    private numericValue(value: any): number | undefined {
        if (!value) return undefined;

        if (value.type === 'Number') {
            return typeof value.value === 'number' ? value.value : parseFloat(value.value);
        }

        if (value.type === 'List' && Array.isArray(value.values) && value.values.length > 0) {
            const first = value.values[0];
            if (first && first.type === 'Number') {
                return typeof first.value === 'number' ? first.value : parseFloat(first.value);
            }
        }

        if (typeof value.value === 'number') return value.value;

        return undefined;
    }

    /**
     * Add a stream reference
     */
    private addStreamReference(name: string, line: number, context: string, column?: number): void {
        const upperName = name.toUpperCase();
        const reference = { line, column: column ?? this.findColumn(line, upperName), context };

        if (!this.streamSymbols.has(upperName)) {
            // Stream used but not defined (yet)
            const stream: Symbol = {
                name: upperName,
                kind: SymbolKind.STREAM,
                definedAt: { line, column: reference.column },
                references: [reference]
            };
            this.streamSymbols.set(upperName, stream);
            if (!this.symbols.has(upperName)) {
                this.symbols.set(upperName, stream);
            }
        } else {
            const symbol = this.streamSymbols.get(upperName)!;
            symbol.references.push(reference);
        }
    }

    /** Return every producer, falling back to a declaration for unproduced streams. */
    public getDefinitionLocations(symbol: Symbol): Symbol['definedAt'][] {
        if (symbol.kind !== SymbolKind.STREAM) return [symbol.definedAt];

        const producers = symbol.references.filter(ref => ref.context === 'product');
        if (producers.length === 0) {
            return [symbol.references.find(ref => ref.context === 'definition') ?? symbol.definedAt];
        }

        return [...new Map(producers.map(ref => [`${ref.line}:${ref.column}`, ref])).values()];
    }

    /**
     * Add a unit to the symbol table
     */
    private addUnit(name: string, line: number, unitType: string): void {
        const upperName = name.toUpperCase();

        if (!this.unitSymbols.has(upperName)) {
            const unit: Symbol = {
                name: upperName,
                kind: SymbolKind.UNIT,
                definedAt: { line, column: this.findColumn(line, upperName) },
                references: [{ line, column: this.findColumn(line, upperName), context: 'definition' }],
                metadata: { unitType }
            };
            this.unitSymbols.set(upperName, unit);
            if (!this.symbols.has(upperName)) {
                this.symbols.set(upperName, unit);
            }
        }
    }

    /**
     * Get a symbol by name
     */
    public getSymbol(name: string): Symbol | undefined {
        return this.symbols.get(name.toUpperCase());
    }

    public getStream(name: string): Symbol | undefined {
        return this.streamSymbols.get(name.toUpperCase());
    }

    public getUnit(name: string): Symbol | undefined {
        return this.unitSymbols.get(name.toUpperCase());
    }

    /**
     * Get all symbols of a specific kind
     */
    public getSymbolsByKind(kind: SymbolKind): Symbol[] {
        if (kind === SymbolKind.STREAM) {
            return Array.from(this.streamSymbols.values());
        }
        if (kind === SymbolKind.UNIT) {
            return Array.from(this.unitSymbols.values());
        }
        return Array.from(this.symbols.values()).filter(s => s.kind === kind);
    }

    /**
     * Get all symbols
     */
    public getAllSymbols(): Symbol[] {
        const merged = new Map<string, Symbol>();
        for (const symbol of this.symbols.values()) {
            merged.set(`${symbol.kind}:${symbol.name}`, symbol);
        }
        for (const symbol of this.streamSymbols.values()) {
            merged.set(`${SymbolKind.STREAM}:${symbol.name}`, symbol);
        }
        for (const symbol of this.unitSymbols.values()) {
            merged.set(`${SymbolKind.UNIT}:${symbol.name}`, symbol);
        }
        for (const symbol of Array.from(this.symbols.values()).filter(s => s.kind === SymbolKind.COMPONENT)) {
            merged.set(`${SymbolKind.COMPONENT}:${symbol.name}`, symbol);
        }
        return Array.from(merged.values());
    }

    /**
     * Check if a symbol is defined
     */
    public isDefined(name: string): boolean {
        const upperName = name.toUpperCase();
        return this.symbols.has(upperName) ||
            this.streamSymbols.has(upperName) ||
            this.unitSymbols.has(upperName);
    }

    /**
     * Get symbols with references but no proper definition
     */
    public getUndefinedSymbols(): Symbol[] {
        return Array.from(this.streamSymbols.values()).filter(symbol => {
            // Stream or unit used but never properly defined
            if (symbol.kind === SymbolKind.STREAM) {
                // Check if stream is defined in STREAM DATA
                const hasDefinition = symbol.references.some(ref => ref.context === 'definition');
                return !hasDefinition && symbol.references.length > 0;
            }
            return false;
        });
    }

    /**
     * Clear the symbol table
     */
    public clear(): void {
        this.symbols.clear();
        this.streamSymbols.clear();
        this.unitSymbols.clear();
    }

    /**
     * Get all streams as a map
     */
    public getStreams(): Map<string, Symbol> {
        return new Map(this.streamSymbols);
    }

    /**
     * Get all units as a map
     */
    public getUnits(): Map<string, Symbol> {
        return new Map(this.unitSymbols);
    }

    /**
     * Get all components as a map
     */
    public getComponents(): Map<string, Symbol> {
        const components = new Map<string, Symbol>();
        for (const [name, symbol] of this.symbols) {
            if (symbol.kind === SymbolKind.COMPONENT) {
                components.set(name, symbol);
            }
        }
        return components;
    }

    /**
     * Get statistics
     */
    public getStats(): { streams: number; units: number; components: number } {
        return {
            streams: this.getSymbolsByKind(SymbolKind.STREAM).length,
            units: this.getSymbolsByKind(SymbolKind.UNIT).length,
            components: this.getSymbolsByKind(SymbolKind.COMPONENT).length
        };
    }
}
