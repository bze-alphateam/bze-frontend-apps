'use client';

import React, {useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuCheck, LuRotateCw} from "react-icons/lu";
import {
    type AsyncValue, barLabel, cancelNotice, type DaoCoin, describeExecutionError, formatDay, membersCount, type MyVote, optionLabel, type ProposalModel,
    tallyView, tallyWithYes, type TreasuryWarnings, VOTE_CHOICES, type VoteChoice,
} from "@bze/bze-ui-kit";

import {oneDecimal} from "@/lib/token-site/dao";
import {
    actionsCount, cancelText, DIALOG_TITLES, type Effect, needText, type NextStep, plainText, resultText, voteButton, voteEffect,
} from "@/lib/token-site/dao-proposal";

import {TsButton, TsDialog, TsInset, TsNotice, ts, tsMix} from "../../kit";
import {DaoPill, DaoRows, Muted} from "../bits";
import {TxPanel} from "./tx-panel";
import type {ProposalActions, WeightFormat} from "./types";
import {WeightLine} from "./your-vote";

interface FormProps {
    actions: ProposalActions;
    model: ProposalModel;
    weights: WeightFormat;
}

/** Pick an option and send it; the one voted before can't be sent again. */
function VoteForm({actions, model, weights, initial}: FormProps & { initial: VoteChoice | null }) {
    const vote = actions.view.vote;
    const [choice, setChoice] = useState<VoteChoice | null>(initial ?? vote?.options.find(({option, disabled}) => !disabled && option !== vote.current)?.option ?? null);
    if (!vote) return <Muted>Voting is over.</Muted>;

    return (
        <>
            {vote.weight && <WeightLine weight={weights.full(vote.weight)}/>}
            <Flex role="radiogroup" aria-label="Your vote" direction="column" gap="8px">
                {VOTE_CHOICES.map((option) => {
                    const checked = choice === option;
                    const state = vote.options.find((item) => item.option === option);
                    return (
                        <chakra.label
                            key={option}
                            title={state?.reason || undefined}
                            display="flex"
                            alignItems="flex-start"
                            gap="12px"
                            px="16px"
                            py="14px"
                            borderRadius="12px"
                            borderWidth="1px"
                            borderStyle="solid"
                            borderColor={checked ? ts.pri : ts.borderStrong}
                            bg={checked ? tsMix(ts.pri, 8) : undefined}
                            opacity={state?.disabled ? 0.6 : 1}
                            cursor={state?.disabled ? "not-allowed" : "pointer"}
                        >
                            <chakra.input
                                type="radio"
                                name="dao-vote"
                                value={option}
                                checked={checked}
                                disabled={state?.disabled}
                                onChange={() => setChoice(option)}
                                data-testid={`dialog-option-${option.toLowerCase()}`}
                                m="3px 0 0"
                                w="16px"
                                h="16px"
                                flex="none"
                                css={{accentColor: ts.pri}}
                            />
                            <chakra.span flex="1" minW="0">
                                <strong>{optionLabel(option)}</strong>
                                {!vote.current && <Muted display="block">{voteEffect(option, model.msgs.length)}</Muted>}
                            </chakra.span>
                            {vote.current === option && <DaoPill>Current</DaoPill>}
                        </chakra.label>
                    );
                })}
            </Flex>
            <TsButton minH="48px" disabled={!choice || !vote.enabled} onClick={() => choice && actions.vote(choice)} data-testid="vote-confirm">
                {choice ? voteButton(choice, vote.current) : "Pick an option"}
            </TsButton>
            {vote.reason && <Muted data-testid="vote-disabled-reason">{vote.reason}</Muted>}
            {!vote.current && <Muted>You can change your vote until voting ends.</Muted>}
        </>
    );
}

const Short = ({text}: { text: string }) => (text ? <TsNotice tone="warning" data-testid="treasury-short">{text}</TsNotice> : null);

