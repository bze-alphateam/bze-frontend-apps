import {signersOf} from '../actions/signers';
import type {DescriptorTable, FieldDescriptor, MessageDescriptor} from './descriptor-types';

/**
 * The message builder's form: values per field of a message descriptor, and the amino JSON they make.
 *
 * What the form holds, by kind:
 * - every scalar (text, numbers, decimals, bytes, durations in seconds, timestamps, enums as the value's number): the text typed;
 * - `bool`: a boolean;
 * - `message`: a `MessageValue`, or null for an optional message that is not set;
 * - `any`: an `AnyValue` (a packed message with its own form), or null;
 * - `map`: `[key, value]` rows;
 * - repeated fields: a list of the element's values;
 * - `unsupported`: null (never written; the form points to raw JSON).
 *
 * The JSON is never sent from here: the builder writes it as text into the custom message's `json` field, and
 * `parseCustomMessage` checks it exactly as a pasted one (codec round trip, signer, settle ban, size).
 */
export type FieldValue = string | boolean | MessageValue | AnyValue | MapRow[] | FieldValue[] | null;
export interface MessageValue {
    [field: string]: FieldValue;
}
export interface AnyValue {
    /** '' until a type is picked. */
    typeUrl: string;
    value: MessageValue;
}
export type MapRow = [string, string];

/** A problem of one field, by its JSON path ("amount[0].denom"). */
export interface FieldProblem {
    path: string;
    message: string;
    /** A field only raw JSON can write: the raw editor has to add it. */
    rawOnly?: true;
}

export type BuiltMessage =
    | {ok: true; /** The body, without `@type`. */ json: Record<string, unknown>; /** The message as the JSON the custom message takes. */ text: string}
    | {ok: false; problems: FieldProblem[]; /** What the form could write, to go on with in the raw JSON editor. */ text: string};

/** Where the signer is: a top-level field, or a field of every row of a list (a multi send's inputs). */
export type SignerLock = {field: string} | {list: string; field: string};

export const COIN = 'cosmos.base.v1beta1.Coin';

/** How deep nested messages are opened on their own (a recursive type stops here; deeper ones are set by hand). */
const MAX_DEPTH = 8;

export const messageOf = (table: DescriptorTable, protoName: string | undefined): MessageDescriptor | undefined =>
    protoName ? table.messages[protoName] : undefined;

/** The descriptor of a registered type URL's message. */
export const typeMessage = (table: DescriptorTable, typeUrl: string): MessageDescriptor | undefined => messageOf(table, table.types[typeUrl]);

/** The value a field starts with. */
export function emptyValue(table: DescriptorTable, field: FieldDescriptor, depth = 0): FieldValue {
    if (field.repeated || field.kind === 'map') return [];
    return emptyElement(table, field, depth);
}

/** The value of one element of a field (a new row of a list). */
export function emptyElement(table: DescriptorTable, field: FieldDescriptor, depth = 0): FieldValue {
    switch (field.kind) {
        case 'bool':
            return false;
        case 'message':
            if (field.repeated) return emptyMessageValue(table, field.ref, depth + 1);
            return field.required && depth < MAX_DEPTH ? emptyMessageValue(table, field.ref, depth + 1) : null;
        case 'any':
            return field.repeated ? {typeUrl: '', value: {}} : null;
        case 'map':
            return [];
        case 'unsupported':
            return null;
        default:
            return '';
    }
}

/** A message with every field at its start value. */
export function emptyMessageValue(table: DescriptorTable, protoName: string | undefined, depth = 0): MessageValue {
    const msg = messageOf(table, protoName);
    const out: MessageValue = {};
    for (const f of msg?.fields ?? []) out[f.name] = emptyValue(table, f, depth);
    return out;
}

/** Where a type's signer is written, from the signer table the custom message checks; null when it is not known. */
export function signerLock(typeUrl: string): SignerLock | null {
    const signers = signersOf(typeUrl, {});
    if (!signers) return null;
    const list = /^(\w+)\[\]\.(\w+)$/.exec(signers.field);
    return list ? {list: list[1], field: list[2]} : {field: signers.field};
}

/** Whether the field at `path` (names and row numbers) is the signer, which the builder fills with the DAO's address and locks. */
export function isLockedPath(lock: SignerLock | null, path: (string | number)[]): boolean {
    if (!lock) return false;
    if ('list' in lock) return path.length === 3 && path[0] === lock.list && typeof path[1] === 'number' && path[2] === lock.field;
    return path.length === 1 && path[0] === lock.field;
}

