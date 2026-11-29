/**
 * PRO/II Language Server Configuration
 * Manages settings and configuration for the language server
 */

export interface ProIIConfig {
    columnLimiter: {
        enabled: boolean;
        columns: number;
        columnLimit: number;
        warnOnExceed: boolean;
        enableAutoFix: boolean;
        showRuler: boolean;
    };
    streamNames: {
        enabledLengths: number[];
        minLength: number;
        maxLength: number;
    };
    semanticTokens: {
        streamNames: boolean;
        unitOperations: boolean;
    };
    hover: {
        showExamples: boolean;
        showRanges: boolean;
    };
    completion: {
        snippets: boolean;
        autoInsertSnippets: boolean;
    };
    validation: {
        enabled: boolean;
        checkUndefinedStreams: boolean;
        checkUnusedStreams: boolean;
        checkDuplicateDefinitions: boolean;
        checkStreamHierarchy: boolean;
        checkFlowsheet: boolean;
        checkUnconsumedProducts: boolean;
        checkMissingSources: boolean;
        checkRecycles: boolean;
    };
    format: {
        tabSize: number;
        unitStartColumn: number;
        parameterStartColumn: number;
        valueColumn: number;
        commentColumn: number;
        alignComments: boolean;
    };
    inlayHints: {
        enabled: boolean;
        streamDescriptions: boolean;
        unitTypes: boolean;
        maxDescriptionLength: number;
    };
    codeLens: {
        enabled: boolean;
        showUnitSummary: boolean;
        showStreamUsage: boolean;
    };
}

/**
 * Default configuration
 */
export const DEFAULT_CONFIG: ProIIConfig = {
    columnLimiter: {
        enabled: true,
        columns: 80,
        columnLimit: 80,
        warnOnExceed: true,
        enableAutoFix: true,
        showRuler: true
    },
    streamNames: {
        enabledLengths: [3, 4, 5, 6],
        minLength: 3,
        maxLength: 6
    },
    semanticTokens: {
        streamNames: true,
        unitOperations: true
    },
    hover: {
        showExamples: true,
        showRanges: true
    },
    completion: {
        snippets: true,
        autoInsertSnippets: false
    },
    validation: {
        enabled: true,
        checkUndefinedStreams: true,
        checkUnusedStreams: true,
        checkDuplicateDefinitions: true,
        checkStreamHierarchy: true,
        checkFlowsheet: true,
        checkUnconsumedProducts: false,
        checkMissingSources: false,
        checkRecycles: false
    },
    format: {
        tabSize: 4,
        unitStartColumn: 3,
        parameterStartColumn: 5,
        valueColumn: 15,
        commentColumn: 43,
        alignComments: true
    },
    inlayHints: {
        enabled: false,
        streamDescriptions: true,
        unitTypes: true,
        maxDescriptionLength: 40
    },
    codeLens: {
        enabled: false,
        showUnitSummary: true,
        showStreamUsage: true
    }
};

/**
 * Configuration manager
 */
export class ConfigurationManager {
    private config: ProIIConfig = { ...DEFAULT_CONFIG };

