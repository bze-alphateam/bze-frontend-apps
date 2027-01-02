/**
 * Builds the field descriptor table of the DAO message builder (src/dao/lib/builder/descriptors.generated.ts)
 * from the installed `@bze/bzejs`, so the table always matches the codecs that encode the messages:
 *
 * - the `*Amino` interfaces of the `.d.ts` give the JSON keys exactly as the codecs read them (`newAdmin`,
 *   `reward_id`), which fields are lists, enums and nested messages, and which nested messages are always
 *   written (no `?`);
 * - the main interfaces give the value types (`bigint` for 64-bit numbers, `Uint8Array`, `Date`, `Duration`,
 *   `Any`) and the field docs;
 * - each message's `encode` in the `.js` gives the exact protobuf scalar (`uint32`, `int64`, `double`...) and
 *   marks the decimals (`Decimal.fromUserInput(message.x, 18)`), which the `.d.ts` cannot show.
 *
 * It runs inside the drift test (`src/dao/lib/builder/descriptors.test.ts`), which fails when the committed
 * table and this output differ; `pnpm --filter @bze/bze-ui-kit gen:msg-descriptors` writes the file instead.
 * Only node builtins and `typescript` are used, so no bzejs release is needed.
 */
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import ts from 'typescript';

export interface GeneratedField {
    name: string;
    kind: string;
    ref?: string;
    repeated?: true;
    required?: true;
    value?: GeneratedField;
    note?: string;
    doc?: string;
}

interface GeneratedMessage {
    amino?: string;
    fields: GeneratedField[];
}

/** Proto packages whose messages carry a type URL in their `.d.ts` path: `/a.b.C` lives in `a/b/tx.d.ts`. */
const txFileOf = (distDir: string, typeUrl: string): string => {
    const parts = typeUrl.slice(1).split('.');
    parts.pop();
    return join(distDir, ...parts, 'tx.d.ts');
};

const SCALAR_METHODS = new Set([
    'int32', 'uint32', 'sint32', 'fixed32', 'sfixed32', 'int64', 'uint64', 'sint64', 'fixed64', 'sfixed64',
    'float', 'double', 'bool', 'string', 'bytes',
]);

/** The protobuf scalar a field is written as, to our kinds. */
const KIND_OF_SCALAR: Record<string, string> = {
    int32: 'int32', sint32: 'int32', sfixed32: 'int32',
    uint32: 'uint32', fixed32: 'uint32',
    int64: 'int64', sint64: 'int64', sfixed64: 'int64',
    uint64: 'uint64', fixed64: 'uint64',
    float: 'float', double: 'float',
    bool: 'bool', string: 'string', bytes: 'bytes',
};

const MAX_DOC = 200;

/** The first paragraph of a field's JSDoc, trimmed, or undefined. */
const docOf = (node: ts.Node): string | undefined => {
    const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
    const text = docs.map((d) => (typeof d.comment === 'string' ? d.comment : ts.getTextOfJSDocComment(d.comment) ?? '')).join(' ').trim();
    if (!text) return undefined;
    const first = text.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
    return first.length > MAX_DOC ? `${first.slice(0, MAX_DOC - 1).trimEnd()}…` : first;
};

