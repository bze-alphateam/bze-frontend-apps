'use client';

import React from "react";
import {Box, chakra, type HTMLChakraProps} from "@chakra-ui/react";
import {LuCheck, LuMinus, LuX} from "react-icons/lu";
import {
    type AsyncValue, type DaoVoteOption, LEDGER_NOTE, type MyVote, noWeightView, optionLabel, type ProposalModel, sourceLabel, VOTE_CHOICES, type VoteChoice,
} from "@bze/bze-ui-kit";

import {lateStakeText} from "@/lib/token-site/dao-proposal";

import {Shimmer} from "../../activity/parts";
import {TsButton, TsInset, TsLinkButton, ts} from "../../kit";
import {DaoCard, DaoPill, DaoRows, Muted, type PillTone} from "../bits";
import type {ProposalActions, WeightFormat} from "./types";
import {voteTone} from "./votes-card";

const ICONS: Record<VoteChoice, React.ComponentType<{ size?: number }>> = {YES: LuCheck, NO: LuX, ABSTAIN: LuMinus};

/** "Your vote counts for 2,500 ALPHA". */
export const WeightLine = ({weight}: { weight: string }) => (
    <TsInset data-testid="vote-weight" px="14px" py="12px" fontSize="14px">Your vote counts for <strong>{weight}</strong></TsInset>
);

const Line = (props: HTMLChakraProps<"p">) => <chakra.p m="0" fontSize="14px" color={ts.muted} overflowWrap="anywhere" {...props}/>;

interface YourVoteCardProps {
    actions: ProposalActions;
    model: ProposalModel;
    /** The wallet's ballot and what its vote would count for. */
    mine: AsyncValue<MyVote>;
    weights: WeightFormat;
    onConnect: () => void;
    /** Where to stake what the DAO's voters stake, when that is this site's token. */
    stake: { ticker: string; href: string } | undefined;
}