    /**
     * Update configuration from user settings
     */
    public updateFromSettings(settings: any): void {
        if (!settings.proii) {
            this.config = { ...DEFAULT_CONFIG };
            return;
        }

        const proiiSettings = settings.proii;

        // Column limiter settings
        if (proiiSettings.columnLimiter) {
            this.config.columnLimiter.enabled = proiiSettings.columnLimiter.enabled ?? DEFAULT_CONFIG.columnLimiter.enabled;
            this.config.columnLimiter.columns = proiiSettings.columnLimiter.columns ?? DEFAULT_CONFIG.columnLimiter.columns;
            this.config.columnLimiter.columnLimit = proiiSettings.columnLimiter.columnLimit ?? DEFAULT_CONFIG.columnLimiter.columnLimit;
            this.config.columnLimiter.warnOnExceed = proiiSettings.columnLimiter.warnOnExceed ?? DEFAULT_CONFIG.columnLimiter.warnOnExceed;
            this.config.columnLimiter.enableAutoFix = proiiSettings.columnLimiter.enableAutoFix ?? DEFAULT_CONFIG.columnLimiter.enableAutoFix;
            this.config.columnLimiter.showRuler = proiiSettings.columnLimiter.showRuler ?? DEFAULT_CONFIG.columnLimiter.showRuler;
        }

        // Stream-name highlighting settings
        if (proiiSettings.streamNames) {
            this.config.streamNames.enabledLengths = proiiSettings.streamNames.enabledLengths ?? DEFAULT_CONFIG.streamNames.enabledLengths;
            this.config.streamNames.minLength = proiiSettings.streamNames.minLength ?? DEFAULT_CONFIG.streamNames.minLength;
            this.config.streamNames.maxLength = proiiSettings.streamNames.maxLength ?? DEFAULT_CONFIG.streamNames.maxLength;
        }

        // Semantic tokens settings
        if (proiiSettings.semanticTokens) {
            this.config.semanticTokens.streamNames = proiiSettings.semanticTokens.streamNames ?? DEFAULT_CONFIG.semanticTokens.streamNames;
            this.config.semanticTokens.unitOperations = proiiSettings.semanticTokens.unitOperations ?? DEFAULT_CONFIG.semanticTokens.unitOperations;
        }

        // Hover settings
        if (proiiSettings.hover) {
            this.config.hover.showExamples = proiiSettings.hover.showExamples ?? DEFAULT_CONFIG.hover.showExamples;
            this.config.hover.showRanges = proiiSettings.hover.showRanges ?? DEFAULT_CONFIG.hover.showRanges;
        }

        // Completion settings
        if (proiiSettings.completion) {
            this.config.completion.snippets = proiiSettings.completion.snippets ?? DEFAULT_CONFIG.completion.snippets;
            this.config.completion.autoInsertSnippets = proiiSettings.completion.autoInsertSnippets ?? DEFAULT_CONFIG.completion.autoInsertSnippets;
        }

        // Validation settings
        if (proiiSettings.validation) {
            this.config.validation.enabled = proiiSettings.validation.enabled ?? DEFAULT_CONFIG.validation.enabled;
            this.config.validation.checkUndefinedStreams = proiiSettings.validation.checkUndefinedStreams ?? DEFAULT_CONFIG.validation.checkUndefinedStreams;
            this.config.validation.checkUnusedStreams = proiiSettings.validation.checkUnusedStreams ?? DEFAULT_CONFIG.validation.checkUnusedStreams;
            this.config.validation.checkDuplicateDefinitions = proiiSettings.validation.checkDuplicateDefinitions ?? DEFAULT_CONFIG.validation.checkDuplicateDefinitions;
            this.config.validation.checkStreamHierarchy = proiiSettings.validation.checkStreamHierarchy ?? DEFAULT_CONFIG.validation.checkStreamHierarchy;
            this.config.validation.checkFlowsheet = proiiSettings.validation.checkFlowsheet ?? DEFAULT_CONFIG.validation.checkFlowsheet;
            this.config.validation.checkUnconsumedProducts = proiiSettings.validation.checkUnconsumedProducts ?? DEFAULT_CONFIG.validation.checkUnconsumedProducts;
            this.config.validation.checkMissingSources = proiiSettings.validation.checkMissingSources ?? DEFAULT_CONFIG.validation.checkMissingSources;
            this.config.validation.checkRecycles = proiiSettings.validation.checkRecycles ?? DEFAULT_CONFIG.validation.checkRecycles;
        }

        // Formatting settings
        if (proiiSettings.format) {
            this.config.format.tabSize = proiiSettings.format.tabSize ?? DEFAULT_CONFIG.format.tabSize;
            this.config.format.unitStartColumn = proiiSettings.format.unitStartColumn ?? DEFAULT_CONFIG.format.unitStartColumn;
            this.config.format.parameterStartColumn = proiiSettings.format.parameterStartColumn ?? DEFAULT_CONFIG.format.parameterStartColumn;
            this.config.format.valueColumn = proiiSettings.format.valueColumn ?? DEFAULT_CONFIG.format.valueColumn;
            this.config.format.commentColumn = proiiSettings.format.commentColumn ?? DEFAULT_CONFIG.format.commentColumn;
            this.config.format.alignComments = proiiSettings.format.alignComments ?? DEFAULT_CONFIG.format.alignComments;
        }

        // Inlay hint settings
        if (proiiSettings.inlayHints) {
            this.config.inlayHints.enabled = proiiSettings.inlayHints.enabled ?? DEFAULT_CONFIG.inlayHints.enabled;
            this.config.inlayHints.streamDescriptions = proiiSettings.inlayHints.streamDescriptions ?? DEFAULT_CONFIG.inlayHints.streamDescriptions;
            this.config.inlayHints.unitTypes = proiiSettings.inlayHints.unitTypes ?? DEFAULT_CONFIG.inlayHints.unitTypes;
            this.config.inlayHints.maxDescriptionLength = proiiSettings.inlayHints.maxDescriptionLength ?? DEFAULT_CONFIG.inlayHints.maxDescriptionLength;
        }

        // Code lens settings
        if (proiiSettings.codeLens) {
            this.config.codeLens.enabled = proiiSettings.codeLens.enabled ?? DEFAULT_CONFIG.codeLens.enabled;
            this.config.codeLens.showUnitSummary = proiiSettings.codeLens.showUnitSummary ?? DEFAULT_CONFIG.codeLens.showUnitSummary;
            this.config.codeLens.showStreamUsage = proiiSettings.codeLens.showStreamUsage ?? DEFAULT_CONFIG.codeLens.showStreamUsage;
        }
    }

    /**
     * Get current configuration
     */
    public getConfig(): ProIIConfig {
        return this.config;
    }

    /**
     * Get specific setting
     */
    public get<K extends keyof ProIIConfig>(section: K): ProIIConfig[K] {
        return this.config[section];
    }

    /**
     * Check if a feature is enabled
     */
    public isEnabled(feature: keyof ProIIConfig): boolean {
        const value = this.config[feature] as any;
        if (typeof value === 'boolean') {
            return value;
        }
        if (typeof value === 'object' && 'enabled' in value) {
            return value.enabled;
        }
        return true;
    }

    /**
     * Reset to defaults
     */
    public reset(): void {
        this.config = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    }
}
