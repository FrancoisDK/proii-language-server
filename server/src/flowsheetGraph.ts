/**
 * PRO/II Flowsheet Graph
 *
 * Builds a directed graph of unit operations connected by process streams and
 * reports structural problems that are hard to spot by eye:
 *
 *   - disconnected sub-flowsheets (islands of units with no shared stream)
 *   - units with no feed (orphan sources)
 *   - units with no product (dead ends)
 *   - streams produced but never consumed (unused products)
 *   - streams consumed but never produced (missing sources)
 *   - recycle loops (tear streams)
 */

import { ProgramNode, UnitOperationNode, ParameterNode } from './ast';

export interface UnitNode {
    uid: string;
    unitType: string;
    line: number;
    feeds: string[];
    products: string[];
}

export interface FlowsheetGraph {
    units: Map<string, UnitNode>;
    /** stream name → units that produce it */
    producers: Map<string, string[]>;
    /** stream name → units that consume it */
    consumers: Map<string, string[]>;
}

export interface FlowsheetIssue {
    code: string;
    message: string;
    line: number;
    severity: 'error' | 'warning' | 'info';
}

/**
 * Unit operations that legitimately have no process connections. They are
 * excluded from connectivity and feed/product checks.
 *
 *   STCALC / CALCULATOR / CALC  calculation blocks
 *   CONTROLLER                  specification/vary pairs, no streams
 *   HCURVE                      heating/cooling curve definitions
 */
const CONNECTIONLESS_UNITS = new Set([
    'STCALC', 'CALCULATOR', 'CALC', 'CONTROLLER', 'HCURVE'
]);

/**
 * Heat-exchanger side statements. `HOT FEED=A M=B` consumes A and produces B
 * on the hot side; `COLD FEED=C M=D` does the same on the cold side.
 */
const HX_SIDE_STATEMENT = /^(HOT|COLD)\b/i;

export interface FlowsheetOptions {
    /** Master switch for all flowsheet checks. Defaults to true. */
    enabled?: boolean;
    /**
     * Report streams that leave the flowsheet without being consumed. Final
     * products are normally unconsumed, so this is off by default.
     */
    reportUnconsumedProducts?: boolean;
    /**
     * Report streams that enter the flowsheet without being produced. Fresh
     * feeds are normally unproduced, so this is off by default.
     */
    reportMissingSources?: boolean;
    /** Report recycle loops (tear streams). Off by default. */
    reportRecycles?: boolean;
}

/**
 * Render a parameter node back to text so HOT/COLD side statements can be
 * scanned for their `FEED=` and `M=` stream names.
 */
function parameterText(parameter: ParameterNode): string {
    const parts: string[] = [parameter.name?.name ?? ''];

    const render = (value: any): string => {
        if (!value) return '';
        if (value.type === 'List') {
            return (value.values ?? []).map(render).join(',');
        }
        if (value.type === 'Identifier') return value.name ?? '';
        if (value.type === 'Number') return String(value.raw ?? value.value ?? '');
        if (value.type === 'String') return value.value ?? '';
        return '';
    };

    parts.push(render(parameter.value));
    return parts.join('=');
}

/**
 * Stream names assigned to a key in a HOT/COLD side statement.
 *
 *   HOT FEED=HHPL M=HFXO   →  extractSideStreams(text, 'FEED') = ['HHPL']
 *                             extractSideStreams(text, 'M')    = ['HFXO']
 */
function extractSideStreams(text: string, key: string): string[] {
    const result: string[] = [];
    const re = new RegExp(`\\b${key}\\s*=\\s*([A-Za-z][A-Za-z0-9_-]*)`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
        result.push(match[1].toUpperCase());
    }
    return result;
}

