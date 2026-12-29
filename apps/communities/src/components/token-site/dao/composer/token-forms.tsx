'use client';

import React from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuCheck, LuX} from "react-icons/lu";
import {
    type ActionFields, type AdminToken, adminTokenDecimals, adminTokenFees, adminTokenTicker, DEFAULT_FEE_SETTINGS, type EndsAndStays, feeValueText, formFields, heldOf,
    MAX_GAS_SURCHARGE_PCT, MAX_TOKEN_DESCRIPTION_LENGTH, MAX_TOKEN_NAME_LENGTH, MAX_TRANSFER_FEE_PCT, renounceTokenText, stopMintingText, supplyPreview,
    TOKEN_BRAND_KIT_ID, TOKEN_BURN_ID, TOKEN_FEES_ID, TOKEN_METADATA_ID, TOKEN_MINT_ID, TOKEN_RENOUNCE_ID, TOKEN_STOP_MINTING_ID, TOKEN_TRANSFER_ID, tokenAmountText, tokenChoices,
    tokenFeeChanges, tokenFeeTips, tokenOfFields, transferTokenText, unknownDecimalsText,
} from "@bze/bze-ui-kit";

import {TsNotice, ts} from "../../kit";
import {Muted, TextButton} from "../bits";
import {BrandKitBody} from "./brand-kit-form";
import type {FormProps} from "./dao-forms";
import {AddressField, AreaField, Fact, Facts, SelectField, TextField} from "./fields";
import {NomineeField} from "./nominee-field";

/** `fields` are every value the form shows; `onChange` takes the ones the user set. */
export interface TokenBodyProps extends FormProps {
    token: AdminToken;
    ticker: string;
}

function Amount({fields, onChange, ctx, token, ticker, hint}: TokenBodyProps & { hint?: string }) {
    if (adminTokenDecimals(token, ctx) === null) return <Muted>{unknownDecimalsText(ticker)}</Muted>;
    return <TextField label="How many?" inputMode="decimal" placeholder="0" suffix={ticker} hint={hint} value={fields.amount ?? ""} onChange={(event) => onChange({amount: event.target.value})}/>;
}

function Mint(props: TokenBodyProps) {
    const supply = supplyPreview("mint", props.fields, props.ctx);
    return (
        <>
            <Amount {...props}/>
            <Facts>
                <Fact label="Goes to">{"The DAO's treasury"}</Fact>
                {supply && <Fact label="Supply">{supply}</Fact>}
            </Facts>
        </>
    );
}

function Burn(props: TokenBodyProps) {
    const {fields, ctx, token, ticker} = props;
    const supply = supplyPreview("burn", fields, ctx);
    const held = heldOf(token.denom, ctx);
    const decimals = adminTokenDecimals(token, ctx);
    const minted = ctx.minted?.some((coin) => coin.denom === token.denom) ? ", counting what this list mints before it" : "";
    const hint = held === null ? "The treasury could not be read right now." : `The treasury holds ${tokenAmountText(held, decimals ?? 0)} ${ticker}${minted}`;
    return (
        <>
            <Amount {...props} hint={hint}/>
            <Facts>
                <Fact label="Taken from">{"The DAO's treasury"}</Fact>
                {supply && <Fact label="Supply">{supply}</Fact>}
            </Facts>
        </>
    );
}

const Effects = ({title, lines, ends}: { title: string; lines: string[]; ends?: boolean }) => (
    <Box role="group" aria-label={title}>
        <chakra.strong display="block" mb="8px">{title}</chakra.strong>
        <chakra.ul m="0" p="0" listStyleType="none" display="flex" flexDirection="column" gap="6px">
            {lines.map((line) => (
                <chakra.li key={line} display="flex" gap="8px">
                    <Box as="span" aria-hidden="true" pt="3px" flex="none" color={ends ? ts.danger : "var(--chakra-colors-hg-success)"}>{ends ? <LuX size={14}/> : <LuCheck size={14}/>}</Box>
                    <span>{line}</span>
                </chakra.li>
            ))}
        </chakra.ul>
    </Box>
);

const Hairline = () => <Box h="1px" bg={ts.border} my="6px" aria-hidden="true"/>;

const EndsStays = ({title, text: {ends, stays}}: { title: string; text: EndsAndStays }) => (
    <Facts>
        <Effects title={title} lines={ends} ends/>
        <Hairline/>
        <Effects title="Stays the same" lines={stays}/>
    </Facts>
);

function StopMinting({ctx, token, ticker}: TokenBodyProps) {
    const decimals = adminTokenDecimals(token, ctx);
    return (
        <>
            <EndsStays title="Ends for good" text={stopMintingText(ticker)}/>
            {token.supply !== null && decimals !== null && (
                <Facts><Fact label="Supply, fixed">{`${tokenAmountText(token.supply, decimals)} ${ticker}`}</Fact></Facts>
            )}
        </>
    );
}

