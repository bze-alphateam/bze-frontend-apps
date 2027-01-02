'use client';

import {useState, type ReactNode} from 'react';
import BigNumber from 'bignumber.js';
import {Button, chakra, CloseButton, Dialog, Field, Flex, Input, NativeSelect, Portal} from '@chakra-ui/react';
import {LuPlus, LuX} from 'react-icons/lu';
import {
    builderToJson, builderTypeOptions, CoinPicker, COIN_MESSAGE, defaultsLeft, emptyElement, emptyMessageValue, enumZeroName, fieldUnitHint, hgVariant,
    initialBuilderValues, isAnyValue, isLockedPath, isMessageValue, MSG_DESCRIPTORS, Notice, parseCustomMessage, registeredMsgTypeUrls, replacesEverything,
    searchTypeOptions, signerLock, typeMessage, withSigner,
    type ActionContext, type ActionFields, type FieldDescriptor, type FieldValue, type MapRow, type MessageValue, type MsgTypeOption, type SignerLock,
} from '@bze/bze-ui-kit';
import {inputProps, monoProps} from './forms';

const T = MSG_DESCRIPTORS;
/** Every type the builder offers: the registered ones but the settle message. */
const ALL_OPTIONS = builderTypeOptions(T, registeredMsgTypeUrls());

/** What the builder keeps in the custom message's `builder` field, so Edit reopens the form as it was. */
export interface BuilderState {
    typeUrl: string;
    values: MessageValue;
}

/**
 * The builder's state of a custom message, when the message's JSON is still what that state builds (a message
 * edited by hand since then reopens the builder empty).
 */
export function readBuilderState(fields: ActionFields, daoAddress: string): BuilderState | null {
    if (!fields.builder) return null;
    try {
        const state = JSON.parse(fields.builder) as BuilderState;
        if (typeof state?.typeUrl !== 'string' || !isMessageValue(state.values) || !T.types[state.typeUrl]) return null;
        const built = builderToJson(T, state.typeUrl, state.values, daoAddress);
        return built.ok && built.text === fields.json ? state : null;
    } catch {
        return null;
    }
}

const MAX_DEPTH = 8;
const label = {fontSize: '14px', fontWeight: '600'} as const;
const faint = {fontSize: '12px', lineHeight: '1.5', color: 'hg.text.faint'} as const;

/** What a kind is called next to its field. */
const kindText = (f: FieldDescriptor): string => {
    const one = (() => {
        switch (f.kind) {
            case 'string': return 'text';
            case 'bool': return 'yes / no';
            case 'int32': case 'uint32': case 'int64': case 'uint64': return 'whole number';
            case 'float': return 'number';
            case 'decimal': return 'decimal';
            case 'bytes': return 'base64';
            case 'duration': return 'seconds';
            case 'timestamp': return 'UTC time';
            case 'enum': return 'choice';
            case 'message': return f.ref === COIN_MESSAGE ? 'coin' : (f.ref ?? '').split('.').pop() ?? 'message';
            case 'any': return 'message';
            case 'map': return 'key → value';
            default: return 'raw JSON only';
        }
    })();
    return f.repeated ? `list of ${one}` : one;
};

const PLACEHOLDERS: Record<string, string> = {
    int32: 'e.g. 10', uint32: 'e.g. 10', int64: 'e.g. 10', uint64: 'e.g. 10', float: 'e.g. 1.5', decimal: 'e.g. 0.4',
    bytes: 'base64', duration: 'seconds, e.g. 86400 for a day', timestamp: '2027-01-31T12:00:00Z',
};

type Path = (string | number)[];

let rowKeySeq = 0;
/** A React key no row has had yet. */
const nextRowKey = () => ++rowKeySeq;
/** The keys of a list's rows: its own while they match the row count, else fresh ones. */
const keysOf = (keys: Record<string, number[]>, path: string, count: number): number[] =>
    keys[path]?.length === count ? keys[path] : Array.from({length: count}, (_v, i) => -(i + 1));

/** Sets the value at `path` (message fields, list rows, and `value` inside a packed message), copying on the way. */
function setIn(root: FieldValue, path: Path, next: FieldValue): FieldValue {
    if (path.length === 0) return next;
    const [head, ...rest] = path;
    if (Array.isArray(root) && typeof head === 'number') {
        const copy = [...(root as FieldValue[])];
        copy[head] = setIn(copy[head] ?? null, rest, next);
        return copy;
    }
    if (isAnyValue(root) && head === 'value') return {...root, value: setIn(root.value, rest, next) as MessageValue};
    const obj = (root && typeof root === 'object' && !Array.isArray(root) ? root : {}) as MessageValue;
    return {...obj, [head]: setIn(obj[head as string] ?? null, rest, next)};
}