/** Build the flowsheet graph from a parsed program. */
export function buildFlowsheetGraph(ast: ProgramNode): FlowsheetGraph {
    const units = new Map<string, UnitNode>();
    const producers = new Map<string, string[]>();
    const consumers = new Map<string, string[]>();

    const push = (map: Map<string, string[]>, key: string, value: string) => {
        const list = map.get(key);
        if (list) {
            if (!list.includes(value)) list.push(value);
        } else {
            map.set(key, [value]);
        }
    };

    for (const section of ast.sections) {
        if (section.sectionType !== 'UNIT_OPERATIONS') continue;

        for (const stmt of section.statements) {
            if (stmt.type !== 'UnitOperation') continue;

            const unit = stmt as UnitOperationNode;
            const uid = unit.uid?.name?.toUpperCase();
            if (!uid) continue;

            const feeds = unit.feedStreams.map(f => f.streamName.name.toUpperCase());
            const products = unit.productStreams.map(p => p.streamName.name.toUpperCase());

            // Heat exchangers declare their streams on HOT / COLD side
            // statements rather than FEED / PRODUCT:
            //     HOT  FEED=HHPL M=HFXO
            //     COLD FEED=FPOU M=FHXO
            for (const parameter of unit.parameters) {
                const name = parameter.name?.name?.toUpperCase();
                if (!name || !HX_SIDE_STATEMENT.test(name)) continue;

                const text = parameterText(parameter);
                for (const stream of extractSideStreams(text, 'FEED')) feeds.push(stream);
                for (const stream of extractSideStreams(text, 'M')) products.push(stream);
            }

            units.set(uid, {
                uid,
                unitType: unit.statementType,
                line: unit.startLine,
                feeds: [...new Set(feeds)],
                products: [...new Set(products)]
            });

            for (const s of new Set(feeds)) push(consumers, s, uid);
            for (const s of new Set(products)) push(producers, s, uid);
        }
    }

    return { units, producers, consumers };
}

/**
 * Find weakly-connected components of the flowsheet.
 * Two units are connected when they share a stream (one produces, one consumes).
 *
 * Calculation blocks (STCALC, CALCULATOR) have no process connections of their
 * own, so they are not reported as members of a component — but they still
 * *connect* the units around them, because a STCALC that turns R1OU into R2IN
 * is a real link in the flowsheet.
 */
export function findConnectedComponents(graph: FlowsheetGraph): string[][] {
    const parent = new Map<string, string>();

    const find = (x: string): string => {
        let root = x;
        while (parent.get(root) !== root) root = parent.get(root)!;
        // path compression
        let cur = x;
        while (parent.get(cur) !== root) {
            const next = parent.get(cur)!;
            parent.set(cur, root);
            cur = next;
        }
        return root;
    };

    const union = (a: string, b: string) => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent.set(ra, rb);
    };

    // Every unit participates in the union-find, including calculation blocks.
    for (const uid of graph.units.keys()) parent.set(uid, uid);

    for (const [stream, prods] of graph.producers) {
        const cons = graph.consumers.get(stream) || [];
        for (const p of prods) {
            for (const c of cons) {
                if (parent.has(p) && parent.has(c)) union(p, c);
            }
        }
    }

    // Only reportable units become component members.
    const groups = new Map<string, string[]>();
    for (const unit of graph.units.values()) {
        if (CONNECTIONLESS_UNITS.has(unit.unitType)) continue;
        const root = find(unit.uid);
        const list = groups.get(root);
        if (list) list.push(unit.uid);
        else groups.set(root, [unit.uid]);
    }

    return [...groups.values()].sort((a, b) => b.length - a.length);
}

/**
 * Detect recycle loops (tear streams).
 *
 * A stream is a recycle when its producer and consumer belong to the same
 * strongly-connected component of the unit graph — that is, the stream lies on
 * a cycle. Merely being able to reach the producer is not enough: in a large
 * connected flowsheet almost every unit can reach almost every other unit.
 */