/** The values with the signer set to the DAO's address (every row of a signer list too). */
export function withSigner(values: MessageValue, lock: SignerLock | null, daoAddress: string): MessageValue {
    if (!lock) return values;
    if ('list' in lock) {
        const rows = Array.isArray(values[lock.list]) ? (values[lock.list] as FieldValue[]) : [];
        return {...values, [lock.list]: rows.map((row) => (isMessageValue(row) ? {...row, [lock.field]: daoAddress} : row))};
    }
    return {...values, [lock.field]: daoAddress};
}

/** The form of a type: every field empty, the signer set to the DAO. */
export function initialBuilderValues(table: DescriptorTable, typeUrl: string, daoAddress: string): MessageValue {
    const values = emptyMessageValue(table, table.types[typeUrl]);
    const lock = signerLock(typeUrl);
    // a multi send starts with one input, the DAO
    if (lock && 'list' in lock) {
        const field = typeMessage(table, typeUrl)?.fields.find((f) => f.name === lock.list);
        if (field) values[lock.list] = [emptyElement(table, field)];
    }
    return withSigner(values, lock, daoAddress);
}

export const isMessageValue = (v: unknown): v is MessageValue => typeof v === 'object' && v !== null && !Array.isArray(v) && !('typeUrl' in v && 'value' in v && Object.keys(v).length === 2);
export const isAnyValue = (v: unknown): v is AnyValue => typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as AnyValue).typeUrl === 'string' && typeof (v as AnyValue).value === 'object';

const INT = /^-?\d+$/;
const UINT = /^\d+$/;
const FLOAT = /^-?\d+(\.\d+)?$/;
const DECIMAL = /^\d+(\.\d{1,18})?$/;
const SECONDS = /^(\d+)(?:\.(\d{1,9}))?$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
/** The SDK's denom rule (sdk.ValidateDenom's default regex), as the custom message checks it. */
const COIN_DENOM = /^[a-zA-Z][a-zA-Z0-9/:._-]{2,127}$/;

const RANGES: Record<string, [string, string]> = {
    int32: ['-2147483648', '2147483647'],
    uint32: ['0', '4294967295'],
    int64: ['-9223372036854775808', '9223372036854775807'],
    uint64: ['0', '18446744073709551615'],
};
const MAX_NANOS = BigInt(RANGES.int64[1]);
const NANOS_PER_SECOND = BigInt('1000000000');

/** Whether a whole number typed as text is inside a kind's range; compared as BigInt, never through a JS number. */
const inRange = (text: string, kind: string): boolean => {
    const [min, max] = RANGES[kind];
    const n = BigInt(text);
    return n >= BigInt(min) && n <= BigInt(max);
};

type Scalar = {value?: unknown; error?: string};

/** One typed scalar as its amino JSON value; `value` undefined = left out (empty, the proto default). */
function scalarToJson(table: DescriptorTable, field: FieldDescriptor, text: string): Scalar {
    if (text === '') return {};
    switch (field.kind) {
        case 'string':
            return {value: text};
        case 'int32':
        case 'uint32': {
            const signed = field.kind === 'int32';
            if (!(signed ? INT : UINT).test(text)) return {error: signed ? 'a whole number' : 'a whole number, 0 or more'};
            if (!inRange(text, field.kind)) return {error: `a number from ${RANGES[field.kind][0]} to ${RANGES[field.kind][1]}`};
            return {value: Number(text)};
        }
        case 'int64':
        case 'uint64': {
            const signed = field.kind === 'int64';
            if (!(signed ? INT : UINT).test(text)) return {error: signed ? 'a whole number' : 'a whole number, 0 or more'};
            if (!inRange(text, field.kind)) return {error: `a number from ${RANGES[field.kind][0]} to ${RANGES[field.kind][1]}`};
            // kept as text: a 64-bit number never goes through a JS number
            return {value: BigInt(text).toString()};
        }
        case 'float':
            if (!FLOAT.test(text) || !Number.isFinite(Number(text))) return {error: 'a number, like 1.5'};
            return {value: Number(text)};
        case 'decimal':
            if (!DECIMAL.test(text)) return {error: 'a decimal, like 0.4 (at most 18 decimals, not negative)'};
            return {value: text};
        case 'bytes':
            if (!BASE64.test(text)) return {error: 'base64 text'};
            return {value: text};
        case 'duration': {
            const m = SECONDS.exec(text);
            if (!m) return {error: 'seconds, like 86400 for a day'};
            const nanos = BigInt(m[1]) * NANOS_PER_SECOND + BigInt((m[2] ?? '').padEnd(9, '0'));
            if (nanos > MAX_NANOS) return {error: 'a shorter duration'};
            return {value: nanos.toString()};
        }
        case 'timestamp': {
            const valid = TIMESTAMP.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().replace(/\.\d+Z$/, 'Z') === text;
            if (!valid) return {error: 'a UTC time like 2027-01-31T12:00:00Z'};
            return {value: text};
        }
        case 'enum': {
            const values = table.enums[field.ref ?? ''] ?? [];
            const picked = values.find(([, n]) => String(n) === text);
            if (!picked) return {error: 'one of the listed values'};
            return {value: picked[1]};
        }
        default:
            return {error: 'a value the builder cannot write'};
    }
}