interface Env {
    ctx: ActionContext;
    lock: SignerLock | null;
    /** Field problems by JSON path, shown once the user tried to use the message. */
    problems: Map<string, string>;
    set: (path: Path, value: FieldValue) => void;
    /** Stable React keys of a list's rows (by the list's JSON path), so removing a row never hands its state to the next one. */
    rowKeys: (path: string, count: number) => number[];
    addRow: (at: Path, path: string, rows: FieldValue[], row: FieldValue) => void;
    removeRow: (at: Path, path: string, rows: FieldValue[], index: number) => void;
    anyOptions: MsgTypeOption[];
}

interface NodeProps {
    field: FieldDescriptor;
    value: FieldValue | undefined;
    /** Where the value sits in the form's state. */
    at: Path;
    /** Its JSON path, as the problems name it ("amount[0].denom"). */
    path: string;
    depth: number;
    env: Env;
    /** The message the field belongs to (its proto name), for the unit of an amount. */
    owner?: string;
}

const Problem = ({env, path}: {env: Env; path: string}) => {
    const message = env.problems.get(path);
    return message ? <chakra.span fontSize="12px" fontWeight="500" color="hg.danger.text" role="alert" data-testid={`builder-problem-${path}`}>{message}</chakra.span> : null;
};

const RowButton = ({onClick, children, testId}: {onClick: () => void; children: ReactNode; testId: string}) => (
    <chakra.button
        type="button" alignSelf="flex-start" display="inline-flex" alignItems="center" gap="6px" color="hg.link" fontSize="14px" fontWeight="600" cursor="pointer"
        onClick={onClick} data-testid={testId}
    >
        {children}
    </chakra.button>
);

const RemoveButton = ({onClick, name, testId}: {onClick: () => void; name: string; testId: string}) => (
    <chakra.button
        type="button" flex="none" w="40px" h="40px" display="inline-flex" alignItems="center" justifyContent="center" borderRadius="10px" color="fg.muted"
        cursor="pointer" _hover={{color: 'fg', bg: 'hg.inset'}} aria-label={name} onClick={onClick} data-testid={testId}
    >
        <LuX aria-hidden />
    </chakra.button>
);

/** A group of nested fields: the inset box of the boards. */
const Group = ({children, testId}: {children: ReactNode; testId?: string}) => (
    <Flex direction="column" gap="14px" p="14px" borderRadius="12px" borderWidth="1px" borderColor="hg.hairline" bg="hg.inset" data-testid={testId}>{children}</Flex>
);

const RawOnly = ({note, testId}: {note?: string; testId: string}) => (
    <chakra.span {...faint} color="hg.text.secondary" data-testid={testId}>
        {`The builder cannot fill this field${note ? ` (${note})` : ''}: go on in raw JSON to set it.`}
    </chakra.span>
);

/** The fields of one message, in the order of its proto file. */
const MessageFields = ({protoName, value, at, path, depth, env}: {protoName: string | undefined; value: MessageValue; at: Path; path: string; depth: number; env: Env}) => (
    <>
        {(T.messages[protoName ?? '']?.fields ?? []).map((f) => (
            <FieldBlock
                key={f.name} field={f} value={value[f.name]} at={[...at, f.name]} path={path ? `${path}.${f.name}` : f.name} depth={depth} env={env} owner={protoName}
            />
        ))}
    </>
);