export function findRecycleStreams(graph: FlowsheetGraph): string[] {
    // Build unit → downstream units via produced streams.
    const downstream = new Map<string, Set<string>>();
    for (const uid of graph.units.keys()) downstream.set(uid, new Set());

    for (const [stream, prods] of graph.producers) {
        const cons = graph.consumers.get(stream) || [];
        for (const p of prods) {
            for (const c of cons) {
                if (p !== c) downstream.get(p)?.add(c);
            }
        }
    }

    // Tarjan's strongly-connected components.
    const index = new Map<string, number>();
    const low = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const componentOf = new Map<string, number>();
    let counter = 0;
    let componentCount = 0;

    const strongConnect = (v: string) => {
        index.set(v, counter);
        low.set(v, counter);
        counter++;
        stack.push(v);
        onStack.add(v);

        for (const w of downstream.get(v) || []) {
            if (!index.has(w)) {
                strongConnect(w);
                low.set(v, Math.min(low.get(v)!, low.get(w)!));
            } else if (onStack.has(w)) {
                low.set(v, Math.min(low.get(v)!, index.get(w)!));
            }
        }

        if (low.get(v) === index.get(v)) {
            let w: string;
            do {
                w = stack.pop()!;
                onStack.delete(w);
                componentOf.set(w, componentCount);
            } while (w !== v);
            componentCount++;
        }
    };

    for (const uid of graph.units.keys()) {
        if (!index.has(uid)) strongConnect(uid);
    }

    const recycles: string[] = [];
    for (const [stream, prods] of graph.producers) {
        const cons = graph.consumers.get(stream) || [];
        for (const p of prods) {
            for (const c of cons) {
                if (p === c) {
                    // A unit that feeds itself is a recycle by definition.
                    recycles.push(stream);
                } else if (componentOf.get(p) !== undefined &&
                           componentOf.get(p) === componentOf.get(c)) {
                    recycles.push(stream);
                }
            }
        }
    }

    return [...new Set(recycles)].sort();
}

/** Analyse the flowsheet and return structural issues. */
export function analyseFlowsheet(
    ast: ProgramNode,
    options: FlowsheetOptions = {}
): FlowsheetIssue[] {
    const graph = buildFlowsheetGraph(ast);
    const issues: FlowsheetIssue[] = [];

    if (options.enabled === false) return issues;
    if (graph.units.size === 0) return issues;

    // ── Disconnected sub-flowsheets ─────────────────────────────────────────
    const components = findConnectedComponents(graph);
    if (components.length > 1) {
        // Report every component after the largest one.
        for (const group of components.slice(1)) {
            const first = graph.units.get(group[0]);
            if (!first) continue;
            issues.push({
                code: 'disconnected-flowsheet',
                message:
                    `Unit '${group[0]}' is not connected to the main flowsheet ` +
                    `(${group.length} unit${group.length === 1 ? '' : 's'} in this group: ${group.join(', ')})`,
                line: first.line,
                severity: 'warning'
            });
        }
    }

    // ── Units with no feed / no product ─────────────────────────────────────
    for (const unit of graph.units.values()) {
        if (CONNECTIONLESS_UNITS.has(unit.unitType)) continue;

        if (unit.feeds.length === 0) {
            issues.push({
                code: 'unit-without-feed',
                message: `${unit.unitType} '${unit.uid}' has no feed stream`,
                line: unit.line,
                severity: 'warning'
            });
        }
        if (unit.products.length === 0) {
            issues.push({
                code: 'unit-without-product',
                message: `${unit.unitType} '${unit.uid}' has no product stream`,
                line: unit.line,
                severity: 'warning'
            });
        }
    }

    // ── Streams produced but never consumed ─────────────────────────────────
    // Final products legitimately leave the flowsheet, so this is opt-in.
    if (options.reportUnconsumedProducts) {
        for (const [stream, prods] of graph.producers) {
            if (graph.consumers.has(stream)) continue;
            const producer = graph.units.get(prods[0]);
            if (!producer) continue;
            issues.push({
                code: 'unconsumed-product',
                message: `Stream '${stream}' is produced by '${prods[0]}' but never consumed`,
                line: producer.line,
                severity: 'info'
            });
        }
    }

    // ── Streams consumed but never produced ─────────────────────────────────
    // Fresh feeds legitimately enter the flowsheet, so this is opt-in.
    if (options.reportMissingSources) {
        for (const [stream, cons] of graph.consumers) {
            if (graph.producers.has(stream)) continue;
            const consumer = graph.units.get(cons[0]);
            if (!consumer) continue;
            issues.push({
                code: 'missing-source',
                message: `Stream '${stream}' is consumed by '${cons[0]}' but never produced`,
                line: consumer.line,
                severity: 'warning'
            });
        }
    }

    // ── Recycle loops ───────────────────────────────────────────────────────
    if (options.reportRecycles) {
        for (const stream of findRecycleStreams(graph)) {
            const producer = graph.units.get((graph.producers.get(stream) || [])[0]);
            if (!producer) continue;
            issues.push({
                code: 'recycle-stream',
                message: `Stream '${stream}' forms a recycle loop (tear stream)`,
                line: producer.line,
                severity: 'info'
            });
        }
    }

    return issues;
}
