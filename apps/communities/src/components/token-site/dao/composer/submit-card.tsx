'use client';

import React from "react";
import {chakra, Flex} from "@chakra-ui/react";
import {
    builtMsgs, type Dao, type DaoCoin, LEDGER_NOTE, membersCount, type ProposalComposer, type ProposerStatus, treasuryUse,
} from "@bze/bze-ui-kit";

import {TsButton, TsLink, TsNotice} from "../../kit";
import {DaoCard, type DaoRow, DaoRows, Muted, TextButton} from "../bits";
import {Panel, TxLink} from "../proposal/tx-panel";

interface SubmitCardProps {
    denom: string;
    dao: Pick<Dao, "name" | "type" | "members">;
    composer: ProposalComposer;
    wallet: string | undefined;
    onConnect: () => void;
    formatCoin: (coin: DaoCoin) => string;
    /** What the DAO's voters stake, when known; `href` when the token's own site is where to stake it. */
    stake: { ticker: string; href?: string } | null;
    /** The DAO's Proposals tab. */
    proposalsHref: string;
}

const Said = ({title, tone, children}: { title: string; tone?: "warning" | "danger"; children: React.ReactNode }) => (
    <TsNotice tone={tone}>
        <Flex direction="column" gap="4px">
            <chakra.strong>{title}</chakra.strong>
            {children}
        </Flex>
    </TsNotice>
);

/** Why this wallet can't propose; null when it can, or when that is only known on submit. */
function gateOf(status: ProposerStatus | null, {dao, composer: {slots}, stake}: SubmitCardProps): React.ReactNode {
    if (status?.kind === "blocked") {
        return status.cause === "full"
            ? <Said title={slots ? `${slots.open} of ${slots.max} proposals are open` : "Too many proposals are open"}><span>Wait for one to be settled.</span></Said>
            : <Said title="Nobody votes here yet"><span>{`${dao.name} can't take proposals until it has voters.`}</span></Said>;
    }
    if (status?.kind !== "not-a-voter") return null;
    if (status.cause === "not-member") {
        return <Said title="Only members can propose"><span>{`${dao.name} has ${membersCount(dao.members.length)}. This wallet is not one of them.`}</span></Said>;
    }
    return (
        <Said title="Only stakers can propose">
            <span>{stake ? `Stake ${stake.ticker} first.` : "Stake first."}</span>
            {stake?.href && <TsLink href={stake.href} fontWeight={600}>{`Stake ${stake.ticker}`}</TsLink>}
        </Said>
    );
}

/** Where the last attempt stands, while it is not a proposal yet. */
function Attempt({denom, composer: {state, checkLanding, allowResubmit}, proposalsHref}: SubmitCardProps) {
    switch (state.phase) {
        case "idle":
            return null;
        case "working":
            return (
                <Panel title="Confirm in your wallet" testId="submit-working">
                    <span>Nothing happens until you approve there.</span>
                    <Muted>Waiting for the wallet…</Muted>
                </Panel>
            );
        case "failed":
            return (
                <Panel tone="danger" title={state.hash ? "The chain refused it" : "Not sent"} testId="submit-failed">
                    <span>{state.message}</span>
                    <TxLink denom={denom} hash={state.hash}/>
                </Panel>
            );
        case "unconfirmed":
            return (
                <Panel tone="warning" title="Taking longer than usual" testId="submit-unconfirmed">
                    <span>{state.message}</span>
                    <span>{"The proposal may still be created, so don't send it again yet."}</span>
                    {state.note && <span>{state.note}</span>}
                    <TxLink denom={denom} hash={state.hash ?? undefined}/>
                    {state.hash && <TextButton onClick={() => void checkLanding()}>Check again</TextButton>}
                    <TsLink href={proposalsHref} fontSize="13px">{"See the DAO's proposals"}</TsLink>
                    <TextButton textAlign="left" onClick={allowResubmit}>I checked: it did not land, let me submit again</TextButton>
                </Panel>
            );
        case "done":
            return (
                <Panel title={state.proposalId ? `Proposal #${state.proposalId} was created` : "The proposal was created"} testId="submit-done">
                    {state.proposalId ? <span>Opening it…</span> : <TsLink href={proposalsHref}>{"See the DAO's proposals"}</TsLink>}
                </Panel>
            );
    }
}

