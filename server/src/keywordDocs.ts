/**
 * PRO/II Keyword Documentation
 * Comprehensive documentation for hover tooltips
 */

export interface KeywordDoc {
    keyword: string;
    category: 'unit-operation' | 'parameter' | 'section' | 'method' | 'property';
    description: string;
    parameters?: string[];
    example?: string;
    syntax?: string;
}

export const KEYWORD_DOCS: Map<string, KeywordDoc> = new Map([
    // ============================================================================
    // UNIT OPERATIONS
    // ============================================================================
    ['FLASH', {
        keyword: 'FLASH',
        category: 'unit-operation',
        description: 'Two-phase vapor-liquid flash separator. Performs flash calculations at specified temperature and pressure to separate feed into vapor and liquid products.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'TEMP', 'PRES', 'DUTY', 'VFRAC'],
        syntax: 'FLASH UID=name\n  FEED=stream\n  PROD=V=vapor, L=liquid\n  TEMP=value, PRES=value',
        example: 'FLASH UID=F101\n  FEED=FEED1\n  PROD=V=VAPOR, L=LIQUID\n  TEMP=100, PRES=50'
    }],
    
    ['COLUMN', {
        keyword: 'COLUMN',
        category: 'unit-operation',
        description: 'Distillation column for multi-component separation. Supports various column types including rigorous tray-by-tray, shortcut, and petroleum fractionation.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'NSTAGE', 'CONDENSER', 'REBOILER', 'REFLUX'],
        syntax: 'COLUMN UID=name\n  NSTAGE=n\n  FEED=stage/stream\n  PROD=D=distillate, B=bottoms',
        example: 'COLUMN UID=C101\n  NSTAGE=20\n  FEED=10/FEED1\n  PROD=D=OVHD, B=BTMS\n  REFLUX=2.5'
    }],
    
    ['HX', {
        keyword: 'HX',
        category: 'unit-operation',
        description: 'Heat exchanger for heating or cooling process streams. Can operate in rating or design mode with various configurations.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'DUTY', 'TEMP', 'PRES', 'DELTA-T', 'AREA', 'U'],
        syntax: 'HX UID=name\n  FEED=hot_in, cold_in\n  PROD=hot_out, cold_out\n  DUTY=value or TEMP=value',
        example: 'HX UID=E101\n  FEED=HOT-IN, COLD-IN\n  PROD=HOT-OUT, COLD-OUT\n  DUTY=1.5E6'
    }],
    
    ['HCURVE', {
        keyword: 'HCURVE',
        category: 'unit-operation',
        description: 'Heating or cooling curve operation. Models gradual temperature change along a vessel or process path.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'DUTY', 'PROFILE'],
        syntax: 'HCURVE UID=name\n  FEED=stream\n  PROD=stream\n  DUTY=value',
        example: 'HCURVE UID=H101\n  FEED=FEED1\n  PROD=PROD1\n  DUTY=5E5'
    }],
    
    ['COMPRESSOR', {
        keyword: 'COMPRESSOR',
        category: 'unit-operation',
        description: 'Gas compressor for increasing pressure of vapor streams. Calculates power requirements, discharge temperature, and efficiency.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'PRES', 'TEMP', 'DUTY', 'EFF', 'TYPE'],
        syntax: 'COMPRESSOR UID=name\n  FEED=stream\n  PROD=stream\n  PRES=discharge_pressure',
        example: 'COMPRESSOR UID=K101\n  FEED=VAPOR-IN\n  PROD=VAPOR-OUT\n  PRES=250\n  EFF=0.75'
    }],
    
    ['PUMP', {
        keyword: 'PUMP',
        category: 'unit-operation',
        description: 'Liquid pump for increasing pressure. Calculates hydraulic power, head, and pump efficiency.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'PRES', 'DELTA-P', 'EFF', 'HEAD'],
        syntax: 'PUMP UID=name\n  FEED=stream\n  PROD=stream\n  PRES=discharge_pressure',
        example: 'PUMP UID=P101\n  FEED=LIQUID-IN\n  PROD=LIQUID-OUT\n  PRES=150\n  EFF=0.70'
    }],
    
    ['MIXER', {
        keyword: 'MIXER',
        category: 'unit-operation',
        description: 'Combines multiple inlet streams into a single outlet stream. Performs material and energy balance.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'TEMP', 'PRES'],
        syntax: 'MIXER UID=name\n  FEED=stream1, stream2, ...\n  PROD=mixed_stream',
        example: 'MIXER UID=M101\n  FEED=STREAM1, STREAM2, STREAM3\n  PROD=MIXED'
    }],
    
    ['SPLITTER', {
        keyword: 'SPLITTER',
        category: 'unit-operation',
        description: 'Divides one inlet stream into multiple outlet streams with specified split ratios.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'FRAC', 'RATE'],
        syntax: 'SPLITTER UID=name\n  FEED=stream\n  PROD=stream1, stream2\n  FRAC=fraction1, fraction2',
        example: 'SPLITTER UID=S101\n  FEED=FEED1\n  PROD=PROD1, PROD2\n  FRAC=0.6, 0.4'
    }],
    
    ['VALVE', {
        keyword: 'VALVE',
        category: 'unit-operation',
        description: 'Pressure reduction device. Performs isenthalpic expansion from inlet to outlet pressure.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'PRES', 'DELTA-P'],
        syntax: 'VALVE UID=name\n  FEED=stream\n  PROD=stream\n  PRES=outlet_pressure',
        example: 'VALVE UID=V101\n  FEED=HIGH-P\n  PROD=LOW-P\n  PRES=25'
    }],
    
    ['REACTOR', {
        keyword: 'REACTOR',
        category: 'unit-operation',
        description: 'Chemical reactor for modeling reactions. Supports various reactor types including conversion, equilibrium, Gibbs, and kinetic.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'TEMP', 'PRES', 'DUTY', 'TYPE', 'REACTION'],
        syntax: 'REACTOR UID=name\n  TYPE=type\n  FEED=stream\n  PROD=stream\n  REACTION=...',
        example: 'REACTOR UID=R101\n  TYPE=CONVERSION\n  FEED=REACTANTS\n  PROD=PRODUCTS\n  TEMP=350, PRES=100'
    }],

    ['EQUIREACTOR', {
        keyword: 'EQUIREACTOR',
        category: 'unit-operation',
        description: 'Equilibrium reactor. Alias for EQUREACTOR/RXEQUIL with equilibrium and approach-to-equilibrium reaction modeling.',
        parameters: ['UID', 'NAME', 'FEED', 'PROD', 'OPERATION', 'RXCALC', 'REACTION', 'APPROACH', 'TEMP', 'PRES'],
        syntax: 'EQUIREACTOR UID=name\n  FEED=stream\n  PRODUCT V=stream\n  OPERATION ...\n  RXCALC MODEL=...\n  REACTION ...\n  APPROACH ...',
        example: 'EQUIREACTOR UID=RX1\n  FEED=F1\n  PRODUCT V=V1\n  OPERATION PHASE=V, TEMPERATURE=1530, ISOTHERMAL\n  RXCALC MODEL=STOIC\n  REACTION 1\n  APPROACH DT=50'
    }],
    
    ['CALCULATOR', {
        keyword: 'CALCULATOR',
        category: 'unit-operation',
        description: 'User-defined calculation block. Allows custom calculations using PRO/II variables and expressions.',
        parameters: ['UID', 'NAME', 'DEFINE', 'CALCULATE'],
        syntax: 'CALCULATOR UID=name\n  DEFINE=variable\n  CALCULATE=expression',
        example: 'CALCULATOR UID=CALC1\n  DEFINE=RATIO\n  CALCULATE=FLOW(S1)/FLOW(S2)'
    }],
    
    ['STCALC', {
        keyword: 'STCALC',
        category: 'unit-operation',
        description: 'Stream calculator for modifying stream properties or performing stream calculations.',
        parameters: ['UID', 'NAME', 'STREAM', 'PROPERTY', 'VALUE'],
        syntax: 'STCALC UID=name\n  STREAM=stream\n  PROPERTY=property\n  VALUE=value',
        example: 'STCALC UID=SC1\n  STREAM=S1\n  TEMP=100, PRES=50'
    }],
    
    // ============================================================================
    // SECTION HEADERS
    // ============================================================================
    ['COMPONENT DATA', {
        keyword: 'COMPONENT DATA',
        category: 'section',
        description: 'Defines the chemical components used in the simulation. Components can be selected from the built-in library or defined as user components.',
        syntax: 'COMPONENT DATA\nLIBID 1, comp1 / 2, comp2 / ...',
        example: 'COMPONENT DATA\nLIBID 1, PROPANE / 2, N-BUTANE / 3, N-PENTANE'
    }],
    
    ['STREAM DATA', {
        keyword: 'STREAM DATA',
        category: 'section',
        description: 'Specifies properties and conditions for process streams. Includes temperature, pressure, flow rate, and composition.',
        syntax: 'STREAM DATA\nPROP DATA, STREAM=name, TEMP=t, PRES=p, RATE=r\nCOMP DATA, ...',
        example: 'STREAM DATA\nPROP DATA, STREAM=FEED1, TEMP=25, PRES=100, RATE=1000\nCOMP DATA, STREAM=FEED1, RATE(M)=300,400,300'
    }],
    
    ['THERMODYNAMIC DATA', {
        keyword: 'THERMODYNAMIC DATA',
        category: 'section',
        description: 'Specifies the thermodynamic method and models for property calculations. Critical for accurate phase equilibrium and enthalpy calculations.',
        syntax: 'THERMODYNAMIC DATA\nMETHOD SYSTEM=method, SET=set',
        example: 'THERMODYNAMIC DATA\nMETHOD SYSTEM=SRK, SET=SRK01'
    }],
    
    ['UNIT OPERATIONS', {
        keyword: 'UNIT OPERATIONS',
        category: 'section',
        description: 'Contains all unit operation specifications. Each unit operation is defined with its type, connections, and operating parameters.',
        syntax: 'UNIT OPERATIONS\nUNIT_TYPE UID=name\n  parameters...',
        example: 'UNIT OPERATIONS\nFLASH UID=F101\n  FEED=FEED1\n  PROD=V=VAP, L=LIQ'
    }],
    
    ['READ', {
        keyword: 'READ',
        category: 'section',
        description: 'Reads sections of data into the keyword input file from a remote data file. The sections appear in the remote file exactly as they would appear in the keyword file, and are inserted at the READ statement location. This lets a shared block of input — a component list, a set of stream properties, a whole unit operation — live in one file and be reused by many decks. File name rules (manual p. 35): any valid file name is accepted when given in full; when the extension is omitted it defaults to the input file extension (.DAT); when the prefix is omitted the input file name prefix is assumed.',
        parameters: [],
        syntax: 'READ filename',
        example: 'TITLE\nREAD SOUR.DAT\nSTREAM DATA\n  PROP STREAM=1, TEMP=100, PRESSURE=100, &\n       COMP=50/25/25/25\nUNIT OPERATIONS'
    }],

    ['TITLE', {
        keyword: 'TITLE',
        category: 'section',
        description: 'Always the first statement in an input file. TITLE must be the first entry on the statement; all other entries are optional. NEWFILE, OLDFILE and CASEID select the restart behaviour, and the remaining entries annotate the run.',
        parameters: ['NEWFILE', 'OLDFILE', 'CASEID', 'PROJECT', 'PROBLEM', 'USER', 'DATE', 'SITE'],
        syntax: 'TITLE {NEWFILE= fileid, OLDFILE= fileid, CASEID= caseid},\n      {PROJECT= text, PROBLEM= text, USER= text},\n      {DATE= text, SITE= siteid}',
        example: 'TITLE PROJECT=U400, PROBLEM=Recycle gas compressor, USER=FDK'
    }],

    ['OUTPUT', {
        keyword: 'OUTPUT',
        category: 'property',
        description: 'Requests an additional report of selected stream data. A maximum of 20 OUTPUT reports may be requested and each OUTPUT statement requests a single report. Predefined reports are available for the natural gas, oil refining and chemicals industries, or a format ID may be given to reference a user-defined FORMAT statement. FORMAT is a required entry.',
        parameters: ['FORMAT', 'STREAMS'],
        syntax: 'OUTPUT FORMAT= GAS or CHEMICAL or REFINE or PROPLIST or MATERIAL\n       or SHORTPROP or format-id, {STREAMS= ALL or stream_list}',
        example: 'OUTPUT FORMAT=REFINE, STREAMS=FEED, PROD1, PROD2'
    }],

    ['FORMAT', {
        keyword: 'FORMAT',
        category: 'property',
        description: 'Defines a user-defined stream component and/or property report. Up to 10 FORMAT statements are allowed per problem and they must be placed in the Stream Data Category. A FORMAT statement does not generate output by itself — the OUTPUT statement selects the groups of streams printed with each FORMAT, and one FORMAT may serve several OUTPUT reports. The user controls paging, headings and line spacing, and properties may be computed on total, liquid or vapour and wet or dry bases.',
        parameters: ['IDNO', 'TITLE', 'LINE', 'TC', 'CPRATIO'],
        syntax: 'FORMAT IDNO= id, TITLE= text, LINE, TC, CPRATIO',
        example: 'FORMAT IDNO=GEN, TITLE=Stream summary, LINE, TC, CPRATIO'
    }],

    ['PRINT', {
        keyword: 'PRINT',
        category: 'section',
        description: 'Controls output reporting. Specifies which results to include in the output file.',
        syntax: 'PRINT\nINPUT\nRESULT STREAM=ALL or stream_list',
        example: 'PRINT\nINPUT\nRESULT STREAM=ALL'
    }],
    
    // ============================================================================
    // COMMON PARAMETERS
    // ============================================================================
    ['UID', {
        keyword: 'UID',
        category: 'parameter',
        description: 'Unit IDentifier. Unique name for a unit operation. Used to reference the unit throughout the simulation.',
        syntax: 'UID=name',
        example: 'UID=F101'
    }],
    
    ['FEED', {
        keyword: 'FEED',
        category: 'parameter',
        description: 'Specifies inlet stream(s) to a unit operation. Can be a single stream or comma-separated list.',
        syntax: 'FEED=stream or FEED=stream1, stream2, ...',
        example: 'FEED=FEED1 or FEED=STREAM1, STREAM2'
    }],
    
    ['PROD', {
        keyword: 'PROD',
        category: 'parameter',
        description: 'Specifies outlet stream(s) from a unit operation. Can include phase designations (V=vapor, L=liquid).',
        syntax: 'PROD=stream or PROD=V=vapor, L=liquid',
        example: 'PROD=PRODUCT1 or PROD=V=VAPOR, L=LIQUID'
    }],

    ['PRODUCT', {
        keyword: 'PRODUCT',
        category: 'parameter',
        description: 'Declares the outlet stream(s) of a unit operation. Each product may carry a phase selector: M = mixed (vapor + liquid), V = vapor only, L = liquid only, W = water/aqueous, S = solid.',
        parameters: ['M', 'V', 'L', 'W', 'S', 'OVHD', 'BTMS', 'LDRAW', 'VDRAW'],
        syntax: 'PRODUCT phase=sid, phase=sid, ...\n  PRODUCT OVHD(basis)=sid,value, BTMS(basis)=sid,value',
        example: 'PRODUCT   M=MIX1\n  PRODUCT   V=VAP1, L=LIQ1\n  PRODUCT   OVHD(M)=DIST, 100, BTMS(M)=BOT, 50'
    }],
    
    ['TEMP', {
        keyword: 'TEMP',
        category: 'parameter',
        description: 'Temperature specification. Default units are typically °F, but can be changed in unit settings.',
        syntax: 'TEMP=value or TEMPERATURE=value',
        example: 'TEMP=250 or TEMPERATURE=120.5'
    }],
    
    ['PRES', {
        keyword: 'PRES',
        category: 'parameter',
        description: 'Pressure specification. Default units are typically PSIA, but can be changed in unit settings.',
        syntax: 'PRES=value or PRESSURE=value',
        example: 'PRES=150 or PRESSURE=14.7'
    }],
    
    ['RATE', {
        keyword: 'RATE',
        category: 'parameter',
        description: 'Flow rate specification. Can be mass rate, mole rate, or volume rate depending on basis.',
        syntax: 'RATE=value or RATE(M)=value or RATE(V)=value',
        example: 'RATE=1000 or RATE(M)=500'
    }],
    
    ['DUTY', {
        keyword: 'DUTY',
        category: 'parameter',
        description: 'Heat duty specification. Positive values indicate heat addition, negative values indicate heat removal.',
        syntax: 'DUTY=value',
        example: 'DUTY=1.5E6 or DUTY=-5E5'
    }],
    
    ['COMP', {
        keyword: 'COMP',
        category: 'parameter',
        description: 'Component data or composition specification. Used in stream definitions and component selection.',
        syntax: 'COMP DATA or COMP=component',
        example: 'COMP DATA, STREAM=S1, RATE(M)=100,200,300'
    }],
    
    ['LIBID', {
        keyword: 'LIBID',
        category: 'parameter',
        description: 'Library IDentifier. Selects components from the PRO/II built-in component library by ID number and name.',
        syntax: 'LIBID id, name / id, name / ...',
        example: 'LIBID 1, PROPANE / 2, N-BUTANE / 62, WATER'
    }],
    
    ['NAME', {
        keyword: 'NAME',
        category: 'parameter',
        description: 'Optional descriptive name for a unit operation or stream. Provides additional documentation.',
        syntax: 'NAME="description"',
        example: 'NAME="Main Feed Flash Drum"'
    }],
    
    ['NSTAGE', {
        keyword: 'NSTAGE',
        category: 'parameter',
        description: 'Number of equilibrium stages in a column. Includes condenser and reboiler if present.',
        syntax: 'NSTAGE=n',
        example: 'NSTAGE=20'
    }],
    
    ['REFLUX', {
        keyword: 'REFLUX',
        category: 'parameter',
        description: 'Reflux ratio in a distillation column. Ratio of liquid returned to column divided by distillate product.',
        syntax: 'REFLUX=value',
        example: 'REFLUX=2.5'
    }],
    
    ['VFRAC', {
        keyword: 'VFRAC',
        category: 'parameter',
        description: 'Vapor fraction specification. Value between 0 (all liquid) and 1 (all vapor).',
        syntax: 'VFRAC=value',
        example: 'VFRAC=0.5'
    }],
    
    ['EFF', {
        keyword: 'EFF',
        category: 'parameter',
        description: 'Efficiency specification for compressors, pumps, or column trays. Expressed as decimal fraction (0.75 = 75%).',
        syntax: 'EFF=value or EFFICIENCY=value',
        example: 'EFF=0.75 or EFFICIENCY=0.80'
    }],
    
    ['FRAC', {
        keyword: 'FRAC',
        category: 'parameter',
        description: 'Fraction specification for splitters. Defines split ratio for each outlet stream.',
        syntax: 'FRAC=value1, value2, ...',
        example: 'FRAC=0.6, 0.4'
    }],
    
    // ============================================================================
    // THERMODYNAMIC METHODS
    // ============================================================================
    ['SRK', {
        keyword: 'SRK',
        category: 'method',
        description: 'Soave-Redlich-Kwong equation of state. Suitable for hydrocarbons and light gases at moderate to high pressures.',
        syntax: 'METHOD SYSTEM=SRK',
        example: 'METHOD SYSTEM=SRK, SET=SRK01'
    }],
    
    ['PR', {
        keyword: 'PR',
        category: 'method',
        description: 'Peng-Robinson equation of state. General-purpose method for hydrocarbons and non-polar compounds.',
        syntax: 'METHOD SYSTEM=PR',
        example: 'METHOD SYSTEM=PR, SET=PR01'
    }],
    
    ['IDEAL', {
        keyword: 'IDEAL',
        category: 'method',
        description: 'Ideal gas law. Suitable for low-pressure gas systems where interactions are negligible.',
        syntax: 'METHOD SYSTEM=IDEAL',
        example: 'METHOD SYSTEM=IDEAL'
    }],
    
    ['NRTL', {
        keyword: 'NRTL',
        category: 'method',
        description: 'Non-Random Two-Liquid activity coefficient model. Excellent for polar and non-ideal liquid mixtures.',
        syntax: 'METHOD SYSTEM=NRTL',
        example: 'METHOD SYSTEM=NRTL, SET=NRTL01'
    }],
    
    ['UNIQUAC', {
        keyword: 'UNIQUAC',
        category: 'method',
        description: 'Universal Quasi-Chemical activity coefficient model. Good for complex liquid mixtures including polymers.',
        syntax: 'METHOD SYSTEM=UNIQUAC',
        example: 'METHOD SYSTEM=UNIQUAC, SET=UNIQ01'
    }],
    
    // ============================================================================
    // STREAM PROPERTIES
    // ============================================================================
    ['PROP', {
        keyword: 'PROP',
        category: 'property',
        description: 'Property data specification for streams. Defines stream conditions and flow rates.',
        syntax: 'PROP DATA, STREAM=name, TEMP=t, PRES=p, RATE=r',
        example: 'PROP DATA, STREAM=FEED1, TEMP=100, PRES=50, RATE=1000'
    }],
    
    ['TBP', {
        keyword: 'TBP',
        category: 'property',
        description: 'True boiling point distillation curve for an assay stream. Supplies the percentage-distilled versus boiling-point data that PRO/II uses to characterise the fluid portion of the stream. The curve is the true boiling point at 760 mmHg; solids are not included. Must appear immediately after its PROPERTY statement and before the next PROPERTY or THERMO statement.',
        parameters: ['DATA', 'D86', 'D1160', 'D2887', 'TEMP', 'STREAM', 'PRESSURE(MMHG)'],
        syntax: 'TBP  STRM=sid, DATA= pct, value / pct, value / ..., D1160\n     {TEMP= K or C or R or F, STREAM=sid}, {PRESSURE(MMHG)= 760.0}',
        example: 'TBP  STRM=UCOF, DATA= 0.5, 495 / 5, 542 / 10, 566 / 50, 607\n     {PRESSURE(MMHG)= 760.0}'
    }],

    ['COMPOSITION', {
        keyword: 'COMPOSITION',
        category: 'property',
        description: 'Light-ends composition for an assay stream. Lists the light hydrocarbon components of the assay by component index and value. Every component listed must be defined in the Component Data Category.',
        parameters: ['RATE', 'FRACTION', 'PERCENT', 'MATCH', 'NOMATCH', 'STREAM', 'NORMALIZE'],
        syntax: 'LIGHTEND COMPOSITION(M or WT or LV or GV)= i, value / ...\n         {RATE(...)= value or FRACTION(...)= value or PERCENT(...)= value\n          or MATCH or NOMATCH}, {STREAM= sid, NORMALIZE}',
        example: 'LIGHTEND STRM=UCOF, COMPOSITION(WT)= 1, 100, NORMALIZE'
    }],

    ['LIGHTEND', {
        keyword: 'LIGHTEND',
        category: 'property',
        description: 'Light-ends data for an assay stream. Defines the light hydrocarbon components present in the assay analysis and how their amount is expressed. The COMPOSITION entry is required; all other entries are optional.',
        parameters: ['COMPOSITION', 'RATE', 'FRACTION', 'PERCENT', 'MATCH', 'NOMATCH', 'STREAM', 'NORMALIZE'],
        syntax: 'LIGHTEND STRM=sid, COMPOSITION(M or WT or LV or GV)= i, value / ...\n         {RATE(...)= value or FRACTION(WT or LV)= value\n          or PERCENT(WT or LV)= value or MATCH or NOMATCH},\n         {STREAM= sid, NORMALIZE}',
        example: 'LIGHTEND STRM=UCOF, COMPOSITION(WT)= 1, 100, NORMALIZE'
    }],

    ['ASSAY', {
        keyword: 'ASSAY',
        category: 'property',
        description: 'Declares the basis used by the supplied assay data on a PROPERTY statement. Either liquid volume (LV) or weight (WT) is allowed. LV is the default when the option is omitted, except when D2887 data are supplied, in which case WT is the default and only option.',
        parameters: ['LV', 'WT'],
        syntax: 'PROPERTY STRM=sid, ASSAY=LV or WT',
        example: 'PROPERTY STRM=UCOF, TEMP=60, PRES=56, ASSAY=WT'
    }],

    ['SPGR', {
        keyword: 'SPGR',
        category: 'property',
        description: 'Liquid gravity of the assay at 60 F (15.5 C), expressed as specific gravity. One of the gravity statements (API, SPGR or WATSONK) follows the distillation data statement after the PROPERTY statement. AVERAGE is required; DATA is optional because PRO/II generates a gravity curve from the distillation data when it is omitted.',
        parameters: ['AVERAGE', 'DATA', 'STREAM'],
        syntax: 'SPGR STRM=sid, AVERAGE= value, {STREAM= sid},\n     SPGR or {DATA= pct, value / pct, value / pct, value / ...}',
        example: 'SPGR STRM=FOSF, AVERAGE=0.847'
    }],

    ['AVERAGE', {
        keyword: 'AVERAGE',
        category: 'property',
        description: 'Average value entry on a gravity statement (API, SPGR, WATSONK) or on an MW statement. Required on the gravity statements; optional on MW.',
        parameters: [],
        syntax: 'AVERAGE= value',
        example: 'SPGR STRM=FOSF, AVERAGE=0.847'
    }],

    ['D86', {
        keyword: 'D86',
        category: 'property',
        description: 'ASTM D86 distillation curve for an assay stream. Supplies percentage-distilled versus boiling-point data. Must appear immediately after its PROPERTY statement and before the next PROPERTY or THERMO statement.',
        parameters: ['DATA', 'TEMP', 'STREAM'],
        syntax: 'D86  STRM=sid, DATA= pct, value / pct, value / ..., {TEMP= K or C or R or F, STREAM= sid}',
        example: 'D86  STRM=V6, DATA= 10, 210 / 50, 275 / 90, 290'
    }],

    ['D1160', {
        keyword: 'D1160',
        category: 'property',
        description: 'ASTM D1160 vacuum distillation curve for an assay stream. Used for heavy fractions where atmospheric distillation would crack the sample. Written either as the statement keyword or as an option after a TBP data list.',
        parameters: ['DATA', 'TEMP', 'STREAM'],
        syntax: 'D1160 STRM=sid, DATA= pct, value / ..., {TEMP= K or C or R or F, STREAM= sid}',
        example: 'D1160 STRM=V6, DATA= 10, 310 / 50, 385 / 90, 410'
    }],

    ['D2887', {
        keyword: 'D2887',
        category: 'property',
        description: 'ASTM D2887 simulated distillation (gas chromatographic) curve for an assay stream. The weight basis is the default and the only option when D2887 data are supplied, so ASSAY=WT need not be given.',
        parameters: ['DATA', 'TEMP', 'STREAM'],
        syntax: 'D2887 STRM=sid, DATA= pct, value / ..., {TEMP= K or C or R or F, STREAM= sid}',
        example: 'D2887 STRM=V6, DATA= 10, 120 / 50, 200 / 90, 300'
    }],

    ['MW', {
        keyword: 'MW',
        category: 'property',
        description: 'Molecular weight curve of the assay stream. Follows the distillation data statement after the PROPERTY statement. When this statement is used, the DATA entry must appear; AVERAGE and STREAM are always optional. If the MW statement is not given, PRO/II estimates the molecular weights of all assay cuts with the method chosen by the MW entry on the ASSAY statement in Component Data.',
        parameters: ['DATA', 'AVERAGE', 'STREAM'],
        syntax: 'MW DATA= pct, value / pct, value / ..., {AVERAGE= value, STREAM= sid}',
        example: 'MW STRM=UCOF, DATA= 10, 495 / 50, 607 / 90, 620, AVERAGE=874'
    }],

    ['API', {
        keyword: 'API',
        category: 'property',
        description: 'Liquid gravity of the assay at 60 F (15.5 C) expressed in degrees API. One of the gravity statements (API, SPGR or WATSONK) must follow the distillation data statement after the PROPERTY statement. AVERAGE is required; DATA is optional because PRO/II generates a gravity curve from the distillation data and the average gravity when it is omitted.',
        parameters: ['AVERAGE', 'DATA', 'STREAM'],
        syntax: 'API AVERAGE= value, {STREAM= sid}, SPGR or {DATA= pct, value / ...}',
        example: 'API STRM=V6, AVERAGE=45'
    }],

    ['WATSONK', {
        keyword: 'WATSONK',
        category: 'property',
        description: 'Watson characterization factor (UOP K) of the assay. One of the gravity statements (API, SPGR or WATSONK) supplied after the distillation data statement; it characterises the paraffinic or aromatic nature of the fluid.',
        parameters: ['AVERAGE'],
        syntax: 'WATSONK AVERAGE= value',
        example: 'WATSONK STRM=V6, AVERAGE=12.5'
    }],

    ['STRM', {
        keyword: 'STRM',
        category: 'property',
        description: 'Four-character abbreviation of STREAM. Most PRO/II keywords may be abbreviated to their first four characters and only those four need to be spelled correctly, so `STRM=` and `STREAM=` are equivalent. Names the stream a STREAM DATA statement applies to.',
        parameters: [],
        syntax: 'STRM= sid',
        example: 'TBP STRM=UCOF, DATA= 0.5, 495 / 99.5, 724'
    }],

    ['REFSTREAM', {
        keyword: 'REFSTREAM',
        category: 'property',
        description: 'Reference stream of a target stream. The source (referenced) stream supplies any data missing from the target, so the target depends on it to acquire its missing data. This is common for heat exchanger side streams. PROPERTY must be the first statement of a referencing stream, and COMPOSITION, PHASE and LFRACTION may not be given on a target stream. Abbreviated REFS.',
        parameters: ['REFSTREAM', 'NAME', 'SET', 'TEMP', 'PRESSURE', 'RATE'],
        syntax: 'PROPERTY STREAM= sid, REFSTREAM= sid, {NAME= text}, {SET=setid}\n         {TEMP(utemp)= value, PRESSURE(upres)= value},\n         {RATE(ubasis, urate)= value or RATE(LV or GV, urate, ASTD)= value}',
        example: 'PROPERTY STRM=DUF1, REFSTREAM=RIN, TEMP=357.2, PRESSURE=0.01'
    }],

    ['REFS', {
        keyword: 'REFS',
        category: 'property',
        description: 'Four-character abbreviation of REFSTREAM. Names the source stream that supplies data missing from this stream. See REFSTREAM for the full rules.',
        parameters: [],
        syntax: 'REFS= sid',
        example: 'PROP STRM=DUF1, REFS=RIN, TEMP=357.2, PRES=0.01'
    }],

    ['STREAM', {
        keyword: 'STREAM',
        category: 'property',
        description: 'Stream identifier. Names a process stream for use in unit operations and reporting.',
        syntax: 'STREAM=name',
        example: 'STREAM=FEED1'
    }],
    
    ['METHOD', {
        keyword: 'METHOD',
        category: 'parameter',
        description: 'Thermodynamic method specification. Defines the calculation method for properties and phase equilibrium.',
        syntax: 'METHOD SYSTEM=method, SET=set',
        example: 'METHOD SYSTEM=SRK, SET=SRK01'
    }],
    
    ['SYSTEM', {
        keyword: 'SYSTEM',
        category: 'parameter',
        description: 'System-level keyword for thermodynamic method selection.',
        syntax: 'SYSTEM=method_name',
        example: 'SYSTEM=SRK'
    }],
    
    ['SET', {
        keyword: 'SET',
        category: 'parameter',
        description: 'Thermodynamic set identifier. Associates parameters with a specific method set.',
        syntax: 'SET=set_name',
        example: 'SET=SRK01'
    }],
]);

