/**
 * READ statement resolution.
 *
 * The manual (pp. 34-35) defines the READ statement as an include: the named
 * remote file is inserted into the keyword input file at the READ location.
 * The file-name rules are:
 *
 *   1. Any valid file name is accepted when given in full.
 *   2. When the extension is omitted it defaults to the input file extension.
 *   3. When the prefix is omitted the input file name prefix is assumed.
 *
 * The manual's worked example, for an input file named C1.DAT:
 *
 *   READ SOUR      → SOUR.DAT
 *   READ .THR      → C1.THR
 *   READ SOUR.THR  → SOUR.THR
 *   READ C1.DAT    → error, the input file cannot read itself
 */

/** A READ statement found in a document. */
export interface ReadReference {
    /** The file name exactly as written. */
    written: string;
    /** 0-based line of the READ statement. */
    line: number;
    /** 0-based start column of the file name. */
    startCharacter: number;
    /** 0-based end column of the file name. */
    endCharacter: number;
}

/** The outcome of applying the manual's file-name rules. */
export interface ResolvedRead {
    /** File name as written. */
    written: string;
    /** File name after the extension and prefix rules are applied. */
    resolved: string;
    /** True when the statement names the input file itself. */
    selfReference: boolean;
}

/**
 * Split a path into its directory, base name and extension.
 *
 * Only the last dot separates the extension, so `SOUR.THR` is base `SOUR` with
 * extension `THR`, and `.THR` is base `` with extension `THR`.
 */
function splitName(name: string): { dir: string; base: string; ext: string } {
    const slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
    const dir = slash >= 0 ? name.slice(0, slash + 1) : '';
    const file = slash >= 0 ? name.slice(slash + 1) : name;

    const dot = file.lastIndexOf('.');
    if (dot < 0) return { dir, base: file, ext: '' };
    return { dir, base: file.slice(0, dot), ext: file.slice(dot + 1) };
}

/**
 * Apply the manual's file-name rules to a READ statement.
 *
 * @param written   The file name as written on the READ statement.
 * @param inputName The name of the input file containing the statement.
 */
export function resolveReadName(written: string, inputName: string): ResolvedRead {
    const input = splitName(inputName);
    const target = splitName(written);

    // Rule 2: an omitted extension defaults to the input file extension.
    const ext = target.ext || input.ext;

    // Rule 3: an omitted prefix defaults to the input file name prefix.
    const base = target.base || input.base;

    const resolved = `${target.dir}${base}${ext ? `.${ext}` : ''}`;

    // The input file cannot read itself.
    const selfReference =
        resolved.toUpperCase() === inputName.toUpperCase() ||
        (target.dir === '' && target.base.toUpperCase() === input.base.toUpperCase() &&
         target.ext.toUpperCase() === input.ext.toUpperCase());

    return { written, resolved, selfReference };
}

/**
 * Find every READ statement in a document.
 *
 * A READ statement is `READ <filename>` at the start of a line. The file name
 * runs to the end of the line, ignoring a trailing `$` comment.
 */
export function findReadReferences(text: string): ReadReference[] {
    const references: ReadReference[] = [];
    const lines = text.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // A READ statement starts at column 0 or after indentation, but the
        // keyword must be the first word on the line.
        const match = /^(\s*)READ\s+(\S+)/i.exec(line);
        if (!match) continue;

        const written = match[2];
        if (!written || written.startsWith('$')) continue;

        // `match[0]` already includes the leading whitespace, so the file name
        // starts at the end of the match minus its own length.
        const startCharacter = match[0].length - written.length;
        references.push({
            written,
            line: i,
            startCharacter,
            endCharacter: startCharacter + written.length
        });
    }

    return references;
}
