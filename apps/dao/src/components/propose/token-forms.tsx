'use client';

import type {ReactNode} from 'react';
import {Button, chakra, Field, Flex, Input, NativeSelect, Textarea} from '@chakra-ui/react';
import {LuCheck, LuX} from 'react-icons/lu';
import {
    adminTokenDecimals, adminTokenFees, adminTokenTicker, DEFAULT_FEE_SETTINGS, feeValueText, findAction, formFields, heldOf, InfoTip, MAX_GAS_SURCHARGE_PCT,
    MAX_TOKEN_DESCRIPTION_LENGTH, MAX_TOKEN_NAME_LENGTH, MAX_TRANSFER_FEE_PCT, renounceTokenText, startingFields, stopMintingText, supplyPreview,
    TOKEN_BRAND_KIT_ID, TOKEN_BURN_ID, TOKEN_FEES_ID, TOKEN_METADATA_ID, TOKEN_MINT_ID, TOKEN_RENOUNCE_ID, TOKEN_STOP_MINTING_ID, TOKEN_TRANSFER_ID, tokenAmountText,
    tokenFeeChanges, tokenFeeTips, tokenOfFields, tokensOf, transferTokenText, truncateDenom, unknownDecimalsText, type AdminToken,
} from '@bze/bze-ui-kit';
import {BrandKitBody} from './brand-kit-form';
import {inputProps, monoProps, textareaProps, type ActionFormProps} from './forms';
import {NomineeField} from './nominee-field';

const label = {fontSize: '14px', fontWeight: '600'} as const;
const helper = {fontSize: '12px', color: 'hg.text.faint'} as const;

/** A field with its unit on the right, inside the field's border. */
const fieldBox = {
    display: 'flex', alignItems: 'center', gap: '10px', h: '48px', px: '14px', borderRadius: '12px', bg: 'hg.inset', w: '100%',
    borderWidth: '1px', borderColor: 'hg.lineStrong', _focusWithin: {borderColor: 'app.focusRing'},
} as const;

const UnitField = ({name, tip, value, unit, placeholder, testId, onChange}: {
    name: string; tip?: string; value: string; unit: string; placeholder?: string; testId: string; onChange: (value: string) => void;
}) => (
    <Flex direction="column" gap="6px" w="100%">
        <Flex align="center" gap="2px" minH="24px">
            <chakra.span {...label}>{name}</chakra.span>
            {tip && <InfoTip label={`About the ${name.toLowerCase()}`} align="start" testId={`${testId}-tip`}>{tip}</InfoTip>}
        </Flex>
        <chakra.span {...fieldBox}>
            <chakra.input
                flex="1" minW="0" bg="transparent" border="0" outline="none" color="fg" fontSize="15px" fontWeight="500" inputMode="decimal"
                placeholder={placeholder} aria-label={name} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}
            />
            <chakra.span flex="none" fontSize="13px" color="hg.text.secondary">{unit}</chakra.span>
        </chakra.span>
    </Flex>
);

const Box = ({children, testId}: {children: ReactNode; testId?: string}) => (
    <Flex direction="column" gap="4px" px="14px" py="12px" borderRadius="12px" bg="hg.inset" borderWidth="1px" borderColor="hg.hairline" fontSize="14px" data-testid={testId}>{children}</Flex>
);

const Row = ({name, value, testId}: {name: string; value: string; testId?: string}) => (
    <Flex justify="space-between" gap="12px">
        <chakra.span color="hg.text.secondary">{name}</chakra.span>
        <chakra.strong textAlign="end" overflowWrap="anywhere" minW="0" data-testid={testId}>{value}</chakra.strong>
    </Flex>
);

const Effects = ({title, lines, ends = false, testId}: {title: string; lines: string[]; ends?: boolean; testId: string}) => (
    <Flex direction="column" gap="8px" data-testid={testId}>
        <chakra.strong fontSize="14px">{title}</chakra.strong>
        <chakra.ul m="0" p="0" listStyleType="none" display="flex" flexDirection="column" gap="6px">
            {lines.map((line) => (
                <chakra.li key={line} display="flex" gap="8px" alignItems="flex-start">
                    <chakra.span color={ends ? 'hg.danger.text' : 'hg.success.text'} display="flex" pt="3px" aria-hidden>{ends ? <LuX size={14} /> : <LuCheck size={14} />}</chakra.span>
                    <span>{line}</span>
                </chakra.li>
            ))}
        </chakra.ul>
    </Flex>
);

const Rule = () => <chakra.span h="1px" bg="hg.divider" my="8px" aria-hidden />;

/** `fields` are every value the form shows; `onChange` takes the ones the user set, and only those join the draft. */
export interface TokenFormProps extends ActionFormProps {
    token: AdminToken;
    ticker: string;
}