/** One field: its name, its kind, the control, the proto comment and its problem. */
const FieldBlock = (props: NodeProps) => {
    const {field, path, env, owner} = props;
    const unit = fieldUnitHint(owner, field.name);
    const control = field.kind === 'unsupported' ? <RawOnly note={field.note} testId={`builder-raw-only-${path}`} />
        : field.kind === 'map' ? <MapInput {...props} />
            : field.repeated ? <ListInput {...props} />
                : <ElementInput {...props} inList={false} />;
    const notes = (
        <>
            {unit && <chakra.span {...faint} color="hg.text.secondary" data-testid={`builder-unit-${path}`}>{unit}</chakra.span>}
            {field.doc && <chakra.span {...faint}>{field.doc}</chakra.span>}
            <Problem env={env} path={path} />
        </>
    );
    const head = (
        <>
            <chakra.span {...label} fontFamily="mono">{field.name}</chakra.span>
            <chakra.span {...faint}>{kindText(field)}</chakra.span>
        </>
    );
    // several inputs (rows, a map's pairs, a coin's amount and denom, nested fields) are a fieldset, never one Field: each input keeps its own id
    const several = field.repeated || ['map', 'message', 'any', 'unsupported'].includes(field.kind);
    if (several) {
        return (
            <chakra.fieldset border="0" p="0" m="0" minW="0" display="flex" flexDirection="column" gap="6px" data-testid={`builder-field-${path}`}>
                <chakra.legend p="0" mb="6px" display="flex" alignItems="baseline" gap="8px" flexWrap="wrap">{head}</chakra.legend>
                {control}
                {notes}
            </chakra.fieldset>
        );
    }
    return (
        <Field.Root data-testid={`builder-field-${path}`}>
            <Flex align="baseline" gap="8px" wrap="wrap">
                <Field.Label {...label} fontFamily="mono" m="0">{field.name}</Field.Label>
                <chakra.span {...faint}>{kindText(field)}</chakra.span>
            </Flex>
            {control}
            {notes}
        </Field.Root>
    );
};

const ListInput = ({field, value, at, path, depth, env}: NodeProps) => {
    const rows = Array.isArray(value) ? (value as FieldValue[]) : [];
    const keys = env.rowKeys(path, rows.length);
    const wide = field.kind === 'message' || field.kind === 'any';
    return (
        <Flex direction="column" gap="10px">
            {rows.map((row, i) => (
                <Flex key={keys[i]} direction="column" gap="4px">
                    <Flex gap="8px" align={wide ? 'flex-start' : 'center'}>
                        <chakra.div flex="1" minW="0">
                            <ElementInput field={field} value={row} at={[...at, i]} path={`${path}[${i}]`} depth={depth} env={env} inList name={`${field.name} ${i + 1}`} />
                        </chakra.div>
                        <RemoveButton name={`Remove row ${i + 1} of ${field.name}`} onClick={() => env.removeRow(at, path, rows, i)} testId={`builder-remove-${path}[${i}]`} />
                    </Flex>
                    <Problem env={env} path={`${path}[${i}]`} />
                </Flex>
            ))}
            <RowButton onClick={() => env.addRow(at, path, rows, emptyElement(T, field, depth))} testId={`builder-add-${path}`}>
                <LuPlus aria-hidden /> {`Add ${field.ref === COIN_MESSAGE ? 'a coin' : 'a row'}`}
            </RowButton>
        </Flex>
    );
};

const MapInput = ({field, value, at, path, env}: NodeProps) => {
    const rows = Array.isArray(value) ? (value as MapRow[]) : [];
    const keys = env.rowKeys(path, rows.length);
    const setRow = (i: number, row: MapRow) => env.set(at, rows.map((r, j) => (j === i ? row : r)));
    return (
        <Flex direction="column" gap="10px">
            {rows.map(([key, text], i) => (
                <Flex key={keys[i]} direction="column" gap="4px">
                    <Flex gap="8px" align="center">
                        <Input {...inputProps} {...monoProps} flex="1" placeholder="key" aria-label={`${field.name} key ${i + 1}`} value={key} onChange={(e) => setRow(i, [e.target.value, text])} data-testid={`builder-input-${path}[${i}].key`} />
                        <Input {...inputProps} flex="2" placeholder="value" aria-label={`${field.name} value ${i + 1}`} value={text} onChange={(e) => setRow(i, [key, e.target.value])} data-testid={`builder-input-${path}[${i}].value`} />
                        <RemoveButton name={`Remove row ${i + 1} of ${field.name}`} onClick={() => env.removeRow(at, path, rows, i)} testId={`builder-remove-${path}[${i}]`} />
                    </Flex>
                    <Problem env={env} path={`${path}[${i}]`} />
                </Flex>
            ))}
            <RowButton onClick={() => env.addRow(at, path, rows, ['', ''])} testId={`builder-add-${path}`}><LuPlus aria-hidden /> Add a row</RowButton>
        </Flex>
    );
};