/** What signing it runs: who is paid, who joins and who leaves are always named. */
const EffectText = ({effect: {payment, items}}: { effect: Effect }) => (
    <Box fontSize="14px" overflowWrap="anywhere" data-testid="vote-and-settle-effect">
        {payment ? <>Pays <strong>{payment.amount}</strong>{` ${plainText(payment.to)} right away.`}</>
            : items.length === 0 ? "It has no actions to run."
                : (
                    <>
                        Runs right away:
                        <chakra.ul m="6px 0 0" pl="18px" listStyleType="disc">
                            {items.map((item, i) => <li key={i}>{plainText(item)}</li>)}
                        </chakra.ul>
                    </>
                )}
    </Box>
);

/** The yes that passes the proposal, and its settle, in one transaction. */
function VoteSettleForm({actions, model, weights, mine, effect, warnings}: FormProps & { mine: AsyncValue<MyVote>; effect: Effect; warnings: TreasuryWarnings }) {
    const both = actions.view.voteAndSettle;
    if (!both) return <Muted>{"Your yes doesn't pass it right away any more."}</Muted>;

    const memberList = model.daoType === "DAO_TYPE_STATIC_LIST";
    const after = tallyWithYes(model.tally, mine.data?.ballot ?? null, both.weight);
    const bars = tallyView(model.config, after, true)?.bars ?? [];
    const rows = (["expedite-yes", "expedite-quorum"] as const).flatMap((id) => bars.filter((bar) => bar.id === id));
    const said = after && (memberList ? `${after.yes} of ${membersCount(after.denominator)}` : `${weights.bare(after.yes)} of ${weights.full(after.denominator)}`);

    return (
        <>
            {after && rows.length > 0 && (
                <TsInset px="16px" py="14px" display="flex" flexDirection="column" gap="6px">
                    <strong>{`With your yes: ${said}`}</strong>
                    <DaoRows rows={rows.map((bar) => ({
                        id: bar.id,
                        label: barLabel(bar),
                        value: (
                            <Flex as="span" display="inline-flex" align="center" gap="6px">
                                {oneDecimal(bar.achieved)}
                                {bar.met && <Box as="span" role="img" aria-label="Met" display="flex" color="hg.success.text"><LuCheck size={14}/></Box>}
                            </Flex>
                        ),
                        sub: needText(bar, memberList, weights.full(after.denominator)),
                    }))}/>
                </TsInset>
            )}
            {model.msgs.length > 0 && <Short text={warnings.settle}/>}
            <EffectText effect={effect}/>
            <TsButton minH="48px" disabled={!both.enabled} onClick={actions.voteAndSettle} data-testid="vote-and-settle-confirm">
                <LuCheck size={16} aria-hidden="true"/>
                Vote yes and settle
            </TsButton>
            <TsButton variant="ghost" disabled={!actions.view.vote?.enabled} onClick={() => actions.vote("YES")} data-testid="vote-only-yes">Only vote yes</TsButton>
            {both.reason && <Muted>{both.reason}</Muted>}
        </>
    );
}

/** Settle, retry the actions or mark the proposal as expired: one message, told apart by where the proposal is. */
function SettleForm({actions, model, step, warnings}: Omit<FormProps, "weights"> & { step: NextStep | null; warnings: TreasuryWarnings }) {
    const settle = actions.view.settle;
    if (!settle) return <Muted>There is nothing to settle any more.</Muted>;

    const count = model.msgs.length;
    const reason = settle.reason && <Muted data-testid="settle-reason">{settle.reason}</Muted>;
    if (settle.kind === "retry") {
        const why = describeExecutionError(model.outcome?.executionError);
        const until = formatDay(model.retryDeadline);
        return (
            <>
                {why && <TsNotice tone="warning" data-testid="execution-error">Last time: <strong>{why.replace(/\.$/, "")}</strong>.</TsNotice>}
                <Short text={warnings.retry}/>
                {until && <Muted fontSize="14px">{`Open until ${until}.`}</Muted>}
                <TsButton minH="48px" disabled={!settle.enabled} onClick={actions.settle} data-testid="settle-confirm">
                    <LuRotateCw size={16} aria-hidden="true"/>
                    Retry now
                </TsButton>
                {reason}
            </>
        );
    }
    if (settle.kind === "expire") {
        return (
            <>
                <Muted fontSize="14px">The retry time is over. Nothing runs.</Muted>
                <TsButton variant="ghost" minH="48px" disabled={!settle.enabled} onClick={actions.settle} data-testid="settle-confirm">Mark expired</TsButton>
                {reason}
            </>
        );
    }

    const passes = settle.outcome === "pass";
    const result = settle.kind === "early" ? step?.text.replace(/\.$/, "") : resultText(model);
    const text = settle.outcome === null ? settle.note
        : `${!passes ? "Nothing runs." : count > 0 ? `Runs ${actionsCount(count)} now.` : "It has no actions to run."} Anyone can settle.`;
    return (
        <>
            {settle.outcome && (
                <TsNotice tone={passes ? "success" : "info"} data-testid="settle-outcome">
                    {passes ? <>It <strong>passes</strong></> : <>It is <strong>rejected</strong></>}
                    {result ? `: ${result}.` : "."}
                </TsNotice>
            )}
            {(passes || settle.kind === "early") && count > 0 && <Short text={warnings.settle}/>}
            <Muted fontSize="14px">{text}</Muted>
            <TsButton minH="48px" disabled={!settle.enabled} onClick={actions.settle} data-testid="settle-confirm">{passes && count > 0 ? "Settle and run" : "Settle"}</TsButton>
            {reason}
        </>
    );
}

