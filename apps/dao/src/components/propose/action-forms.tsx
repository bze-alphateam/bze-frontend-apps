'use client';

import {useState, type ComponentType} from 'react';
import {Button, Field, Input, Textarea} from '@chakra-ui/react';
import {chakra, Flex} from '@chakra-ui/react';
import {
    byCoinBalance, CoinPicker, hgVariant, msgTypeName, Notice, payFormModel, ACCEPT_ID, NOMINATE_ID, WITHDRAW_ID, CUSTOM_ID,
    customPlaceholder, ELECTORATE_ID, MEMBERS_ID, METADATA_ID, PAY_ID, RULES_ID, SUB_ADMIN_ID, SUB_EXECUTE_ID, type ActionFields,
} from '@bze/bze-ui-kit';
import {
    AcceptForm, ElectorateForm, inputProps, monoProps, textareaProps, MembersForm, MetadataForm, NominateForm, RulesForm, SubAdminForm, SubExecuteForm, WithdrawForm,
    type ActionFormProps,
} from './forms';

import {TOKEN_FORMS} from './token-forms';
import {MessageBuilderDialog, readBuilderState} from './message-builder';

export type {ActionFormProps};

const label = {fontSize: '14px', fontWeight: '600'} as const;
const helper = {fontSize: '12px', color: 'hg.text.faint'} as const;

/** The amount and its token in one field, as on the board: the number on the left, the token on the right. */
const fieldBox = {
    display: 'flex', alignItems: 'center', gap: '10px', h: '48px', px: '14px', borderRadius: '12px', bg: 'hg.inset',
    borderWidth: '1px', borderColor: 'hg.lineStrong', _focusWithin: {borderColor: 'app.focusRing'},
} as const;

const PayForm = ({fields, onChange, ctx, error}: ActionFormProps) => {
    const set = (patch: ActionFields) => onChange({...fields, ...patch});
    // the treasury's coins, with the treasury's amount of each; the picker sorts them by that amount
    const {decimals, heldAmount, heldText, options} = payFormModel(fields, ctx);

    return (
        <Flex direction="column" gap="16px">
            {ctx.treasury === null && <chakra.p m="0" fontSize="13px" color="hg.text.secondary">The treasury could not be read right now, so its tokens cannot be listed.</chakra.p>}
            <chakra.div display="grid" gridTemplateColumns={{base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))'}} gap="16px" data-testid="pay-grid">
                <Field.Root>
                    <Field.Label {...label}>Amount</Field.Label>
                    <chakra.span {...fieldBox} w="100%">
                        <chakra.input
                            flex="1" minW="0" bg="transparent" border="0" outline="none" color="fg" fontSize="15px" fontWeight="500"
                            inputMode="decimal" placeholder="e.g. 250" aria-label="Amount" value={fields.amount ?? ''}
                            onChange={(e) => set({amount: e.target.value})} data-testid="pay-amount"
                        />
                        <Button
                            type="button" size="xs" variant="ghost" flex="none" disabled={heldAmount === null} onClick={() => heldAmount !== null && set({amount: heldAmount})}
                            aria-label="Pay the treasury's full amount of this token" data-testid="pay-max"
                        >
                            Max
                        </Button>
                        <CoinPicker
                            variant="inline" size="md" value={fields.denom ?? ''} options={options} compare={byCoinBalance} showBalance
                            ariaLabel="Token to pay" placeholder={ctx.treasury === null ? "Unavailable" : "No tokens"} disabled={options.length === 0}
                            onChange={(denom) => set({denom})} testId="pay-denom"
                        />
                    </chakra.span>
                    {heldText && <Field.HelperText {...helper} data-testid="pay-held">{`Treasury holds ${heldText}.`}</Field.HelperText>}
                    {decimals === null && <Field.HelperText {...helper}>This token is not known to the app: write the amount in its smallest unit.</Field.HelperText>}
                </Field.Root>
                <Field.Root>
                    <Field.Label {...label}>To</Field.Label>
                    <Input {...inputProps} {...monoProps} placeholder="bze1…" value={fields.to ?? ''} onChange={(e) => set({to: e.target.value})} data-testid="pay-to" />
                </Field.Root>
            </chakra.div>
            {error && <chakra.p m="0" fontSize="13px" fontWeight="500" color="hg.danger.text" role="alert" data-testid="action-error">{error}</chakra.p>}
        </Flex>
    );
};

/** The raw JSON editor's line: what it reads, and who signs. */
const customJsonHelp = (daoAddress: string): string =>
    `Field names exactly as in the chain's proto files, enums as numbers, durations as nanoseconds. It runs as the DAO, so every signer must be the DAO's own address (${daoAddress}).`;