const ElementInput = ({field, value, at, path, depth, env, inList, name = field.name}: NodeProps & {inList: boolean; /** The accessible name (a row's number in a list). */ name?: string}) => {
    const testId = `builder-input-${path}`;
    if (isLockedPath(env.lock, at)) {
        return (
            <Flex direction="column" gap="4px">
                <Input {...inputProps} {...monoProps} value={env.ctx.dao.address} readOnly aria-readonly="true" aria-label={`${name} (the DAO)`} color="fg.muted" data-testid={testId} data-locked="true" />
                <chakra.span {...faint} data-testid="builder-locked">{"The DAO signs this message, so this is always the DAO's own address."}</chakra.span>
            </Flex>
        );
    }
    switch (field.kind) {
        case 'bool':
            return (
                <chakra.label display="inline-flex" alignItems="center" gap="8px" fontSize="14px" cursor="pointer">
                    <chakra.input type="checkbox" w="18px" h="18px" checked={value === true} onChange={(e) => env.set(at, e.target.checked)} data-testid={testId} aria-label={name} />
                    Yes
                </chakra.label>
            );
        case 'enum': {
            const values = T.enums[field.ref ?? ''] ?? [];
            // the 0 value is what the chain reads for the field left out: it is named, never "not set"
            const zero = enumZeroName(T, field.ref);
            const picked = typeof value === 'string' && value !== '' ? value : zero !== null ? '0' : '';
            return (
                <NativeSelect.Root>
                    <NativeSelect.Field {...inputProps} value={picked} onChange={(e) => env.set(at, e.target.value)} aria-label={name} data-testid={testId}>
                        {zero === null && <option value="">Not set (0)</option>}
                        {values.map(([name, n]) => <option key={n} value={String(n)}>{`${name} (${n})`}</option>)}
                    </NativeSelect.Field>
                    <NativeSelect.Indicator />
                </NativeSelect.Root>
            );
        }
        case 'message': {
            if (depth >= MAX_DEPTH) return <RawOnly note="nested too deep" testId={`builder-raw-only-${path}`} />;
            if (!isMessageValue(value)) {
                return (
                    <RowButton onClick={() => env.set(at, emptyMessageValue(T, field.ref, depth + 1))} testId={`builder-set-${path}`}>
                        <LuPlus aria-hidden /> {`Set ${field.name}`}
                    </RowButton>
                );
            }
            const removable = !field.required && !inList;
            const body = field.ref === COIN_MESSAGE
                ? <CoinInput value={value} at={at} path={path} env={env} name={name} />
                : <Group testId={`builder-group-${path}`}><MessageFields protoName={field.ref} value={value} at={at} path={path} depth={depth + 1} env={env} /></Group>;
            return (
                <Flex direction="column" gap="6px">
                    {body}
                    {removable && <RowButton onClick={() => env.set(at, null)} testId={`builder-unset-${path}`}><LuX aria-hidden /> {`Leave ${field.name} out`}</RowButton>}
                </Flex>
            );
        }
        case 'any': {
            const picked = isAnyValue(value) ? value : null;
            const pick = (typeUrl: string) => env.set(at, typeUrl ? {typeUrl, value: emptyMessageValue(T, T.types[typeUrl], depth + 1)} : {typeUrl: '', value: {}});
            return (
                <Group testId={`builder-group-${path}`}>
                    <NativeSelect.Root>
                        <NativeSelect.Field {...inputProps} value={picked?.typeUrl ?? ''} onChange={(e) => pick(e.target.value)} aria-label={`Message type of ${field.name}`} data-testid={`builder-any-type-${path}`}>
                            <option value="">Pick the message type</option>
                            {env.anyOptions.map((o) => <option key={o.typeUrl} value={o.typeUrl}>{o.name}</option>)}
                        </NativeSelect.Field>
                        <NativeSelect.Indicator />
                    </NativeSelect.Root>
                    {picked?.typeUrl && depth < MAX_DEPTH && (
                        <MessageFields protoName={T.types[picked.typeUrl]} value={picked.value} at={[...at, 'value']} path={path} depth={depth + 1} env={env} />
                    )}
                </Group>
            );
        }
        default:
            return (
                <Input
                    {...inputProps}
                    {...(field.kind === 'string' || field.kind === 'bytes' ? monoProps : {})}
                    inputMode={['int32', 'uint32', 'int64', 'uint64'].includes(field.kind) ? 'numeric' : field.kind === 'decimal' || field.kind === 'float' || field.kind === 'duration' ? 'decimal' : undefined}
                    placeholder={PLACEHOLDERS[field.kind]}
                    aria-label={name}
                    value={typeof value === 'string' ? value : ''}
                    onChange={(e) => env.set(at, e.target.value)}
                    data-testid={testId}
                />
            );
    }
};

