/**
 * Rich Keyword Hover Provider for PRO/II Language Server
 * Provides detailed hover tooltips using the full unit operations, thermo methods,
 * and parameters data ported from the PRO/II VS Code extension v1.
 */

import { Hover, MarkupContent, MarkupKind } from 'vscode-languageserver/node';
import { UNIT_OPERATIONS, UnitOperationData } from './data/unitOperations';
import { THERMO_METHODS, ThermoMethodData } from './data/thermoMethods';
import { PARAMETERS, ParameterData } from './data/parameters';
import { stripComment, endsWithContinuation } from './statementScanner';

const PROPERTY_REPORT_LEVELS: ReadonlyMap<string, string> = new Map([
    ['BRIEF', 'Basic column profile: vapor and liquid flow rates, temperatures, pressures, and duties.'],
    ['PART', 'Everything in BRIEF, plus molecular weights, actual densities, and volumetric flow rates.'],
    ['ALL', 'Everything in PART, plus enthalpy flows and standard densities.']
]);

export function getColumnReportHover(lines: string[], line: number, start: number, word: string): Hover | null {
    const keyword = word.toUpperCase();
    const isOption = /^PROPTABLES?$/.test(keyword);
    if (!isOption && !PROPERTY_REPORT_LEVELS.has(keyword)) return null;

    const code = stripComment(lines[line] ?? '');
    if (code.slice(start, start + word.length).toUpperCase() !== keyword) return null;

    let owner = line;
    while (owner > 0 && endsWithContinuation(lines[owner - 1])) owner--;
    if (!/^\s*PRINT\b/i.test(stripComment(lines[owner] ?? ''))) return null;

    if (isOption && /^\s*=/.test(code.slice(start + word.length))) {
        const levels = [...PROPERTY_REPORT_LEVELS].map(([name, description]) => `- \`${name}\`: ${description}`);
        return makeHover(`### PROPTABLES — Column property report\n\nUse \`PROPTABLES=level\` or \`PROPTABLE=level\` in a column \`PRINT\` statement.\n\n${levels.join('\n')}`);
    }

    const prefix = lines.slice(owner, line).map(l => stripComment(l).replace(/\/?&\s*$/, '')).join(' ') + ' ' + code.slice(0, start);
    const level = PROPERTY_REPORT_LEVELS.get(keyword);
    return level && /\bPROPTABLES?\s*=\s*$/i.test(prefix)
        ? makeHover(`### ${keyword} — Column property report\n\n${level}`)
        : null;
}

const TRAY_TYPES: ReadonlyMap<string, string> = new Map([
    ['VALVE', 'Selects valve trays of type V1, the general-purpose valve design for decks up to 3/8 inch thick.'],
    ['V1', 'Selects valve trays of type V1. This is synonymous with `VALVE`.'],
    ['V4', 'Selects V4 valve trays. Their venturi-shaped openings reduce pressure drop; maximum deck thickness is 10 gauge.'],
    ['SIEVE', 'Selects sieve trays, which use perforations in the deck.'],
    ['CAP', 'Selects bubble-cap trays.']
]);

export function getTraySizingHover(lines: string[], line: number, start: number, word: string): Hover | null {
    const keyword = word.toUpperCase();
    const trayType = TRAY_TYPES.get(keyword);
    if (!trayType && !/^(TSIZE|TRATE|SECTION|PASSES|SPACING|DPCALC)$/.test(keyword)) return null;

    const code = stripComment(lines[line] ?? '');
    const before = code.slice(0, start);
    const after = code.slice(start + word.length);
    if (code.slice(start, start + word.length).toUpperCase() !== keyword) return null;

    let owner = line;
    while (owner > 0 && endsWithContinuation(lines[owner - 1])) owner--;
    const statement = stripComment(lines[owner] ?? '').match(/^\s*(TSIZE|TRATE)(?=\s|$)/i)?.[1]?.toUpperCase();
    if (!statement) return null;

    if (keyword === statement && owner === line && !before.trim()) {
        return makeHover(statement === 'TSIZE'
            ? '### TSIZE — Tray sizing\n\nSizes trays for a column section. Use `SECTION` to limit the sizing to a tray range, or omit it to size the entire column.'
            : '### TRATE — Tray rating\n\nRates existing trays for a column section using the specified tray diameter and configuration.');
    }

    if (/^\s*(?:\([^)]*\)\s*)?=/.test(after) &&
        /(?:^\s*(?:(?:TSIZE|TRATE)\s+)?|,\s*)$/i.test(before)) {
        switch (keyword) {
            case 'SECTION':
                return makeHover('### SECTION(idno) — Column tray range\n\nThe two values identify the top and bottom trays, inclusive. All trays in a section share the same configuration. Sections are numbered from top to bottom; if `idno` is omitted, the next available integer is used. Without `SECTION`, the range is the entire column. RATEFRAC sections contain only rate-based, non-equilibrium segments.');
            case 'PASSES':
                return makeHover(`### PASSES — Liquid flow paths\n\n${statement === 'TSIZE' ? 'For sizing, use 1, 2, or 4 passes.' : 'For rating, use 1 through 5 passes.'} The default is chosen to keep liquid flow in gpm per inch of downcomer width below 8. RATEFRAC always uses one pass.`);
            case 'SPACING':
                return makeHover('### SPACING — Tray spacing\n\n`SPACING(TRAY, unit)` sets the center-to-center tray spacing. The default is 24 inches or 610 mm.');
            case 'DPCALC':
                return makeHover('### DPCALC — Tray hydraulics during solution\n\nWithout this option, tray hydraulics are calculated at output time. With it, hydraulics are calculated during the flowsheet solution and flooding results are available to controllers. A positive value divides the calculated pressure drop per theoretical tray before it is applied to the column pressure profile. For 8 theoretical trays and 10 actual trays, use `DPCALC=0.8`. A value of `0` calculates hydraulics without updating the pressure profile. Not available in RATEFRAC.');
        }
    }

    if (!trayType) return null;

    const qualifier = before.match(/\b(DIAMETER|THICKNESS|MATERIAL)\s*\(\s*$/i)?.[1]?.toUpperCase();
    if (keyword === 'VALVE' && qualifier && /^\s*[,)]/.test(after)) {
        return makeHover(`### VALVE — Tray valve qualifier\n\nIn \`${statement}\`, \`${qualifier}\` applies to the valves on the tray, not a standalone valve unit.`);
    }

    if (!/(?:^\s*(?:(?:TSIZE|TRATE)\s+)?|,\s*)$/i.test(before) ||
        !/^\s*(?:[,/&]|$)/.test(after)) return null;

    return makeHover(`### ${keyword} — Tray type\n\n${trayType}`);
}