/** The frame of every token form: which token (only when the DAO has a choice), the form, the first problem. */
const tokenForm = (id: string, Body: (props: TokenFormProps) => ReactNode) => {
    const TokenForm = (props: ActionFormProps) => {
        const {fields, onChange, ctx, error} = props;
        const entry = findAction(id);
        const token = tokenOfFields(fields, ctx);
        // only the tokens the action is offered for (no minting once it is off)
        const choices = tokensOf(ctx).filter((t) => entry && startingFields(entry, ctx, t.denom).denom === t.denom);
        const name = (t: AdminToken) => {
            const ticker = adminTokenTicker(t, ctx);
            return choices.filter((c) => adminTokenTicker(c, ctx) === ticker).length > 1 ? `${ticker} (${truncateDenom(t.denom)})` : ticker;
        };
        return (
            <Flex direction="column" gap="16px">
                {entry && (choices.length > 1 || (!token && choices.length > 0)) && (
                    <Field.Root>
                        <Field.Label {...label}>Token</Field.Label>
                        <NativeSelect.Root>
                            <NativeSelect.Field
                                {...inputProps} value={token?.denom ?? ''} aria-label="Token" data-testid="token-denom"
                                onChange={(e) => onChange({denom: e.target.value})}
                            >
                                {!token && <option value="">Choose a token</option>}
                                {choices.map((t) => <option key={t.denom} value={t.denom}>{name(t)}</option>)}
                            </NativeSelect.Field>
                            <NativeSelect.Indicator />
                        </NativeSelect.Root>
                    </Field.Root>
                )}
                {token && <Body key={token.denom} {...props} fields={formFields(id, fields, ctx)} onChange={(set) => onChange({...fields, ...set})} token={token} ticker={adminTokenTicker(token, ctx)} />}
                {error && <chakra.p m="0" fontSize="13px" fontWeight="500" color="hg.danger.text" role="alert" data-testid="action-error">{error}</chakra.p>}
            </Flex>
        );
    };
    return TokenForm;
};

const Amount = ({fields, onChange, ctx, token, ticker}: TokenFormProps) => (adminTokenDecimals(token, ctx) === null
    ? <chakra.p m="0" fontSize="13px" color="hg.text.secondary" data-testid="token-decimals-unknown">{unknownDecimalsText(ticker)}</chakra.p>
    : <UnitField name="How many?" value={fields.amount ?? ''} unit={ticker} placeholder="0" testId="token-amount" onChange={(amount) => onChange({amount})} />
);

const MintBody = (props: TokenFormProps) => {
    const supply = supplyPreview('mint', props.fields, props.ctx);
    return (
        <>
            <Amount {...props} />
            <Box>
                <Row name="Goes to" value="The DAO's treasury" />
                {supply && <Row name="Supply" value={supply} testId="token-supply" />}
            </Box>
        </>
    );
};

const BurnBody = (props: TokenFormProps) => {
    const {fields, ctx, token, ticker} = props;
    const supply = supplyPreview('burn', fields, ctx);
    const held = heldOf(token.denom, ctx);
    const decimals = adminTokenDecimals(token, ctx);
    // an earlier action of the list mints it: that is counted, what the list spends is not (the error under the form is)
    const minted = ctx.minted?.some((c) => c.denom === token.denom);
    return (
        <>
            <Flex direction="column" gap="6px">
                <Amount {...props} />
                {decimals !== null && (
                    <chakra.span fontSize="13px" color="hg.text.secondary" data-testid="token-held">
                        {held === null
                            ? 'The treasury could not be read right now.'
                            : minted
                                ? `The treasury holds ${tokenAmountText(held, decimals)} ${ticker}, counting what this list mints before it`
                                : `The treasury holds ${tokenAmountText(held, decimals)} ${ticker}`}
                    </chakra.span>
                )}
            </Flex>
            <Box>
                <Row name="Taken from" value="The DAO's treasury" />
                {supply && <Row name="Supply" value={supply} testId="token-supply" />}
            </Box>
        </>
    );
};

const StopMintingBody = ({ctx, token, ticker}: TokenFormProps) => {
    const {ends, stays} = stopMintingText(ticker);
    const decimals = adminTokenDecimals(token, ctx);
    return (
        <Box>
            <Effects title="Ends for good" lines={ends} ends testId="token-ends" />
            <Rule />
            <Effects title="Stays the same" lines={stays} testId="token-stays" />
            {token.supply !== null && decimals !== null && (
                <>
                    <Rule />
                    <Row name="Supply, fixed" value={`${tokenAmountText(token.supply, decimals)} ${ticker}`} testId="token-supply" />
                </>
            )}
        </Box>
    );
};

const Count = ({used, max, testId}: {used: number; max: number; testId: string}) => (
    <Field.HelperText {...helper} color={used > max ? 'hg.danger.text' : helper.color} data-testid={testId}>{`${used} / ${max} characters`}</Field.HelperText>
);

const TokenMetadataBody = ({fields, onChange, ticker}: TokenFormProps) => (
    <>
        <Field.Root>
            <Field.Label {...label}>Name</Field.Label>
            <Input {...inputProps} value={fields.name ?? ''} onChange={(e) => onChange({name: e.target.value})} data-testid="token-name" />
            <Count used={(fields.name ?? '').trim().length} max={MAX_TOKEN_NAME_LENGTH} testId="token-name-count" />
        </Field.Root>
        <Field.Root>
            <Field.Label {...label}>Description</Field.Label>
            <Textarea {...textareaProps} rows={4} value={fields.description ?? ''} onChange={(e) => onChange({description: e.target.value})} data-testid="token-description" />
            <Count used={(fields.description ?? '').length} max={MAX_TOKEN_DESCRIPTION_LENGTH} testId="token-description-count" />
        </Field.Root>
        <Box>
            <Row name="Ticker" value={ticker} />
            <chakra.span fontSize="13px" color="hg.text.secondary">The ticker can&apos;t change.</chakra.span>
        </Box>
    </>
);

