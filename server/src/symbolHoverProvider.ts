/**
 * Enhanced Hover Provider for PRO/II Language Server
 * Provides hover information for streams and components
 */

import { Hover, MarkupContent, MarkupKind } from 'vscode-languageserver/node';
import { SymbolTable, SymbolKind } from './symbolTable';

/**
 * Create hover content for stream symbols
 */
export function createStreamHover(symbolTable: SymbolTable, streamName: string): Hover | null {
    const symbol = symbolTable.getStream(streamName);
    
    if (!symbol || symbol.kind !== SymbolKind.STREAM) {
        return null;
    }

    const markdown: string[] = [];
    
    // Title with stream icon
    markdown.push(`### ℹ️ Stream: ${symbol.name}\n`);
    
    // Description (from NAME statements)
    if (symbol.metadata?.description) {
        markdown.push(`**${symbol.metadata.description}**\n`);
    }
    
    // Properties table
    const meta = symbol.metadata;
    const hasProps = !!meta && (
        meta.temp !== undefined ||
        meta.pres !== undefined ||
        meta.rate !== undefined ||
        meta.phase !== undefined ||
        (meta.composition?.length ?? 0) > 0 ||
        !!meta.boilingCurve ||
        !!meta.gravity ||
        !!meta.mwCurve
    );
    if (hasProps && meta) {
        markdown.push(`| Property | Value |`);
        markdown.push(`|----------|-------|`);

        if (meta.temp !== undefined) {
            markdown.push(`| **Temperature** | ${meta.temp} °C |`);
        }

        if (meta.pres !== undefined) {
            markdown.push(`| **Pressure** | ${meta.pres} bar |`);
        }

        if (meta.rate !== undefined) {
            const unit = meta.rateUnit || 'kg/hr';
            markdown.push(`| **Rate** | ${meta.rate} ${unit} |`);
        }

        if (meta.phase) {
            markdown.push(`| **Phase** | ${meta.phase} |`);
        }

        if (meta.composition && meta.composition.length > 0) {
            const basis = meta.compositionBasis ? ` (${meta.compositionBasis})` : '';
            markdown.push(`| **Components** | ${meta.composition.length} specified${basis} |`);
        }

        if (meta.boilingCurve) {
            const curve = meta.boilingCurve;
            markdown.push(`| **${curve.type} curve** | ${curve.points.length} points (${curve.basis === 'WT' ? 'weight' : 'liquid volume'} basis) |`);
        }

        if (meta.gravity) {
            const gravity = meta.gravity;
            const parts: string[] = [];
            if (gravity.average !== undefined) parts.push(`avg ${gravity.average}`);
            if (gravity.points) parts.push(`${gravity.points.length}-point curve`);
            if (gravity.stream) parts.push(`from ${gravity.stream}`);
            markdown.push(`| **${gravity.type}** | ${parts.join(', ') || 'specified'} |`);
        }

        if (meta.mwCurve) {
            const mw = meta.mwCurve;
            const parts: string[] = [];
            if (mw.points.length > 0) parts.push(`${mw.points.length}-point curve`);
            if (mw.average !== undefined) parts.push(`avg ${mw.average}`);
            if (mw.stream) parts.push(`from ${mw.stream}`);
            markdown.push(`| **MW** | ${parts.join(', ') || 'specified'} |`);
        }

        markdown.push('');
    }

    // Distillation curve, drawn as a compact table.
    if (meta?.boilingCurve) {
        const curve = meta.boilingCurve;
        const unit = curve.temperatureUnit ? ` ${curve.temperatureUnit}` : '';
        const shown = curve.points.slice(0, 12);

        markdown.push(`**${curve.type}** — true boiling point at ${curve.pressure ?? 760} mmHg:`);
        markdown.push('| % distilled | Boiling point |');
        markdown.push('|-------------|---------------|');
        for (const point of shown) {
            markdown.push(`| ${point.percent} | ${point.value}${unit} |`);
        }
        if (curve.points.length > shown.length) {
            markdown.push(`| *… ${curve.points.length - shown.length} more* | |`);
        }
        markdown.push('');
    }

    // Composition detail, truncated so hover stays readable.
    if (meta?.composition && meta.composition.length > 0) {
        const shown = meta.composition.slice(0, 12);
        markdown.push(`**Composition${meta.compositionBasis ? ` (${meta.compositionBasis})` : ''}:**`);
        markdown.push('```');
        for (const pair of shown) {
            markdown.push(`${String(pair.index).padStart(3)}  ${pair.value}`);
        }
        if (meta.composition.length > shown.length) {
            markdown.push(`... ${meta.composition.length - shown.length} more`);
        }
        markdown.push('```');
        markdown.push('');
    }
    
    // Usage information
    const feedRefs = symbol.references.filter(r => r.context === 'feed').length;
    const prodRefs = symbol.references.filter(r => r.context === 'product').length;
    
    if (feedRefs > 0 || prodRefs > 0) {
        markdown.push(`**Usage:**`);
        if (feedRefs > 0) {
            markdown.push(`- Used as feed ${feedRefs} time(s)`);
        }
        if (prodRefs > 0) {
            markdown.push(`- Used as product ${prodRefs} time(s)`);
        }
        markdown.push('');
    }
    
    markdown.push(`💡 *Defined at line ${symbol.definedAt.line}*`);

    const content: MarkupContent = {
        kind: MarkupKind.Markdown,
        value: markdown.join('\n')
    };

    return {
        contents: content
    };
}