const Renounce = ({token, ticker}: TokenBodyProps) => <EndsStays title="Ends" text={renounceTokenText(ticker, token.mintable)}/>;

const countText = (used: number, max: number): string => `${used} / ${max} characters`;

function Metadata({fields: {name = "", description = ""}, onChange, ticker}: TokenBodyProps) {
    const nameLength = name.trim().length;
    return (
        <>
            <TextField label="Name" value={name} onChange={(event) => onChange({name: event.target.value})} hint={countText(nameLength, MAX_TOKEN_NAME_LENGTH)} over={nameLength > MAX_TOKEN_NAME_LENGTH}/>
            <AreaField
                label="Description"
                rows={4}
                value={description}
                onChange={(event) => onChange({description: event.target.value})}
                hint={countText(description.length, MAX_TOKEN_DESCRIPTION_LENGTH)}
                over={description.length > MAX_TOKEN_DESCRIPTION_LENGTH}
            />
            <Facts>
                <Fact label="Ticker">{ticker}</Fact>
                <Muted>{"The ticker can't change."}</Muted>
            </Facts>
        </>
    );
}

function Fees({fields, onChange, ctx, token, ticker}: TokenBodyProps) {
    if (!adminTokenFees(token)) return <Muted>{`The fees of ${ticker} could not be read. Try again in a moment.`}</Muted>;
    const tips = tokenFeeTips(ticker);
    const changes = tokenFeeChanges(fields, ctx);
    return (
        <>
            <TextField label="Transfer fee" tip={tips.transferFeePct} inputMode="decimal" suffix={`% · 0 to ${MAX_TRANSFER_FEE_PCT}`} value={fields.transferFeePct ?? ""} onChange={(event) => onChange({transferFeePct: event.target.value})}/>
            <TextField label="Gas surcharge" tip={tips.gasSurchargePct} inputMode="decimal" suffix={`% · 0 to ${MAX_GAS_SURCHARGE_PCT}`} value={fields.gasSurchargePct ?? ""} onChange={(event) => onChange({gasSurchargePct: event.target.value})}/>
            <AddressField label="Community pool (optional)" tip={tips.communityPool} value={fields.communityPool ?? ""} onChange={(event) => onChange({communityPool: event.target.value})}/>
            <TextButton alignSelf="flex-start" onClick={() => onChange({...DEFAULT_FEE_SETTINGS})}>Reset to defaults</TextButton>
            {changes.length > 0 && (
                <Facts role="group" aria-label="Changes">
                    <chakra.span color={ts.muted}>Changes</chakra.span>
                    {changes.map(({key, label, from, to}) => <chakra.strong key={key} overflowWrap="anywhere">{`${label} ${feeValueText(key, from)} → ${feeValueText(key, to)}`}</chakra.strong>)}
                </Facts>
            )}
        </>
    );
}

const Transfer = ({fields, onChange, ctx, ticker}: TokenBodyProps) => (
    <>
        <NomineeField label="New admin" hint="A wallet or another DAO" value={fields.newAdmin ?? ""} onChange={(newAdmin) => onChange({newAdmin})} noLookup={[ctx.dao.address]}/>
        <Facts><Fact label="Admin now">{ctx.dao.name}</Fact></Facts>
        <TsNotice tone="warning">{transferTokenText(ticker)}</TsNotice>
    </>
);

const BODIES: Record<string, (props: TokenBodyProps) => React.ReactNode> = {
    [TOKEN_MINT_ID]: Mint,
    [TOKEN_BURN_ID]: Burn,
    [TOKEN_STOP_MINTING_ID]: StopMinting,
    [TOKEN_METADATA_ID]: Metadata,
    [TOKEN_BRAND_KIT_ID]: BrandKitBody,
    [TOKEN_FEES_ID]: Fees,
    [TOKEN_TRANSFER_ID]: Transfer,
    [TOKEN_RENOUNCE_ID]: Renounce,
};

/** The form of a token action: which token (only when the DAO has a choice), then what the action needs. */
export function TokenForm({id, fields, onChange, ctx}: FormProps & { id: string }) {
    const token = tokenOfFields(fields, ctx);
    const choices = tokenChoices(id, ctx);
    const Body = BODIES[id];
    return (
        <>
            {(choices.length > 1 || (!token && choices.length > 0)) && (
                <SelectField
                    label="Token"
                    value={token?.denom ?? ""}
                    options={[...(token ? [] : [{value: "", label: "Choose a token"}]), ...choices.map(({denom, label}) => ({value: denom, label}))]}
                    // Another token starts its own form.
                    onChange={(denom) => onChange({denom})}
                />
            )}
            {token && (
                <Flex key={token.denom} direction="column" gap="16px" minW="0">
                    <Body
                        fields={formFields(id, fields, ctx)}
                        onChange={(set: ActionFields) => onChange({...fields, ...set})}
                        ctx={ctx}
                        token={token}
                        ticker={adminTokenTicker(token, ctx)}
                    />
                </Flex>
            )}
        </>
    );
}
