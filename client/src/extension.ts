/**
 * PRO/II Language Server - Client Extension
 * Thin client that connects to the language server
 */

import * as path from 'path';
import * as vscode from 'vscode';
import { workspace, ExtensionContext } from 'vscode';
import {
    LanguageClient,
    LanguageClientOptions,
    ServerOptions,
    TransportKind
} from 'vscode-languageclient/node';

let client: LanguageClient;

export function activate(context: ExtensionContext) {
    console.log('🚀 PRO/II Language Server v2.0 activating...');

    // Server module path
    const serverModule = context.asAbsolutePath(
        path.join('server', 'out', 'server.js')
    );

    // Server options
    const serverOptions: ServerOptions = {
        run: { 
            module: serverModule, 
            transport: TransportKind.ipc 
        },
        debug: {
            module: serverModule,
            transport: TransportKind.ipc,
            options: { execArgv: ['--nolazy', '--inspect=6009'] }
        }
    };

    // Client options
    const clientOptions: LanguageClientOptions = {
        // Register the server for PRO/II documents
        documentSelector: [
            { scheme: 'file', language: 'proii' },
            { scheme: 'untitled', language: 'proii' }
        ],
        synchronize: {
            configurationSection: 'proii',
            // Notify server when .proii config files change
            fileEvents: workspace.createFileSystemWatcher('**/.proii')
        }
    };

    // Create and start the language client
    client = new LanguageClient(
        'proiiLanguageServer',
        'PRO/II Language Server',
        serverOptions,
        clientOptions
    );

    // Start the client (and server)
    client.start();

    const refreshSemanticTokens = vscode.commands.registerCommand(
        'proii.refreshSemanticTokens',
        async () => {
            await vscode.commands.executeCommand('editor.action.semanticHighlighting.refresh');
            vscode.window.showInformationMessage('PRO/II stream name highlighting refreshed!');
        }
    );

    const toggleColumnLimiter = vscode.commands.registerCommand(
        'proii.toggleColumnLimiter',
        async () => {
            const config = vscode.workspace.getConfiguration('proii');
            const enabled = config.get<boolean>('columnLimiter.enabled', true);
            await config.update(
                'columnLimiter.enabled',
                !enabled,
                vscode.ConfigurationTarget.Global
            );
            vscode.window.showInformationMessage(
                `PRO/II Column Limiter ${!enabled ? 'enabled' : 'disabled'}`
            );
        }
    );

    const toggleColumnRuler = vscode.commands.registerCommand(
        'proii.toggleColumnRuler',
        async () => {
            const config = vscode.workspace.getConfiguration('proii');
            const showRuler = config.get<boolean>('columnLimiter.showRuler', true);
            const columnLimit = config.get<number>('columnLimiter.columnLimit', 80);
            await config.update(
                'columnLimiter.showRuler',
                !showRuler,
                vscode.ConfigurationTarget.Workspace
            );

            await updateProiiRuler(!showRuler, columnLimit);
            vscode.window.showInformationMessage(
                `PRO/II Column Ruler ${!showRuler ? 'enabled' : 'disabled'}`
            );
        }
    );

    const showComponentDefinition = vscode.commands.registerTextEditorCommand(
        'proii.showComponentDefinition',
        async (editor: vscode.TextEditor) => {
            const position = editor.selection.active;
            const wordRange = editor.document.getWordRangeAtPosition(position);
            if (!wordRange) {
                vscode.window.showWarningMessage('No component index selected');
                return;
            }

            const locations = await vscode.commands.executeCommand<
                Array<vscode.Location | vscode.LocationLink>
            >(
                'vscode.executeDefinitionProvider',
                editor.document.uri,
                position
            );

            if (!locations || locations.length === 0) {
                vscode.window.showWarningMessage(
                    `Component ${editor.document.getText(wordRange)} not found in LIBID`
                );
                return;
            }

            const location = locations[0];
            const uri = 'uri' in location ? location.uri : location.targetUri;
            const range = 'range' in location ? location.range : location.targetSelectionRange;
            await vscode.window.showTextDocument(uri, {
                selection: range,
                preview: false
            });
        }
    );

    // Tabs are always expanded on save. A tab is one character but occupies
    // several columns, so leaving one in place shifts every column after it
    // and breaks PRO/II's fixed-column alignment. The language server's
    // formatter detabs every line before doing anything else, so this handler
    // only has to run it.
    const formatOnSave = vscode.workspace.onWillSaveTextDocument((event) => {
        if (event.document.languageId !== 'proii') return;

        const config = vscode.workspace.getConfiguration('proii');
        if (!config.get<boolean>('format.alignColumnsOnSave', true)) return;

        event.waitUntil(
            vscode.commands
                .executeCommand<vscode.TextEdit[]>(
                    'vscode.executeFormatDocumentProvider',
                    event.document.uri,
                    { tabSize: config.get<number>('format.tabSize', 4), insertSpaces: true }
                )
                .then(edits => edits ?? [])
        );
    });

    context.subscriptions.push(
        refreshSemanticTokens,
        toggleColumnLimiter,
        toggleColumnRuler,
        showComponentDefinition,
        formatOnSave
    );

    setupProiiRuler().catch(error => {
        console.error('Failed to configure PRO/II ruler:', error);
    });
    
    console.log('✅ PRO/II Language Server v2.0 activated!');
}

async function setupProiiRuler(): Promise<void> {
    const config = vscode.workspace.getConfiguration('proii');
    const showRuler = config.get<boolean>('columnLimiter.showRuler', true);
    const columnLimit = config.get<number>('columnLimiter.columnLimit', 80);
    await updateProiiRuler(showRuler, columnLimit);
}

async function updateProiiRuler(showRuler: boolean, columnLimit: number): Promise<void> {
    const editorConfig = vscode.workspace.getConfiguration('editor');
    const proiiSettings = editorConfig.get<Record<string, unknown>>('[proii]') || {};
    const currentRulers = Array.isArray(proiiSettings.rulers)
        ? proiiSettings.rulers as number[]
        : [];

    let rulers = currentRulers.filter(value => value !== columnLimit);
    if (showRuler) rulers = [...rulers, columnLimit];

    if (rulers.length === 0) {
        delete proiiSettings.rulers;
    } else {
        proiiSettings.rulers = rulers;
    }

    await editorConfig.update(
        '[proii]',
        Object.keys(proiiSettings).length > 0 ? proiiSettings : undefined,
        vscode.ConfigurationTarget.Workspace
    );
}

export function deactivate(): Thenable<void> | undefined {
    if (!client) {
        return undefined;
    }
    console.log('👋 PRO/II Language Server deactivating...');
    return client.stop();
}
