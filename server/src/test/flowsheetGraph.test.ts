/**
 * Tests for the flowsheet graph: connectivity, recycle detection and the
 * structural diagnostics derived from them.
 */

import { Lexer } from '../lexer';
import { Parser } from '../parser';
import { SymbolTable } from '../symbolTable';
import { Validator } from '../validator';
import {
    buildFlowsheetGraph,
    findConnectedComponents,
    findRecycleStreams,
    analyseFlowsheet
} from '../flowsheetGraph';

function parse(text: string) {
    return new Parser(new Lexer(text).tokenize()).parse();
}

function graphOf(text: string) {
    return buildFlowsheetGraph(parse(text));
}

function validate(text: string, options = {}) {
    const ast = parse(text);
    const symbolTable = new SymbolTable();
    symbolTable.build(ast, text);
    return new Validator(ast, symbolTable, text, options).validate();
}

describe('Flowsheet graph construction', () => {
    it('records feeds and products per unit', () => {
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
`);
        const unit = graph.units.get('F1');
        expect(unit).toBeDefined();
        expect(unit!.feeds).toEqual(['A']);
        expect(unit!.products).toEqual(['B']);
        expect(graph.producers.get('B')).toEqual(['F1']);
        expect(graph.consumers.get('A')).toEqual(['F1']);
    });

    it('records a unit that both consumes and produces the same stream', () => {
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=A
`);
        expect(graph.producers.get('A')).toEqual(['F1']);
        expect(graph.consumers.get('A')).toEqual(['F1']);
    });
});

describe('Connected components', () => {
    it('reports a single component for a chain of units', () => {
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
FLASH UID=F2
  FEED B
  PROD M=C
`);
        const components = findConnectedComponents(graph);
        expect(components).toHaveLength(1);
        expect(components[0].sort()).toEqual(['F1', 'F2']);
    });

    it('reports separate components for unconnected units', () => {
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
FLASH UID=F2
  FEED C
  PROD M=D
`);
        const components = findConnectedComponents(graph);
        expect(components).toHaveLength(2);
    });

    it('excludes calculation blocks from connectivity', () => {
        const graph = graphOf(`
UNIT OPERATIONS
STCALC UID=S1
  FEED A
  PROD M=B
FLASH UID=F1
  FEED B
  PROD M=C
`);
        const components = findConnectedComponents(graph);
        expect(components).toHaveLength(1);
        expect(components[0]).toEqual(['F1']);
    });
});

describe('Recycle detection', () => {
    it('finds a two-unit recycle loop', () => {
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A, R2
  PROD M=R1
FLASH UID=F2
  FEED R1
  PROD M=R2
`);
        expect(findRecycleStreams(graph)).toEqual(['R1', 'R2']);
    });

    it('does not report a straight chain as a recycle', () => {
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
FLASH UID=F2
  FEED B
  PROD M=C
`);
        expect(findRecycleStreams(graph)).toEqual([]);
    });

    it('reports a unit that feeds itself', () => {
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A, SELF
  PROD M=SELF
`);
        expect(findRecycleStreams(graph)).toEqual(['SELF']);
    });

    it('does not report a stream merely because its consumer can reach its producer', () => {
        // F0 → F1 ⇄ F2. The F1/F2 pair is a recycle loop, but the feed from
        // F0 into F1 is a forward edge and must not be reported.
        const graph = graphOf(`
UNIT OPERATIONS
FLASH UID=F0
  FEED A
  PROD M=B
FLASH UID=F1
  FEED B, R2
  PROD M=R1
FLASH UID=F2
  FEED R1
  PROD M=R2
`);
        expect(findRecycleStreams(graph)).toEqual(['R1', 'R2']);
    });
});

describe('Flowsheet diagnostics', () => {
    it('reports a disconnected sub-flowsheet', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
FLASH UID=F2
  FEED C
  PROD M=D
`);
        const disconnected = errors.filter(e => e.code === 'disconnected-flowsheet');
        expect(disconnected).toHaveLength(1);
        expect(disconnected[0].message).toContain('F2');
    });

    it('reports a unit with no feed', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  PROD M=B
`);
        const noFeed = errors.filter(e => e.code === 'unit-without-feed');
        expect(noFeed).toHaveLength(1);
        expect(noFeed[0].message).toContain('F1');
    });

    it('reports a unit with no product', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
`);
        const noProduct = errors.filter(e => e.code === 'unit-without-product');
        expect(noProduct).toHaveLength(1);
        expect(noProduct[0].message).toContain('F1');
    });

    it('does not report calculation blocks as having no feed or product', () => {
        const errors = validate(`
UNIT OPERATIONS
STCALC UID=S1
  DEFINE X AS CALC=1
`);
        expect(errors.filter(e => e.code === 'unit-without-feed')).toHaveLength(0);
        expect(errors.filter(e => e.code === 'unit-without-product')).toHaveLength(0);
    });

    it('keeps stream-level checks off by default', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
`);
        expect(errors.filter(e => e.code === 'unconsumed-product')).toHaveLength(0);
        expect(errors.filter(e => e.code === 'missing-source')).toHaveLength(0);
        expect(errors.filter(e => e.code === 'recycle-stream')).toHaveLength(0);
    });

    it('reports unconsumed products when enabled', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
`, { reportUnconsumedProducts: true });
        const unconsumed = errors.filter(e => e.code === 'unconsumed-product');
        expect(unconsumed).toHaveLength(1);
        expect(unconsumed[0].message).toContain('B');
    });

    it('reports missing sources when enabled', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
`, { reportMissingSources: true });
        const missing = errors.filter(e => e.code === 'missing-source');
        expect(missing).toHaveLength(1);
        expect(missing[0].message).toContain('A');
    });

    it('reports recycle streams when enabled', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A, R2
  PROD M=R1
FLASH UID=F2
  FEED R1
  PROD M=R2
`, { reportRecycles: true });
        const recycles = errors.filter(e => e.code === 'recycle-stream');
        expect(recycles.map(e => e.message).join(' ')).toContain('R1');
    });

    it('maps issue severities onto diagnostic severities', () => {
        const errors = validate(`
UNIT OPERATIONS
FLASH UID=F1
  PROD M=B
`, { reportUnconsumedProducts: true });
        const noFeed = errors.find(e => e.code === 'unit-without-feed');
        const unconsumed = errors.find(e => e.code === 'unconsumed-product');
        expect(noFeed!.severity).toBe(2); // Warning
        expect(unconsumed!.severity).toBe(3); // Information
    });
});

describe('analyseFlowsheet', () => {
    it('returns no issues for a clean single-unit flowsheet', () => {
        const issues = analyseFlowsheet(parse(`
UNIT OPERATIONS
FLASH UID=F1
  FEED A
  PROD M=B
`));
        expect(issues).toEqual([]);
    });

    it('returns no issues when there are no unit operations', () => {
        expect(analyseFlowsheet(parse(''))).toEqual([]);
    });

    it('returns no issues when disabled', () => {
        const issues = analyseFlowsheet(
            parse(`
UNIT OPERATIONS
FLASH UID=F1
  PROD M=B
`),
            { enabled: false }
        );
        expect(issues).toEqual([]);
    });
});
