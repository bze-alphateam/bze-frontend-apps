/**
 * The shape of the message builder's field table (`descriptors.generated.ts`, written by
 * `scripts/msg-descriptors.ts` from the installed `@bze/bzejs`).
 */

/**
 * What a field holds, as the amino JSON the codecs read writes it:
 * - `string`, `bool`; `int32` / `uint32` / `float` as JSON numbers; `int64` / `uint64` as decimal strings;
 * - `decimal`: a cosmos decimal as a plain string ("0.4"); `bytes`: base64;
 * - `duration`: nanoseconds as a string; `timestamp`: an RFC 3339 string in UTC to the second;
 * - `enum` (`ref` = the enum): the value's number; `message` (`ref` = the message): an object;
 * - `any`: a packed message, `{type: <amino name>, value: {...}}` (only the `msgs` / `messages` lists);
 * - `map`: an object of text values;
 * - `unsupported`: a kind the builder cannot fill safely (`note` says what it is): raw JSON only.
 */
export type FieldKind =
    | 'string' | 'bool' | 'int32' | 'uint32' | 'int64' | 'uint64' | 'float' | 'decimal' | 'bytes'
    | 'duration' | 'timestamp' | 'enum' | 'message' | 'any' | 'map' | 'unsupported';

export interface FieldDescriptor {
    /** The JSON key, exactly as the chain's proto file names the field. */
    name: string;
    kind: FieldKind | string;
    /** The enum or message, by its full proto name. */
    ref?: string;
    repeated?: true;
    /** A nested message the codec always writes (not nullable): it is always part of the form. */
    required?: true;
    /** A map's value. */
    value?: FieldDescriptor;
    note?: string;
    /** The first paragraph of the proto comment. */
    doc?: string;
}

export interface MessageDescriptor {
    /** The amino name, written as `type` when the message is packed in another one. */
    amino?: string;
    fields: FieldDescriptor[];
}

export interface DescriptorTable {
    /** The `@bze/bzejs` version the table was generated from. */
    bzejs: string;
    /** Every registered message type URL → its message's proto name. */
    types: Record<string, string>;
    messages: Record<string, MessageDescriptor>;
    /** Enum → its named values (UNRECOGNIZED left out). */
    enums: Record<string, [string, number][]>;
}