/** The number of an amount whose token is named right after it. */
const withoutTicker = (amount: string): string => amount.split(" ")[0];

/** What the actions take from the treasury above what it holds, a line per token; said while the rest is still being filled in. */
function shortfalls({check}: ProposalComposer, formatCoin: SubmitCardProps["formatCoin"]): string[] {
    const treasury = check?.ctx.treasury;
    if (!check || !treasury) return [];
    return treasuryUse(builtMsgs(check.composition.actions), check.ctx).flatMap(({denom, paid, minted, covered, needed}) => {
        const held = treasury.find((coin) => coin.denom === denom)?.amount ?? "0";
        const short = BigInt(needed) - BigInt(held);
        if (short <= BigInt(0)) return [];
        const coin = (amount: string) => formatCoin({denom, amount});
        // a mint that comes after the spending covers none of it
        let mint = "";
        if (BigInt(covered) > BigInt(0)) {
            mint = covered === minted ? `, plus ${withoutTicker(coin(minted))} minted here` : `; ${coin(covered)} of the mint helps cover it`;
        }
        return [`Spends ${coin(paid)}. The treasury holds ${coin(held)}${mint}. Short by ${coin(short.toString())}.`];
    });
}

/** What the proposal costs, whether this wallet can send it, and the button that does. */
export function SubmitCard(props: SubmitCardProps) {
    const {composer, wallet, onConnect, formatCoin} = props;
    const {check, status, cost, costRows, slots, state, send} = composer;
    const gate = wallet ? gateOf(status, props) : null;
    const held = cost.requirements.filter(({balance}) => balance !== null);
    const short = cost.requirements.filter((item) => item.short && item.balance !== null);
    const treasuryShort = shortfalls(composer, formatCoin);
    const busy = state.phase !== "idle" && state.phase !== "failed";

    const rows: DaoRow[] = [
        ...costRows.map(({label, value, detail}) => ({id: label.toLowerCase(), label, value, sub: detail})),
        ...(wallet && held.length > 0
            ? [{id: "held", label: "You hold", value: held.map(({denom, balance}) => <chakra.span key={denom} display="block">{formatCoin({denom, amount: balance ?? "0"})}</chakra.span>)}]
            : []),
        ...(slots ? [{id: "slots", label: "Open proposals", value: `${slots.open} of ${slots.max}`}] : []),
    ];

    return (
        <DaoCard title="Before you submit" featured>
            <DaoRows rows={rows}/>
            {gate}
            {wallet && short.length > 0 && (
                <Said tone="danger" title="Not enough for the deposit">
                    {short.map(({denom, balance, needed}) => (
                        <span key={denom}>{`You hold ${withoutTicker(formatCoin({denom, amount: balance ?? "0"}))} of ${formatCoin({denom, amount: needed})}.`}</span>
                    ))}
                </Said>
            )}
            {treasuryShort.length > 0 && <Said tone="warning" title="The treasury may be short">{treasuryShort.map((text) => <span key={text}>{text}</span>)}</Said>}
            {!wallet && (
                <>
                    <Muted>Connect your wallet to submit this proposal.</Muted>
                    <TsButton minH="48px" onClick={onConnect}>Connect wallet</TsButton>
                </>
            )}
            {wallet && !gate && (
                <>
                    <TsButton minH="48px" disabled={!check?.ready || cost.short || busy} onClick={send}>Submit proposal</TsButton>
                    {!busy && check && !check.ready && check.problem && <Muted data-testid="submit-problem">{check.problem}</Muted>}
                    <Muted fontSize="12px">{LEDGER_NOTE}</Muted>
                </>
            )}
            <Attempt {...props}/>
        </DaoCard>
    );
}
