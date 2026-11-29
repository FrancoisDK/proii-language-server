/**
 * Rich Keyword Hover Provider for PRO/II Language Server
 * Provides detailed hover tooltips using the full unit operations, thermo methods,
 * and parameters data ported from the PRO/II VS Code extension v1.
 */

import { Hover, MarkupContent, MarkupKind } from 'vscode-languageserver/node';
import { UNIT_OPERATIONS, UnitOperationData } from './data/unitOperations';
import { THERMO_METHODS, ThermoMethodData } from './data/thermoMethods';
import { PARAMETERS, ParameterData } from './data/parameters';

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
