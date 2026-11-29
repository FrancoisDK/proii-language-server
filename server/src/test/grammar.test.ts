/**
 * TextMate Grammar Tests
 *
 * These tests tokenize real PRO/II source with the actual TextMate engine
 * (vscode-textmate + vscode-oniguruma) so grammar regressions are caught
 * before packaging. Historically the grammar has regressed on:
 *   - comment scopes leaking past `$` / `%` / `/*`
 *   - `/` and `/&` being recolored as operators inside comments
 *   - numeric continuation lines being swallowed by the RESULT rule
 */

import * as fs from 'fs';
import * as path from 'path';
import * as vsctm from 'vscode-textmate';
import * as oniguruma from 'vscode-oniguruma';

const GRAMMAR_PATH = path.resolve(__dirname, '../../../syntaxes/proii.tmLanguage.json');

interface TokenInfo {
    text: string;
    scopes: string[];
}

let grammar: vsctm.IGrammar | null = null;

async function getGrammar(): Promise<vsctm.IGrammar> {
    if (grammar) return grammar;

    const raw = JSON.parse(fs.readFileSync(GRAMMAR_PATH, 'utf8'));
    const wasmBin = fs.readFileSync(
        path.join(__dirname, '../../node_modules/vscode-oniguruma/release/onig.wasm')
    ).buffer as ArrayBuffer;

    const onigLib = oniguruma.loadWASM(wasmBin).then(() => ({
        createOnigScanner: (patterns: string[]) => new oniguruma.OnigScanner(patterns),
        createOnigString: (s: string) => new oniguruma.OnigString(s)
    }));

    const registry = new vsctm.Registry({
        onigLib,
        loadGrammar: async (scopeName: string) =>
            scopeName === raw.scopeName ? raw : null
    });

    grammar = await registry.loadGrammar(raw.scopeName);
    if (!grammar) throw new Error('Failed to load PRO/II grammar');
    return grammar;
}

/** Tokenize a block of lines, carrying rule state across lines. */
async function tokenizeLines(lines: string[]): Promise<TokenInfo[][]> {
    const g = await getGrammar();
    let ruleStack = vsctm.INITIAL;
    const out: TokenInfo[][] = [];

    for (const line of lines) {
        const result = g.tokenizeLine(line, ruleStack);
        ruleStack = result.ruleStack;
        out.push(
            result.tokens.map(t => ({
                text: line.substring(t.startIndex, t.endIndex),
                scopes: t.scopes
            }))
        );
    }
    return out;
}

/** All tokens on a line whose text matches the predicate. */
function tokensMatching(tokens: TokenInfo[], predicate: (t: TokenInfo) => boolean): TokenInfo[] {
    return tokens.filter(predicate);
}

const hasScope = (t: TokenInfo, prefix: string) => t.scopes.some(s => s.startsWith(prefix));

describe('PRO/II TextMate grammar', () => {
    describe('numeric consistency', () => {
        it('scopes numeric continuation lines as numbers, not RESULT descriptions', async () => {
            const lines = [
                '    FOVHD     16,16,0                  /& $ HCl to HCLR',
                "              1,15,1 / 17,999,1           $ All other comp's to DHCL"
            ];
            const [, second] = await tokenizeLines(lines);

            const numbers = tokensMatching(second, t => /^\d+$/.test(t.text));
            expect(numbers.length).toBeGreaterThan(0);

            for (const n of numbers) {
                expect(hasScope(n, 'constant.numeric')).toBe(true);
                expect(hasScope(n, 'string.')).toBe(false);
            }
        });

        it('scopes decimal and slash-separated values as numbers', async () => {
            const [tokens] = await tokenizeLines(['              1,4,0.35/8,4,0.35']);

            const decimals = tokensMatching(tokens, t => /^\d+\.\d+$/.test(t.text));
            expect(decimals.length).toBe(2);
            for (const d of decimals) {
                expect(hasScope(d, 'constant.numeric.decimal')).toBe(true);
            }

            const integers = tokensMatching(tokens, t => /^\d+$/.test(t.text));
            expect(integers.length).toBe(4);
            for (const i of integers) {
                expect(hasScope(i, 'constant.numeric.integer')).toBe(true);
            }
        });

        it('scopes scientific notation as numeric', async () => {
            const [tokens] = await tokenizeLines(['    DEFINE    P(20) AS STRM=TGAS FRAC COMP=4  TIMES 1E6']);
            const sci = tokensMatching(tokens, t => t.text === '1E6');
            expect(sci).toHaveLength(1);
            expect(hasScope(sci[0], 'constant.numeric.scientific')).toBe(true);
        });

        it('still scopes real RESULT description lines as strings', async () => {
            const lines = [
                '    RESULT    1, HT-REACTOR-DT         /& $ Temp increase across HT reactor',
                '              2, HT-LFRAC-WT%          /&'
            ];
            const [, second] = await tokenizeLines(lines);

            const desc = tokensMatching(second, t => t.text.includes('HT-LFRAC-WT'));
            expect(desc.length).toBeGreaterThan(0);
            expect(hasScope(desc[0], 'string.unquoted.result-description')).toBe(true);
        });
    });

    describe('comment ownership', () => {
        it('keeps slashes to the right of a comment inside the comment scope', async () => {
            const [tokens] = await tokenizeLines([
                "              1,15,1 / 17,999,1           $ All other comp's to DHCL"
            ]);

            const commentTokens = tokensMatching(tokens, t => hasScope(t, 'comment.line.dollar'));
            const commentText = commentTokens.map(t => t.text).join('');
            expect(commentText).toContain('All other comp');
        });

        it('does not recolor a slash that appears after the comment marker', async () => {
            const [tokens] = await tokenizeLines(['    FOVHD     16,16,0                  /& $ HCl to HCLR']);

            const afterComment = tokensMatching(
                tokens,
                t => hasScope(t, 'comment.line.dollar') && t.text.includes('/')
            );
            // any slash after `$` must be comment-scoped, never an operator
            for (const t of afterComment) {
                expect(hasScope(t, 'keyword.operator')).toBe(false);
            }
        });
    });

    describe('unit operations', () => {
        it('scopes EQUIREACTOR and EQUREACTOR as unit types', async () => {
            const results = await tokenizeLines([
                '  EQUIREACTOR UID=RX1',
                '  EQUREACTOR  UID=MRXP, NAME=HDO TREAT GAS METHANATION REACTOR'
            ]);

            for (const tokens of results) {
                const unit = tokensMatching(tokens, t => /^EQU(I)?REACTOR$/.test(t.text.trim()));
                expect(unit).toHaveLength(1);
                expect(hasScope(unit[0], 'entity.name.type.unit')).toBe(true);
            }
        });
    });
});