/** A coin: the amount in the token's smallest unit and the token from the app's list, or a denom typed by hand. */
const CoinInput = ({value, at, path, env, name}: {value: MessageValue; at: Path; path: string; env: Env; name: string}) => {
    const {ctx} = env;
    const options = ctx.knownCoins ?? ctx.coins ?? [];
    const denom = typeof value.denom === 'string' ? value.denom : '';
    const amount = typeof value.amount === 'string' ? value.amount : '';
    const [typed, setTyped] = useState(options.length === 0 || (denom !== '' && !options.some((o) => o.denom === denom)));
    const decimals = denom ? ctx.decimalsOf(denom) : null;
    const display = decimals !== null && decimals > 0 && /^\d+$/.test(amount) ? `= ${new BigNumber(amount).shiftedBy(-decimals).toFormat()} ${ctx.ticker(denom)}` : null;
    return (
        <Flex direction="column" gap="4px">
            <Flex gap="8px" wrap={{base: 'wrap', md: 'nowrap'}}>
                <Input
                    {...inputProps} flex="1" minW="140px" inputMode="numeric" placeholder="amount, smallest unit" aria-label={`${name} amount`}
                    value={amount} onChange={(e) => env.set([...at, 'amount'], e.target.value)} data-testid={`builder-input-${path}.amount`}
                />
                {typed ? (
                    <Input
                        {...inputProps} {...monoProps} flex="1" minW="140px" placeholder="denom, e.g. ubze" aria-label={`${name} denom`}
                        value={denom} onChange={(e) => env.set([...at, 'denom'], e.target.value)} data-testid={`builder-input-${path}.denom`}
                    />
                ) : (
                    <CoinPicker
                        variant="inline" size="md" value={denom} options={options} ariaLabel={`${name} token`} placeholder="Pick a token"
                        onChange={(d) => env.set([...at, 'denom'], d)} testId={`builder-coin-${path}`}
                    />
                )}
            </Flex>
            <Flex gap="10px" align="center" wrap="wrap">
                {display && <chakra.span {...faint} data-testid={`builder-coin-display-${path}`}>{display}</chakra.span>}
                {options.length > 0 && (
                    <chakra.button type="button" {...faint} color="hg.link" cursor="pointer" onClick={() => setTyped(!typed)} data-testid={`builder-coin-mode-${path}`}>
                        {typed ? 'Pick from the list' : 'Type a denom'}
                    </chakra.button>
                )}
            </Flex>
            <Problem env={env} path={`${path}.denom`} />
            <Problem env={env} path={`${path}.amount`} />
        </Flex>
    );
};

interface DialogProps {
    ctx: ActionContext;
    /** The form as it was, to edit it again; null starts with the type search. */
    initial: BuilderState | null;
    /** The message passed the custom message check: its JSON text and the builder's state. */
    onUse: (json: string, state: BuilderState) => void;
    /** Go on in the raw JSON editor with what the form builds so far. */
    onRaw: (json: string, /** The fields only raw JSON can write, by JSON path: the raw editor names them. */ rawOnly: string[]) => void;
    onClose: () => void;
}

/**
 * The custom message's builder (BFE-436): search a message type, fill one input per field, and the message goes
 * through `parseCustomMessage` like a pasted one before it is used. The signer is the DAO's address and locked.
 */