const pathOf = (path: string, name: string) => (path ? `${path}.${name}` : name);

class Writer {
    problems: FieldProblem[] = [];

    constructor(private readonly table: DescriptorTable) {}

    problem(path: string, message: string) {
        this.problems.push({path, message});
    }

    message(protoName: string | undefined, value: MessageValue, path: string): Record<string, unknown> {
        const out: Record<string, unknown> = {};
        for (const field of messageOf(this.table, protoName)?.fields ?? []) {
            const here = pathOf(path, field.name);
            const written = this.field(field, value[field.name], here);
            if (written !== undefined) out[field.name] = written;
        }
        return out;
    }

    field(field: FieldDescriptor, value: FieldValue | undefined, path: string): unknown {
        if (field.kind === 'unsupported') {
            // never left out silently: the chain may need it, and only raw JSON can write it
            this.problems.push({path, message: `The builder cannot fill this field${field.note ? ` (${field.note})` : ''}: go on in raw JSON to set it.`, rawOnly: true});
            return undefined;
        }
        if (field.kind === 'map') return this.map(value, path);
        if (field.repeated) {
            const rows = Array.isArray(value) ? (value as FieldValue[]) : [];
            if (rows.length === 0) return undefined;
            return rows.map((row, i) => this.element(field, row, `${path}[${i}]`, true));
        }
        return this.element(field, value, path, false);
    }

    element(field: FieldDescriptor, value: FieldValue | undefined, path: string, inList: boolean): unknown {
        switch (field.kind) {
            case 'bool':
                return value === true ? true : inList ? false : undefined;
            case 'message':
                return this.nested(field, value, path, inList);
            case 'any':
                return this.any(value, path, inList);
            default: {
                const text = typeof value === 'string' ? value : '';
                if (text === '' && inList) {
                    this.problem(path, 'Empty row: fill it in or remove it.');
                    return undefined;
                }
                const {value: written, error} = scalarToJson(this.table, field, text);
                if (error) {
                    this.problem(path, `Write ${error}.`);
                    // kept as typed, so the JSON handed to the raw editor still has it and the custom message check refuses it
                    return text;
                }
                return written;
            }
        }
    }

    nested(field: FieldDescriptor, value: FieldValue | undefined, path: string, inList: boolean): unknown {
        if (!isMessageValue(value)) {
            if (field.required || inList) return {};
            return undefined;
        }
        if (field.ref === COIN) return this.coin(value, path, Boolean(field.required) || inList);
        const written = this.message(field.ref, value, path);
        // a row nobody filled in is never sent as an empty message
        if (inList && Object.keys(written).length === 0) this.problem(path, 'Empty row: fill it in or remove it.');
        return written;
    }

    /** A coin is whole or left out: a denom and a whole amount, never half of one. */
    coin(value: MessageValue, path: string, required: boolean): unknown {
        const denom = typeof value.denom === 'string' ? value.denom.trim() : '';
        const amount = typeof value.amount === 'string' ? value.amount.trim() : '';
        if (denom === '' && amount === '') {
            if (required) this.problem(path, 'Pick a token and write the amount.');
            return undefined;
        }
        if (!COIN_DENOM.test(denom)) this.problem(`${path}.denom`, denom === '' ? 'Pick a token.' : 'Write a valid denom, like ubze.');
        if (!UINT.test(amount)) this.problem(`${path}.amount`, amount === '' ? 'Write the amount.' : 'Write the amount as a whole number of the smallest unit.');
        return {denom, amount: UINT.test(amount) ? BigInt(amount).toString() : amount};
    }