/** The value at a JSON path ("grant.authorization", "msgs[0].x") of a JSON text, undefined when it is not there or the text does not parse. */
const valueAt = (json: string, path: string): unknown => {
    let node: unknown;
    try {
        node = JSON.parse(json);
    } catch {
        return undefined;
    }
    for (const part of path.split(/\.|\[(\d+)\]/).filter((p) => p !== undefined && p !== '')) {
        if (node === null || typeof node !== 'object') return undefined;
        node = (node as Record<string, unknown>)[part];
    }
    return node;
};

/** The fields the builder handed over as raw-JSON-only (space-separated paths) that the JSON still lacks. */
const stillMissing = (json: string, rawOnly: string): string[] =>
    rawOnly.split(' ').filter((p) => p !== '' && valueAt(json, p) === undefined);

/**
 * Custom message (BFE-436): the builder first (search a type, one input per field), raw JSON as the advanced way.
 * Both end in `fields.json`, which the entry checks with `parseCustomMessage`; `fields.builder` only lets Edit
 * reopen the builder as it was.
 */
const CustomForm = ({fields, onChange, ctx, error}: ActionFormProps) => {
    const [building, setBuilding] = useState(false);
    const state = readBuilderState(fields, ctx.dao.address);
    const json = fields.json ?? '';
    const name = state ? msgTypeName(state.typeUrl) : null;
    const missing = stillMissing(json, fields.rawOnly ?? '');

    return (
        <Flex direction="column" gap="16px">
            <Flex direction="column" gap="8px">
                <Flex gap="10px" align="center" wrap="wrap">
                    <Button variant={hgVariant(state ? 'secondary' : 'primary')} size="md" onClick={() => setBuilding(true)} data-testid="custom-build">
                        {state ? 'Edit in the builder' : 'Build the message'}
                    </Button>
                </Flex>
                <chakra.span {...helper} data-testid="custom-build-line">
                    {name ? `Built: ${name}.` : 'Pick the message type and fill in one box per field.'}
                </chakra.span>
            </Flex>
            <Field.Root>
                <Field.Label {...label}>Or write it as JSON (advanced)</Field.Label>
                <Textarea
                    {...textareaProps}
                    {...monoProps}
                    value={json}
                    onChange={(e) => onChange({...fields, json: e.target.value})}
                    rows={6}
                    placeholder={customPlaceholder(ctx.dao.address)}
                    data-testid="custom-json"
                />
                <Field.HelperText {...helper} data-testid="custom-json-help">{customJsonHelp(ctx.dao.address)}</Field.HelperText>
            </Field.Root>
            {missing.length > 0 && (
                <Notice status="warning" title="Still to add in the JSON">
                    <span data-testid="custom-raw-missing">
                        {`The builder cannot fill ${missing.map((p) => `"${p}"`).join(', ')}: add ${missing.length === 1 ? 'it' : 'them'} above.`}
                    </span>
                </Notice>
            )}
            {error && (
                <Notice status="danger" title="The chain would refuse this">
                    <span role="alert" data-testid="action-error">{error}</span>
                </Notice>
            )}
            {building && (
                <MessageBuilderDialog
                    ctx={ctx}
                    initial={state}
                    onUse={(text, next) => { onChange({...fields, json: text, builder: JSON.stringify(next), rawOnly: ''}); setBuilding(false); }}
                    onRaw={(text, rawOnly) => { onChange({...fields, json: text, builder: '', rawOnly: rawOnly.join(' ')}); setBuilding(false); }}
                    onClose={() => setBuilding(false)}
                />
            )}
        </Flex>
    );
};

/**
 * The form of each registry entry, by `ActionEntry.id`. **Extension point:** a new entry in
 * `lib/actions/registry.ts` gets its form here; the list, review, draft and submit pick it up.
 */
export const ACTION_FORMS: Record<string, ComponentType<ActionFormProps>> = {
    [PAY_ID]: PayForm,
    [METADATA_ID]: MetadataForm,
    [RULES_ID]: RulesForm,
    [MEMBERS_ID]: MembersForm,
    [ELECTORATE_ID]: ElectorateForm,
    [NOMINATE_ID]: NominateForm,
    [WITHDRAW_ID]: WithdrawForm,
    [ACCEPT_ID]: AcceptForm,
    [SUB_ADMIN_ID]: SubAdminForm,
    [SUB_EXECUTE_ID]: SubExecuteForm,
    [CUSTOM_ID]: CustomForm,
    ...TOKEN_FORMS,
};