function CancelForm({actions, model, formatCoin}: Omit<FormProps, "weights"> & { formatCoin: (coin: DaoCoin) => string }) {
    const cancel = actions.view.cancel;

    return (
        <>
            <TsNotice tone="warning" data-testid="cancel-notice">
                {cancelText(model, formatCoin) ?? cancelNotice(model.config, model.deposit, formatCoin)}
            </TsNotice>
            <Flex justify="flex-end" wrap="wrap" gap="10px">
                <TsButton variant="ghost" onClick={actions.close}>Keep it</TsButton>
                <TsButton variant="danger" disabled={!cancel?.enabled} onClick={actions.cancel} data-testid="cancel-confirm-button">Cancel proposal</TsButton>
            </Flex>
            {cancel?.reason && <Muted>{cancel.reason}</Muted>}
        </>
    );
}

const CleanupForm = ({actions}: Pick<FormProps, "actions">) => (
    <>
        <chakra.p m="0" fontSize="14px">Removes its votes and records from the chain. BZE Scan keeps the history.</chakra.p>
        <Muted>It can take a few transactions. Stop any time and continue later.</Muted>
        <TsButton variant="ghost" minH="48px" disabled={!actions.view.cleanup?.enabled} onClick={actions.cleanup} data-testid="cleanup-confirm">Clean up</TsButton>
    </>
);

interface ProposalDialogsProps extends FormProps {
    denom: string;
    mine: AsyncValue<MyVote>;
    step: NextStep | null;
    /** What passing it does right away (`effectOf`). */
    effect: Effect;
    warnings: TreasuryWarnings;
    formatCoin: (coin: DaoCoin) => string;
}

/** The proposal's one dialog. Once something is sent, where it stands takes the form's place. */
export function ProposalDialogs({denom, actions, model, weights, mine, step, effect, warnings, formatCoin}: ProposalDialogsProps) {
    const {dialog, head, stateAtOpen, flow} = actions;
    if (!dialog || !head) return null;

    const form = () => {
        if (flow.state !== stateAtOpen || flow.locked) return <TxPanel denom={denom} actions={actions} model={model}/>;
        switch (dialog.kind) {
            case "vote":
                return <VoteForm actions={actions} model={model} weights={weights} initial={dialog.option}/>;
            case "vote-settle":
                return <VoteSettleForm actions={actions} model={model} weights={weights} mine={mine} effect={effect} warnings={warnings}/>;
            case "settle":
                return <SettleForm actions={actions} model={model} step={step} warnings={warnings}/>;
            case "cancel":
                return <CancelForm actions={actions} model={model} formatCoin={formatCoin}/>;
            case "cleanup":
                return <CleanupForm actions={actions}/>;
        }
    };

    return (
        <TsDialog open sheet title={DIALOG_TITLES[head.purpose]} subtitle={`#${model.id} · ${model.title}`} onClose={actions.close}>
            <Flex direction="column" gap="14px" data-testid={`dialog-${dialog.kind}`}>{form()}</Flex>
        </TsDialog>
    );
}