    any(value: FieldValue | undefined, path: string, inList: boolean): unknown {
        if (!isAnyValue(value)) return undefined;
        if (value.typeUrl === '') {
            if (inList) this.problem(path, 'Pick the message type, or remove this row.');
            return undefined;
        }
        const protoName = this.table.types[value.typeUrl];
        const amino = messageOf(this.table, protoName)?.amino;
        if (!protoName || !amino) {
            this.problem(path, `The app cannot pack ${value.typeUrl} here.`);
            return undefined;
        }
        return {type: amino, value: this.message(protoName, value.value, path)};
    }

    map(value: FieldValue | undefined, path: string): unknown {
        const rows = Array.isArray(value) ? (value as MapRow[]) : [];
        if (rows.length === 0) return undefined;
        const out: Record<string, string> = {};
        rows.forEach(([key, text], i) => {
            if (key === '') this.problem(`${path}[${i}]`, 'Write the key, or remove this row.');
            else if (key in out) this.problem(`${path}[${i}]`, `"${key}" is already set above.`);
            else out[key] = text;
        });
        return out;
    }
}

/**
 * The amino JSON of the form, or the problems of its fields. The signer is written as the DAO's address
 * whatever the values say, so it can never be changed from the form.
 */
export function builderToJson(table: DescriptorTable, typeUrl: string, values: MessageValue, daoAddress: string): BuiltMessage {
    const protoName = table.types[typeUrl];
    if (!protoName) return {ok: false, problems: [{path: '', message: `The builder does not know ${typeUrl}.`}], text: JSON.stringify({'@type': typeUrl}, null, 2)};
    const writer = new Writer(table);
    const json = writer.message(protoName, withSigner(values, signerLock(typeUrl), daoAddress), '');
    const text = JSON.stringify({'@type': typeUrl, ...json}, null, 2);
    if (writer.problems.length > 0) return {ok: false, problems: writer.problems, text};
    return {ok: true, json, text};
}

/** A field the form leaves at its default, and what the chain reads for it then. */
export interface DefaultField {
    path: string;
    /** "empty text", "0", "No", "no coins", "not set", or the enum's zero value by name. */
    reads: string;
}

/** What the chain reads for a field left at its default (proto3: empty and zero are the same). */
const defaultReading = (table: DescriptorTable, field: FieldDescriptor): string => {
    if (field.repeated || field.kind === 'map') return field.ref === COIN ? 'no coins' : 'none';
    switch (field.kind) {
        case 'string': return 'empty text';
        case 'bytes': return 'empty';
        case 'bool': return 'No';
        case 'enum': return enumZeroName(table, field.ref) ?? '0';
        case 'message': case 'any': case 'timestamp': return 'not set';
        default: return '0';
    }
};

/** The name of an enum's 0 value, the one the chain reads when the field is left out. */
export const enumZeroName = (table: DescriptorTable, ref: string | undefined): string | null =>
    (table.enums[ref ?? ''] ?? []).find(([, n]) => n === 0)?.[0] ?? null;

const isEmptyCoin = (v: MessageValue) => (typeof v.denom !== 'string' || v.denom.trim() === '') && (typeof v.amount !== 'string' || v.amount.trim() === '');

/**
 * Every field the form leaves at its default, nested ones included, with what the chain will read for it: shown
 * before the message is used, since a message that replaces a whole record (a config, metadata, params) also
 * replaces what was left empty. The signer and the fields only raw JSON can write are left out of the list.
 */