/**
 * Get documentation for a keyword
 */
export function getKeywordDoc(keyword: string): KeywordDoc | undefined {
    return KEYWORD_DOCS.get(keyword.toUpperCase());
}

/**
 * Format keyword documentation for hover display
 */
export function formatHoverDoc(doc: KeywordDoc): string {
    let markdown = `### ${doc.keyword}\n\n`;
    
    // Category badge
    const categoryEmoji = {
        'unit-operation': '⚙️',
        'parameter': '🔧',
        'section': '📋',
        'method': '🧪',
        'property': '📊'
    };
    markdown += `${categoryEmoji[doc.category]} *${doc.category}*\n\n`;
    
    // Description
    markdown += `${doc.description}\n\n`;
    
    // Syntax
    if (doc.syntax) {
        markdown += `**Syntax:**\n\`\`\`proii\n${doc.syntax}\n\`\`\`\n\n`;
    }
    
    // Parameters
    if (doc.parameters && doc.parameters.length > 0) {
        markdown += `**Common Parameters:** ${doc.parameters.join(', ')}\n\n`;
    }
    
    // Example
    if (doc.example) {
        markdown += `**Example:**\n\`\`\`proii\n${doc.example}\n\`\`\`\n\n`;
    }
    
    markdown += `---\n*PRO/II LSP v2.0*`;
    
    return markdown;
}

/**
 * Get all keywords for completion
 */
export function getAllKeywords(): string[] {
    return Array.from(KEYWORD_DOCS.keys());
}

/**
 * Search keywords by prefix
 */
export function searchKeywords(prefix: string): KeywordDoc[] {
    const upperPrefix = prefix.toUpperCase();
    return Array.from(KEYWORD_DOCS.values())
        .filter(doc => doc.keyword.startsWith(upperPrefix));
}