/**
 * Try to produce a rich hover for a given word.
 * Returns null if no rich data is available.
 */
export function getRichKeywordHover(word: string): Hover | null {
    const upper = word.toUpperCase();

    if (UNIT_OPERATIONS[upper]) {
        return createUnitOpHover(upper, UNIT_OPERATIONS[upper]);
    }

    if (THERMO_METHODS[upper]) {
        return createThermoHover(upper, THERMO_METHODS[upper]);
    }

    if (PARAMETERS[upper]) {
        return createParameterHover(upper, PARAMETERS[upper]);
    }

    return null;
}

// ─── Unit Operation Hover ─────────────────────────────────────────────────────

function createUnitOpHover(name: string, data: UnitOperationData): Hover {
    const lines: string[] = [];

    lines.push(`### ⚙️ ${name}\n`);
    lines.push(`**${data.description}**\n`);

    if (data.types && data.types.length > 0) {
        lines.push(`**Types:**`);
        data.types.forEach((t: string) => lines.push(`- ${t}`));
        lines.push('');
    }

    if (data.parameters.required.length > 0) {
        lines.push(`**Required:** \`${data.parameters.required.join('`, `')}\`\n`);
    }
    if (data.parameters.optional.length > 0) {
        lines.push(`**Optional:** \`${data.parameters.optional.join('`, `')}\`\n`);
    }

    if (data.example) {
        lines.push(`**Example:**\n\`\`\`proii\n${data.example}\n\`\`\``);
    }

    if (data.notes) {
        lines.push(`\n💡 **Note:** ${data.notes}`);
    }

    return makeHover(lines.join('\n'));
}

// ─── Thermo Method Hover ──────────────────────────────────────────────────────

function createThermoHover(name: string, data: ThermoMethodData): Hover {
    const lines: string[] = [];

    lines.push(`### 🧪 ${name}\n`);
    lines.push(`**${data.name}**\n`);

    if (data.model_type) {
        lines.push(`*${data.model_type}*\n`);
    }

    lines.push(`**Best For:** ${data.suited_for}\n`);
    lines.push(`**Range:** ${data.range}\n`);

    if (data.applications && data.applications.length > 0) {
        lines.push(`**Applications:**`);
        data.applications.forEach((app: string) => lines.push(`- ${app}`));
        lines.push('');
    }

    lines.push(`⚠️ **Avoid:** ${data.avoid}`);

    return makeHover(lines.join('\n'));
}

// ─── Parameter Hover ──────────────────────────────────────────────────────────

function createParameterHover(name: string, data: ParameterData): Hover {
    const lines: string[] = [];

    lines.push(`### 📊 ${name}\n`);
    lines.push(`**${data.description}**\n`);

    if (data.units && data.units.length > 0) {
        lines.push(`**Units:** ${data.units.join(', ')}\n`);
    }

    if (data.typical_range) {
        lines.push(`**Typical Range:** ${data.typical_range}\n`);
    }

    if (data.related && data.related.length > 0) {
        lines.push(`**Related:** \`${data.related.join('`, `')}\`\n`);
    }

    if (data.tip) {
        lines.push(`💡 **Tip:** ${data.tip}`);
    }

    if ((data as any).note) {
        lines.push(`\n📖 **Note:** ${(data as any).note}`);
    }

    return makeHover(lines.join('\n'));
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function makeHover(markdown: string): Hover {
    const content: MarkupContent = {
        kind: MarkupKind.Markdown,
        value: markdown
    };
    return { contents: content };
}