/** The proto name in a declaration's `@see proto type: a.b.C` tag. */
const protoNameOf = (decl: ts.Node): string | undefined => {
    const text = decl.getSourceFile().text;
    const full = text.slice(decl.getFullStart(), decl.getStart());
    const match = /@see proto type: ([\w.]+)/.exec(full);
    return match?.[1];
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text of `encode(message, writer...) {...}` of the codec object `name` in a CommonJS file. */
const encodeBodyOf = (js: string, name: string): string => {
    const start = js.indexOf(`exports.${name} = {`);
    if (start < 0) return '';
    const from = js.indexOf('encode(message', start);
    const to = js.indexOf('decode(input', from);
    return from < 0 || to < 0 ? '' : js.slice(from, to);
};

/** How the encode function writes `message.<field>`: a scalar method, a decimal, or nothing found. */
const wireOf = (body: string, field: string): {scalar?: string; decimal?: boolean} => {
    const f = escapeRe(field);
    if (new RegExp(`Decimal\\.fromUserInput\\(message\\.${f}\\b`).test(body)) return {decimal: true};
    const loop = new RegExp(`for \\(const v of message\\.${f}\\) \\{[\\s\\S]*?\\}`).exec(body)?.[0];
    if (loop) {
        if (/Decimal\.fromUserInput\(v\b/.test(loop)) return {decimal: true};
        const m = /writer(?:\.uint32\(\d+\))?\.(\w+)\(v\)/.exec(loop);
        if (m && SCALAR_METHODS.has(m[1])) return {scalar: m[1]};
        return {};
    }
    const direct = new RegExp(`writer\\.uint32\\(\\d+\\)\\.(\\w+)\\(message\\.${f}\\)`).exec(body);
    if (direct && SCALAR_METHODS.has(direct[1])) return {scalar: direct[1]};
    return {};
};

const stripUndefined = (node: ts.TypeNode): ts.TypeNode[] => {
    if (ts.isUnionTypeNode(node)) return node.types.filter((t) => t.kind !== ts.SyntaxKind.UndefinedKeyword);
    return [node];
};

const unparen = (node: ts.TypeNode): ts.TypeNode => (ts.isParenthesizedTypeNode(node) ? unparen(node.type) : node);

/** `X[]`, `(X)[] | X[]` → the element type; anything else → null. */
const elementOf = (node: ts.TypeNode): ts.TypeNode | null => {
    const parts = stripUndefined(node).map(unparen);
    if (parts.length > 0 && parts.every(ts.isArrayTypeNode)) return unparen((parts[0] as ts.ArrayTypeNode).elementType);
    return null;
};

/**
 * Fields whose JSON key is not the camelCase twin of the field's name, by `<proto name>.<field>`, with the key.
 * None of the registered types needs one today; the generator fails instead of guessing.
 */
const AMINO_NAME_EXCEPTIONS: Record<string, string> = {};

const camel = (s: string) => s.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());

export function generateDescriptors(distDir: string, typeUrls: string[], version: string): string {
    const files = [...new Set(typeUrls.map((u) => txFileOf(distDir, u)))];
    const program = ts.createProgram(files, {noEmit: true, skipLibCheck: true, types: []});
    const checker = program.getTypeChecker();
    const messages: Record<string, GeneratedMessage> = {};
    const enums: Record<string, [string, number][]> = {};
    const types: Record<string, string> = {};

    const interfaceIn = (sf: ts.SourceFile, name: string): ts.InterfaceDeclaration | undefined =>
        sf.statements.find((s): s is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(s) && s.name.text === name);

    /** The declaration a type reference points at, through imports. */
    const declOf = (ref: ts.TypeReferenceNode): ts.Declaration | undefined => {
        let sym = checker.getSymbolAtLocation(ref.typeName);
        if (sym && sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
        return sym?.declarations?.find((d) => ts.isInterfaceDeclaration(d) || ts.isEnumDeclaration(d) || ts.isTypeAliasDeclaration(d));
    };

    const describeEnum = (decl: ts.EnumDeclaration): string => {
        const name = protoNameOf(decl) ?? `${protoPackageOf(decl)}.${decl.name.text}`;
        if (!enums[name]) {
            enums[name] = decl.members.flatMap((m): [string, number][] => {
                const value = m.initializer && ts.isPrefixUnaryExpression(m.initializer) ? -1 : Number(m.initializer?.getText());
                return value >= 0 ? [[m.name.getText(), value]] : [];
            });
        }
        return name;
    };

    /** The proto package of a file, from any `@package` tag in it. */
    const protoPackageOf = (node: ts.Node): string => /@package ([\w.]+)/.exec(node.getSourceFile().text)?.[1] ?? '';

    const describeMessage = (decl: ts.InterfaceDeclaration): string => {
        const protoName = protoNameOf(decl) ?? `${protoPackageOf(decl)}.${decl.name.text}`;
        if (messages[protoName]) return protoName;
        const entry: GeneratedMessage = {fields: []};
        messages[protoName] = entry; // set before the fields, so a recursive type ends here
        const sf = decl.getSourceFile();
        const amino = interfaceIn(sf, `${decl.name.text}Amino`);
        const aminoMsg = interfaceIn(sf, `${decl.name.text}AminoMsg`);
        const typeProp = aminoMsg?.members.find((m) => m.name?.getText() === 'type');
        if (typeProp && ts.isPropertySignature(typeProp) && typeProp.type && ts.isLiteralTypeNode(typeProp.type) && ts.isStringLiteral(typeProp.type.literal)) {
            entry.amino = typeProp.type.literal.text;
        }
        const js = readFileSync(sf.fileName.replace(/\.d\.ts$/, '.js'), 'utf8');
        const body = encodeBodyOf(js, decl.name.text);
        const aminoProps = (amino?.members ?? []).filter(ts.isPropertySignature);
        const mainProps = decl.members.filter(ts.isPropertySignature);
        if (!amino) throw new Error(`${protoName}: no ${decl.name.text}Amino interface, so its JSON keys cannot be told`);
        mainProps.forEach((prop) => {
            const mainName = prop.name.getText();
            // matched by name only: a guess by position could misname a JSON key after a bzejs upgrade
            const aminoProp = aminoProps.find((a) => camel(a.name.getText()) === mainName);
            const name = aminoProp?.name.getText() ?? AMINO_NAME_EXCEPTIONS[`${protoName}.${mainName}`];
            if (!name) throw new Error(`${protoName}.${mainName}: no JSON key in ${decl.name.text}Amino matches it; add it to AMINO_NAME_EXCEPTIONS if that is right`);
            const field: GeneratedField = {name, kind: 'unsupported'};
            const doc = docOf(prop);
            if (prop.type) Object.assign(field, describeType(prop.type, mainName, body, protoName));
            if (aminoProp && !aminoProp.questionToken && !field.repeated && (field.kind === 'message' || field.kind === 'duration' || field.kind === 'timestamp')) field.required = true;
            if (doc) field.doc = doc;
            entry.fields.push(field);
        });
        return protoName;
    };

    const describeType = (typeNode: ts.TypeNode, field: string, body: string, owner: string): Omit<GeneratedField, 'name'> => {
        const element = elementOf(typeNode);
        if (element) {
            const inner = describeElement(element, field, body, owner);
            return {...inner, repeated: true};
        }
        const parts = stripUndefined(typeNode).map(unparen);
        if (parts.length !== 1) {
            // a union of implementations: an interface-typed Any (an authorization, an allowance...)
            return {kind: 'unsupported', note: 'a value of one of several types (Any)'};
        }
        return describeElement(parts[0], field, body, owner);
    };

    const describeElement = (node: ts.TypeNode, field: string, body: string, owner: string): Omit<GeneratedField, 'name'> => {
        switch (node.kind) {
            case ts.SyntaxKind.StringKeyword: {
                const wire = wireOf(body, field);
                return {kind: wire.decimal ? 'decimal' : 'string'};
            }
            case ts.SyntaxKind.BooleanKeyword:
                return {kind: 'bool'};
            case ts.SyntaxKind.NumberKeyword:
            case ts.SyntaxKind.BigIntKeyword: {
                const wire = wireOf(body, field);
                const kind = wire.scalar ? KIND_OF_SCALAR[wire.scalar] : undefined;
                if (kind) return {kind};
                return {kind: 'unsupported', note: `a number the app cannot read the type of (${owner}.${field})`};
            }
        }
        if (ts.isTypeLiteralNode(node)) {
            const index = node.members.find(ts.isIndexSignatureDeclaration);
            if (index?.type) {
                const value = describeElement(unparen(index.type), field, '', owner);
                if (value.kind === 'string') return {kind: 'map', value: {name: 'value', kind: 'string'}};
                return {kind: 'unsupported', note: 'a map of non-text values'};
            }
        }
        if (ts.isTypeReferenceNode(node)) {
            const name = node.typeName.getText();
            if (name === 'Uint8Array') return {kind: 'bytes'};
            if (name === 'Date') return {kind: 'timestamp'};
            const decl = declOf(node);
            if (decl && ts.isEnumDeclaration(decl)) return {kind: 'enum', ref: describeEnum(decl)};
            if (decl && ts.isInterfaceDeclaration(decl)) {
                const proto = protoNameOf(decl);
                if (proto === 'google.protobuf.Duration') return {kind: 'duration'};
                if (proto === 'google.protobuf.Timestamp') return {kind: 'timestamp'};
                if (proto === 'google.protobuf.Any') {
                    // only the packed message lists are read back message by message (signing_client_setup's decodedToJson)
                    if (field === 'msgs' || field === 'messages') return {kind: 'any'};
                    return {kind: 'unsupported', note: 'a value of any type (Any)'};
                }
                return {kind: 'message', ref: describeMessage(decl)};
            }
        }
        return {kind: 'unsupported', note: `a value the app cannot describe (${node.getText()})`};
    };

    for (const typeUrl of typeUrls) {
        const file = program.getSourceFile(txFileOf(distDir, typeUrl));
        const msgName = typeUrl.split('.').pop() as string;
        const decl = file && interfaceIn(file, msgName);
        if (!decl) throw new Error(`no interface ${msgName} for ${typeUrl} in ${txFileOf(distDir, typeUrl)}`);
        types[typeUrl] = describeMessage(decl);
    }

    const sortKeys = <T>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
    const table = {bzejs: version, types, messages: sortKeys(messages), enums: sortKeys(enums)};
    return [
        '// Generated from the installed @bze/bzejs by scripts/msg-descriptors.ts: do not edit by hand.',
        '// Regenerate with `pnpm --filter @bze/bze-ui-kit gen:msg-descriptors` after a bzejs upgrade or a new registered message type.',
        "import type {DescriptorTable} from './descriptor-types';",
        '',
        `export const MSG_DESCRIPTORS: DescriptorTable = ${JSON.stringify(table, null, 2)};`,
        '',
    ].join('\n');
}

/** The dist folder and version of the `@bze/bzejs` that `fromDir` resolves. */
export function installedBzejs(fromDir: string): {distDir: string; version: string} {
    let dir = fromDir;
    for (;;) {
        const candidate = join(dir, 'node_modules', '@bze', 'bzejs', 'package.json');
        try {
            const pkg = JSON.parse(readFileSync(candidate, 'utf8')) as {version: string};
            return {distDir: join(dirname(candidate), 'dist'), version: pkg.version};
        } catch {
            const up = dirname(dir);
            if (up === dir) throw new Error('@bze/bzejs is not installed');
            dir = up;
        }
    }
}