/**
 * Create hover content for component symbols
 */
export function createComponentHover(symbolTable: SymbolTable, componentName: string): Hover | null {
    const symbol = symbolTable.getSymbol(componentName);
    
    if (!symbol || symbol.kind !== SymbolKind.COMPONENT) {
        return null;
    }

    const markdown: string[] = [];
    
    // Title with component icon
    markdown.push(`### 🧪 Component: ${symbol.name}\n`);
    
    // Properties table
    markdown.push(`| Property | Value |`);
    markdown.push(`|----------|-------|`);
    markdown.push(`| **Index** | ${symbol.metadata?.libid || 'N/A'} |`);
    markdown.push(`| **Name** | ${symbol.metadata?.componentName || symbol.name} |`);
    
    if (symbol.metadata?.type) {
        markdown.push(`| **Type** | ${symbol.metadata.type} |`);
    }
    
    if (symbol.metadata?.formula) {
        markdown.push(`| **Formula** | ${symbol.metadata.formula} |`);
    }
    
    if (symbol.metadata?.molecularWeight) {
        markdown.push(`| **Molecular Weight** | ${symbol.metadata.molecularWeight} g/mol |`);
    }
    
    markdown.push('');
    markdown.push(`💡 *Hover over any component name to see its properties*`);

    const content: MarkupContent = {
        kind: MarkupKind.Markdown,
        value: markdown.join('\n')
    };

    return {
        contents: content
    };
}

/**
 * Create hover content for unit operation symbols
 */
export function createUnitOperationHover(symbolTable: SymbolTable, unitName: string): Hover | null {
    const symbol = symbolTable.getUnit(unitName);
    
    if (!symbol || symbol.kind !== SymbolKind.UNIT) {
        return null;
    }

    const markdown: string[] = [];
    
    // Title with unit icon
    markdown.push(`### ⚙️ Unit Operation: ${symbol.name}\n`);
    
    if (symbol.metadata?.unitType) {
        markdown.push(`**Type**: ${symbol.metadata.unitType}\n`);
    }
    
    markdown.push(`💡 *Defined at line ${symbol.definedAt.line}*`);

    const content: MarkupContent = {
        kind: MarkupKind.Markdown,
        value: markdown.join('\n')
    };

    return {
        contents: content
    };
}

/**
 * Main hover provider that delegates to specific handlers
 */
export function provideHover(
    symbolTable: SymbolTable,
    word: string,
    preferredKind?: 'stream' | 'unit' | 'component'
): Hover | null {
    const upperWord = word.toUpperCase();
    let symbol = preferredKind
        ? (preferredKind === 'stream'
            ? symbolTable.getStream(upperWord)
            : preferredKind === 'unit'
                ? symbolTable.getUnit(upperWord)
                : symbolTable.getSymbol(upperWord))
        : symbolTable.getSymbol(upperWord);

    if (!symbol && /^\d+$/.test(word)) {
        const componentId = Number.parseInt(word, 10);
        const component = symbolTable
            .getAllSymbols()
            .find(candidate =>
                candidate.kind === SymbolKind.COMPONENT &&
                candidate.metadata?.libid === componentId
            );

        if (component) {
            return createComponentHover(symbolTable, component.name);
        }
    }

    if (!symbol) {
        return null;
    }
    
    switch (symbol.kind) {
        case SymbolKind.STREAM:
            return createStreamHover(symbolTable, upperWord);
        case SymbolKind.COMPONENT:
            return createComponentHover(symbolTable, upperWord);
        case SymbolKind.UNIT:
            return createUnitOperationHover(symbolTable, upperWord);
        default:
            return null;
    }
}