export function defaultsLeft(table: DescriptorTable, typeUrl: string, values: MessageValue): DefaultField[] {
    const out: DefaultField[] = [];
    const lock = signerLock(typeUrl);
    const walk = (protoName: string | undefined, value: MessageValue, path: string, top: boolean) => {
        for (const field of messageOf(table, protoName)?.fields ?? []) {
            if (field.kind === 'unsupported' || (top && isLockedPath(lock, [field.name]))) continue;
            const here = pathOf(path, field.name);
            const v = value[field.name];
            const reads = () => out.push({path: here, reads: defaultReading(table, field)});
            if (field.repeated || field.kind === 'map') {
                const rows = Array.isArray(v) ? (v as FieldValue[]) : [];
                if (rows.length === 0) reads();
                else if (field.kind === 'message' && field.ref !== COIN) rows.forEach((row, i) => isMessageValue(row) && walk(field.ref, row, `${here}[${i}]`, false));
                else if (field.kind === 'any') rows.forEach((row, i) => isAnyValue(row) && row.typeUrl && walk(table.types[row.typeUrl], row.value, `${here}[${i}]`, false));
                continue;
            }
            switch (field.kind) {
                case 'message':
                    if (!isMessageValue(v) || (field.ref === COIN && isEmptyCoin(v))) reads();
                    else if (field.ref !== COIN) walk(field.ref, v, here, false);
                    break;
                case 'any':
                    if (!isAnyValue(v) || !v.typeUrl) reads();
                    else walk(table.types[v.typeUrl], v.value, here, false);
                    break;
                case 'bool':
                    if (v !== true) reads();
                    break;
                case 'enum':
                    if (v === '' || v === '0' || v === undefined || v === null) reads();
                    break;
                default:
                    if (typeof v !== 'string' || v === '') reads();
            }
        }
    };
    walk(table.types[typeUrl], values, '', true);
    // a multi send's inputs are signed by the DAO: their address is always written
    const listSigner = lock && 'list' in lock ? new RegExp(`^${lock.list}\\[\\d+\\]\\.${lock.field}$`) : null;
    return listSigner ? out.filter((d) => !listSigner.test(d.path)) : out;
}

/** Messages that replace a whole record: every field is written, the empty ones too. */
const REPLACE_ALL = new Set([
    '/bze.dao.MsgUpdateDaoConfig', '/bze.dao.MsgUpdateMetadata', '/bze.dao.MsgUpdateElectorate',
    '/bze.tokenfactory.MsgSetDenomMetadata', '/bze.tokenfactory.MsgSetDenomConfig', '/bze.tokenfactory.MsgSetDenomBranding',
    '/ratelimit.v1.MsgUpdateRateLimit',
]);

/** Whether a message replaces a whole record (a config, metadata, a module's params), empty fields included. */
export const replacesEverything = (typeUrl: string): boolean => REPLACE_ALL.has(typeUrl) || typeUrl.endsWith('.MsgUpdateParams');

/** A JSON key with its case and underscores taken away: `new_admin`, `newAdmin` and `NewAdmin` are the same. */
const loose = (name: string) => name.replace(/_/g, '').toLowerCase();

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The first key of a typed message (raw JSON) that is not a field of its type but has a twin that is
 * (`new_admin` for `newAdmin`, `reward_id` typed `rewardId`), anywhere in nested messages and packed ones,
 * or null. Only the twin case is answered: any other wrong key is left to the codec round trip.
 */
export function firstFieldTwin(table: DescriptorTable, typeUrl: string, body: Record<string, unknown>): {path: string; twin: string} | null {
    const byAmino = new Map(Object.values(table.types).map((p) => [messageOf(table, p)?.amino, p]));
    const walk = (protoName: string | undefined, value: unknown, path: string): {path: string; twin: string} | null => {
        const msg = messageOf(table, protoName);
        if (!msg || !isObject(value)) return null;
        for (const [key, item] of Object.entries(value)) {
            const here = pathOf(path, key);
            const field = msg.fields.find((f) => f.name === key);
            if (!field) {
                const twin = msg.fields.find((f) => loose(f.name) === loose(key));
                if (twin) return {path: here, twin: twin.name};
                continue;
            }
            const items = Array.isArray(item) ? item.map((v, i) => [v, `${here}[${i}]`] as const) : [[item, here] as const];
            for (const [v, p] of items) {
                let found: {path: string; twin: string} | null = null;
                if (field.kind === 'message') found = walk(field.ref, v, p);
                else if (field.kind === 'any' && isObject(v)) {
                    if (typeof v.type === 'string' && isObject(v.value)) found = walk(byAmino.get(v.type), v.value, p);
                    else if (typeof v['@type'] === 'string') found = walk(table.types[v['@type']], v, p);
                }
                if (found) return found;
            }
        }
        return null;
    };
    return walk(table.types[typeUrl], body, '');
}