const FeesBody = ({fields, onChange, ctx, token, ticker}: TokenFormProps) => {
    if (!adminTokenFees(token)) {
        return <chakra.p m="0" fontSize="13px" color="hg.text.secondary" data-testid="token-fees-unread">{`The fees of ${ticker} could not be read. Try again in a moment.`}</chakra.p>;
    }
    const tips = tokenFeeTips(ticker);
    const changes = tokenFeeChanges(fields, ctx);
    return (
        <>
            <UnitField
                name="Transfer fee" tip={tips.transferFeePct} value={fields.transferFeePct ?? ''} unit={`% · 0 to ${MAX_TRANSFER_FEE_PCT}`} testId="token-transfer-fee"
                onChange={(transferFeePct) => onChange({transferFeePct})}
            />
            <UnitField
                name="Gas surcharge" tip={tips.gasSurchargePct} value={fields.gasSurchargePct ?? ''} unit={`% · 0 to ${MAX_GAS_SURCHARGE_PCT}`} testId="token-gas-surcharge"
                onChange={(gasSurchargePct) => onChange({gasSurchargePct})}
            />
            <Flex direction="column" gap="6px">
                <Flex align="center" gap="2px" minH="24px">
                    <chakra.span {...label}>Community pool (optional)</chakra.span>
                    <InfoTip label="About the community pool" align="start" testId="token-community-pool-tip">{tips.communityPool}</InfoTip>
                </Flex>
                <Input
                    {...inputProps} {...monoProps} placeholder="bze1…" aria-label="Community pool (optional)" value={fields.communityPool ?? ''}
                    onChange={(e) => onChange({communityPool: e.target.value})} data-testid="token-community-pool"
                />
            </Flex>
            <Button type="button" variant="plain" size="sm" alignSelf="flex-start" px="0" color="hg.link" onClick={() => onChange({...DEFAULT_FEE_SETTINGS})} data-testid="token-fees-reset">
                Reset to defaults
            </Button>
            {changes.length > 0 && (
                <Box testId="token-fee-changes">
                    <chakra.span color="hg.text.secondary">Changes</chakra.span>
                    {changes.map((c) => <chakra.strong key={c.key} overflowWrap="anywhere">{`${c.label} ${feeValueText(c.key, c.from)} → ${feeValueText(c.key, c.to)}`}</chakra.strong>)}
                </Box>
            )}
        </>
    );
};

const TransferBody = ({fields, onChange, ctx, ticker}: TokenFormProps) => (
    <>
        <Field.Root>
            <Field.Label {...label}>New admin</Field.Label>
            <NomineeField
                value={fields.newAdmin ?? ''} onChange={(newAdmin) => onChange({newAdmin})} inputStyle={inputProps} testId="token-new-admin"
                noLookup={[ctx.dao.address]} daoLine={null}
            />
            <Field.HelperText {...helper}>A wallet or another DAO</Field.HelperText>
        </Field.Root>
        <Box><Row name="Admin now" value={ctx.dao.name} testId="token-admin-now" /></Box>
        <chakra.p m="0" fontSize="14px" lineHeight="1.55" color="hg.text.secondary" data-testid="token-transfer-note">{transferTokenText(ticker)}</chakra.p>
    </>
);

const RenounceBody = ({token, ticker}: TokenFormProps) => {
    const {ends, stays} = renounceTokenText(ticker, token.mintable);
    return (
        <Box>
            <Effects title="Ends" lines={ends} ends testId="token-ends" />
            <Rule />
            <Effects title="Stays the same" lines={stays} testId="token-stays" />
        </Box>
    );
};

/** The forms of the token actions, by `ActionEntry.id`. */
export const TOKEN_FORMS = {
    [TOKEN_MINT_ID]: tokenForm(TOKEN_MINT_ID, MintBody),
    [TOKEN_BURN_ID]: tokenForm(TOKEN_BURN_ID, BurnBody),
    [TOKEN_STOP_MINTING_ID]: tokenForm(TOKEN_STOP_MINTING_ID, StopMintingBody),
    [TOKEN_METADATA_ID]: tokenForm(TOKEN_METADATA_ID, TokenMetadataBody),
    [TOKEN_BRAND_KIT_ID]: tokenForm(TOKEN_BRAND_KIT_ID, BrandKitBody),
    [TOKEN_FEES_ID]: tokenForm(TOKEN_FEES_ID, FeesBody),
    [TOKEN_TRANSFER_ID]: tokenForm(TOKEN_TRANSFER_ID, TransferBody),
    [TOKEN_RENOUNCE_ID]: tokenForm(TOKEN_RENOUNCE_ID, RenounceBody),
};