/** What the connected wallet can do on the proposal, or did. Nothing once voting is over for someone without a wallet. */
export function YourVoteCard({actions, model, mine, weights, onConnect, stake}: YourVoteCardProps) {
    const {view: {vote, voteAndSettle, cancel}, wallet, gas, blocked, flow} = actions;
    const ballot = mine.data?.ballot ?? null;
    const late = mine.data?.notCounted ?? [];

    const card = (pill: { text: string; tone?: PillTone } | null, children: React.ReactNode, featured = false) => (
        <DaoCard title="Your vote" data-testid="your-vote" featured={featured} aside={pill && <DaoPill tone={pill.tone}>{pill.text}</DaoPill>}>
            {children}
        </DaoCard>
    );
    const loading = () => card(null, <Shimmer h="48px" borderRadius="12px"/>);
    const votedPill = (option: DaoVoteOption) => ({text: `Voted ${optionLabel(option).toLowerCase()}`, tone: voteTone(option)});

    const lateLines = late.map((stakeOf) => <Muted key={stakeOf.source} data-testid="not-counted">{lateStakeText(weights.full(stakeOf.amount))}</Muted>);
    const cancelLink = cancel && (
        <chakra.button
            type="button"
            data-testid="cancel-button"
            disabled={!cancel.enabled || flow.locked}
            onClick={() => actions.open({kind: "cancel"})}
            alignSelf="flex-start"
            minH="44px"
            p="0"
            border="0"
            bg="transparent"
            font="inherit"
            fontSize="14px"
            fontWeight={600}
            color="hg.danger.text"
            cursor="pointer"
            _hover={{opacity: 0.85}}
            _disabled={{opacity: 0.5, cursor: "not-allowed"}}
        >
            Cancel this proposal
        </chakra.button>
    );
    const blockedLine = blocked && <Muted data-testid="actions-blocked">{blocked}</Muted>;
    const ledger = <Muted>{LEDGER_NOTE}</Muted>;
    const ballotRows = ballot && (
        <DaoRows rows={[
            {id: "weight", label: "Weight", value: weights.full(ballot.weight)},
            // One source is the whole weight.
            ...(ballot.shares.length > 1 ? ballot.shares.map((share) => ({id: `share-${share.source}`, label: sourceLabel(share.source), value: weights.full(share.amount)})) : []),
        ]}/>
    );

    // Voting is over: only what the wallet did.
    if (!vote) {
        if (!wallet || model.archived) return null;
        if (mine.loading) return loading();
        if (ballot) return card(votedPill(ballot.option), ballotRows);
        return card({text: mine.error ? "Not read" : "No vote"}, <Line>{mine.error ? "Your vote could not be read from the chain right now." : "This wallet has no vote on this proposal."}</Line>);
    }
    if (!wallet) return card({text: "Not connected"}, <TsButton onClick={onConnect}>Connect to vote</TsButton>);
    if (mine.loading) return loading();

    if (vote.current) {
        return card(votedPill(vote.current), (
            <>
                {ballotRows}
                {lateLines}
                <TsButton variant="ghost" disabled={!vote.enabled || flow.locked} onClick={() => actions.open({kind: "vote", option: null})} data-testid="change-vote">Change vote</TsButton>
                {blockedLine}
                {cancelLink}
                {ledger}
            </>
        ));
    }

    if (mine.error || !mine.data || vote.weight === null) {
        return card({text: "Not read"}, (
            <>
                <Line data-testid="vote-disabled-reason">{vote.reason || "Your voting power could not be read from the chain. Reload to try again."}</Line>
                {cancelLink}
            </>
        ));
    }

    if (/^0+$/.test(vote.weight)) {
        const none = noWeightView(model.daoType, model.daoName, mine.data.currentWeight);
        return card({text: none.pill}, (
            <>
                <Line data-testid="vote-disabled-reason">{stake ? `You had no ${stake.ticker} staked when it started.` : none.text}</Line>
                {lateLines}
                {stake && <TsLinkButton variant="ghost" href={stake.href}>{`Stake ${stake.ticker}`}</TsLinkButton>}
                {cancelLink}
            </>
        ));
    }

    const weight = weights.full(vote.weight);
    if (gas.state === "none") {
        return card({text: "No BZE for fees"}, (
            <>
                <WeightLine weight={weight}/>
                <Line data-testid="actions-blocked">{gas.reason}</Line>
                {lateLines}
                {cancelLink}
            </>
        ));
    }

    const off = !vote.enabled || flow.locked;
    const options = (
        <Box display="grid" gridTemplateColumns="repeat(3, minmax(0, 1fr))" gap="8px">
            {VOTE_CHOICES.map((option) => {
                const Icon = ICONS[option];
                return (
                    <TsButton key={option} variant="ghost" px="8px" disabled={off} onClick={() => actions.open({kind: "vote", option})} data-testid={`vote-option-${option.toLowerCase()}`}>
                        <Icon size={14} aria-hidden="true"/>
                        {optionLabel(option)}
                    </TsButton>
                );
            })}
        </Box>
    );

    if (voteAndSettle) {
        return card({text: model.daoType === "DAO_TYPE_STATIC_LIST" ? "Member" : "Staker"}, (
            <>
                <strong data-testid="vote-and-settle">Your yes makes it pass now.</strong>
                <TsButton minH="48px" disabled={!voteAndSettle.enabled || flow.locked} onClick={() => actions.open({kind: "vote-settle"})} data-testid="vote-and-settle-button">
                    <LuCheck size={16} aria-hidden="true"/>
                    Vote yes and settle now
                </TsButton>
                {options}
                {lateLines}
                {blockedLine}
                {cancelLink}
                {ledger}
            </>
        ), true);
    }

    return card({text: "Not voted"}, (
        <>
            <WeightLine weight={weight}/>
            {/* A phone has one button; the options are in its dialog. */}
            <Box display={{base: "flex", md: "none"}} flexDirection="column">
                <TsButton minH="48px" disabled={off} onClick={() => actions.open({kind: "vote", option: null})} data-testid="vote-open">Vote</TsButton>
            </Box>
            <Box hideBelow="md">{options}</Box>
            {lateLines}
            {blockedLine || <Muted>You can change it until voting ends.</Muted>}
            {cancelLink}
            {ledger}
        </>
    ), true);
}