export const MessageBuilderDialog = ({ctx, initial, onUse, onRaw, onClose}: DialogProps) => {
    const allOptions = ALL_OPTIONS;
    const [state, setState] = useState<BuilderState | null>(initial);
    const [query, setQuery] = useState('');
    const [tried, setTried] = useState(false);
    const [checkError, setCheckError] = useState<string | null>(null);
    /** The fields left at their default were shown; the next "Use" goes ahead. */
    const [confirming, setConfirming] = useState(false);
    /** Stable row keys per list path; a list without its own (reopened, or moved by a removed parent row) is numbered fresh. */
    const [keys, setKeys] = useState<Record<string, number[]>>({});

    const lock = state ? signerLock(state.typeUrl) : null;
    const defaults = state ? defaultsLeft(T, state.typeUrl, state.values) : [];
    const built = state ? builderToJson(T, state.typeUrl, state.values, ctx.dao.address) : null;
    const problems = new Map(tried && built && !built.ok ? built.problems.map((p) => [p.path, p.message] as const) : []);
    const unknownProblems = tried && built && !built.ok ? built.problems.filter((p) => p.path === '') : [];

    const env: Env = {
        ctx,
        lock,
        problems,
        anyOptions: allOptions,
        set: (path, value) => {
            if (!state) return;
            setCheckError(null);
            setConfirming(false);
            setState({...state, values: withSigner(setIn(state.values, path, value) as MessageValue, lock, ctx.dao.address)});
        },
        rowKeys: (path, count) => keysOf(keys, path, count),
        addRow: (at, path, rows, row) => {
            setKeys({...keys, [path]: [...keysOf(keys, path, rows.length), nextRowKey()]});
            env.set(at, [...rows, row]);
        },
        removeRow: (at, path, rows, index) => {
            setKeys({...keys, [path]: keysOf(keys, path, rows.length).filter((_k, j) => j !== index)});
            env.set(at, rows.filter((_r, j) => j !== index));
        },
    };

    const choose = (typeUrl: string) => {
        setTried(false);
        setCheckError(null);
        setConfirming(false);
        setKeys({});
        setState({typeUrl, values: initialBuilderValues(T, typeUrl, ctx.dao.address)});
    };

    const use = () => {
        setTried(true);
        if (!state || !built?.ok) return;
        const parsed = parseCustomMessage(built.text, ctx);
        if (!parsed.ok) {
            setCheckError(parsed.error);
            return;
        }
        // a notice, not a block: the first "Use" lists what was left at its default, the second goes ahead
        if (defaults.length > 0 && !confirming) {
            setConfirming(true);
            return;
        }
        onUse(built.text, state);
    };

    const picked = state ? allOptions.find((o) => o.typeUrl === state.typeUrl) : undefined;
    const matches = searchTypeOptions(allOptions, query);
    const fields = state ? typeMessage(T, state.typeUrl)?.fields ?? [] : [];

    return (
        <Dialog.Root open onOpenChange={(e) => { if (!e.open) onClose(); }} placement="center" scrollBehavior="inside" closeOnInteractOutside={false}>
            <Portal>
                <Dialog.Backdrop />
                <Dialog.Positioner p={{base: 0, md: undefined}}>
                    <Dialog.Content
                        w={{base: '100vw', md: '720px'}} maxW="100vw" h={{base: '100dvh', md: 'auto'}} maxH={{base: '100dvh', md: '90vh'}}
                        m={{base: 0, md: undefined}} borderRadius={{base: 0, md: '20px'}} bg="hg.card" borderWidth={{base: 0, md: '1px'}} borderColor="hg.hairline"
                        data-testid="message-builder"
                    >
                        <Dialog.Header px={{base: '16px', md: '24px'}} pt={{base: '14px', md: '24px'}} pb="10px" pe="64px" flexDirection="column" alignItems="flex-start" gap="2px" borderBottomWidth={{base: '1px', md: 0}} borderColor="hg.hairline">
                            <Dialog.Title fontSize={{base: '17px', md: '19px'}} fontWeight="700">{picked ? picked.name : 'Build a message'}</Dialog.Title>
                            <chakra.span fontSize="13px" color="fg.muted" fontFamily={picked ? 'mono' : undefined} wordBreak="break-all" data-testid="message-builder-subtitle">
                                {picked ? picked.typeUrl : 'Pick the message type, then fill in its fields. It runs as the DAO.'}
                            </chakra.span>
                        </Dialog.Header>
                        <Dialog.Body px={{base: '16px', md: '24px'}} pt="14px" pb="20px">
                            {!state ? (
                                <Flex direction="column" gap="12px">
                                    <Input
                                        {...inputProps} autoFocus placeholder="Search, e.g. change admin or MsgSend" aria-label="Search message types"
                                        value={query} onChange={(e) => setQuery(e.target.value)} data-testid="builder-search"
                                    />
                                    {matches.length === 0 && <chakra.p m="0" fontSize="14px" color="hg.text.secondary" data-testid="builder-no-match">{`No message type matches "${query.trim()}".`}</chakra.p>}
                                    <chakra.ul listStyleType="none" m="0" p="0" display="flex" flexDirection="column" gap="4px" aria-label="Message types" data-testid="builder-types">
                                        {matches.map((o, i) => (
                                            <chakra.li key={o.typeUrl} display="flex" flexDirection="column" gap="4px">
                                                {i > 0 && o.common !== matches[i - 1].common && <chakra.hr borderColor="hg.hairline" my="6px" />}
                                                <chakra.button
                                                    type="button" w="100%" textAlign="start" display="flex" flexDirection="column" gap="2px" px="12px" py="10px"
                                                    borderRadius="12px" cursor="pointer" _hover={{bg: 'hg.inset'}} onClick={() => choose(o.typeUrl)} data-testid={`builder-type-${o.typeUrl}`}
                                                >
                                                    <chakra.span fontSize="15px" fontWeight="600">{o.name}</chakra.span>
                                                    <chakra.span fontSize="12px" fontFamily="mono" color="hg.text.faint" wordBreak="break-all">{o.typeUrl}</chakra.span>
                                                </chakra.button>
                                            </chakra.li>
                                        ))}
                                    </chakra.ul>
                                </Flex>
                            ) : (
                                <Flex direction="column" gap="16px" data-testid="builder-form">
                                    {fields.length === 0 && <chakra.p m="0" fontSize="14px" color="hg.text.secondary">This message has no fields.</chakra.p>}
                                    <MessageFields protoName={T.types[state.typeUrl]} value={state.values} at={[]} path="" depth={0} env={env} />
                                    {unknownProblems.map((p) => <Notice key={p.message} status="danger">{p.message}</Notice>)}
                                    {tried && built && !built.ok && unknownProblems.length === 0 && (
                                        <chakra.p m="0" fontSize="13px" fontWeight="500" color="hg.danger.text" role="alert" data-testid="builder-has-problems">Some fields need a fix: see the lines in red.</chakra.p>
                                    )}
                                    {checkError && (
                                        <Notice status="danger" title="The chain would refuse this">
                                            <span role="alert" data-testid="builder-check-error">{checkError}</span>
                                        </Notice>
                                    )}
                                    {confirming && (
                                        <Notice status="warning" title={replacesEverything(state.typeUrl) ? 'This message replaces every field, the empty ones too' : 'Some fields are left at their default'}>
                                            <chakra.span display="block" data-testid="builder-defaults-intro">
                                                {replacesEverything(state.typeUrl)
                                                    ? 'Whatever the record holds now is replaced. For the fields left empty the chain will read:'
                                                    : 'For the fields left empty the chain will read:'}
                                            </chakra.span>
                                            <chakra.ul m="0" mt="6px" ps="18px" data-testid="builder-defaults">
                                                {defaults.map((d) => <li key={d.path}><chakra.span fontFamily="mono">{d.path}</chakra.span>{`: ${d.reads}`}</li>)}
                                            </chakra.ul>
                                        </Notice>
                                    )}
                                </Flex>
                            )}
                        </Dialog.Body>
                        <Dialog.Footer px={{base: '16px', md: '24px'}} pb={{base: '16px', md: '24px'}} pt="0" gap="8px" flexWrap="wrap" justifyContent="space-between">
                            {state ? (
                                <>
                                    <Flex gap="4px" wrap="wrap">
                                        <Button variant="ghost" color="hg.link" onClick={() => { setState(null); setTried(false); setCheckError(null); setConfirming(false); }} data-testid="builder-change-type">Change type</Button>
                                        <Button variant="ghost" color="hg.link" onClick={() => built && onRaw(built.text, built.ok ? [] : built.problems.filter((p) => p.rawOnly).map((p) => p.path))} data-testid="builder-to-raw">Go on in raw JSON</Button>
                                    </Flex>
                                    <Button variant={hgVariant('primary')} onClick={use} data-testid="builder-use">{confirming ? 'Use it as shown' : 'Use this message'}</Button>
                                </>
                            ) : (
                                <Button variant="ghost" color="hg.link" ms="auto" onClick={onClose} data-testid="builder-cancel">Cancel</Button>
                            )}
                        </Dialog.Footer>
                        <Dialog.CloseTrigger asChild top={{base: '8px', md: '18px'}} insetEnd={{base: '8px', md: '18px'}}>
                            <CloseButton boxSize="44px" aria-label="Close" data-testid="message-builder-close" />
                        </Dialog.CloseTrigger>
                    </Dialog.Content>
                </Dialog.Positioner>
            </Portal>
        </Dialog.Root>
    );
};
