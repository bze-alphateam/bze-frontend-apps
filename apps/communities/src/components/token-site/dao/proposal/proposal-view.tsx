'use client';

import React, {useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuClock} from "react-icons/lu";
import {
    checkTreasury, daoFeeDestinationText, daoIdsOf, deadlineOf, describeMessages, findCreatedSubDaos, formatRelative, loadDaoRefs, loadMyVote, loadStaleAccepts,
    metadataDenomsOf, pagePill, proposalFingerprint, proposalSubDaos, type ProposalPageData, RETRY_OFF, retryUntil, settleKind,
    staleRetryText, stampOf, type TokenFacts, treasuryWarnings, useAssets, useAsync, useCloseTime, useNow, useProposalPage,
} from "@bze/bze-ui-kit";

import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";
import {useConnectedWallet} from "@/hooks/token-site/useConnectedWallet";
import {useDaoReads, useProgramPrizes, useReloadAfterProposalTx} from "@/hooks/token-site/useDaoReads";
import {useProposalActions} from "@/hooks/token-site/useProposalActions";
import {useReloadToken} from "@/hooks/token-site/useReloadToken";
import {tokenDaoPath, tokenSectionPath} from "@/lib/token-activity/routes";
import {type ActionContext, allActionWords, changesToken, effectOf, nextStep, programIdsOf, weightText} from "@/lib/token-site/dao-proposal";

import {InnerHero} from "../../activity/inner-site";
import {Shimmer} from "../../activity/parts";
import {TsNotice, ts} from "../../kit";
import {DaoCard, DaoPill, OwnWords, StatusPills, TextButton, Unread} from "../bits";
import type {DaoPageModel} from "../types";
import {ProposalDialogs} from "./dialogs";
import {NextStepCard} from "./next-step";
import {AccountLink} from "./parts";
import {TallyCard} from "./tally-card";
import {MoneyCard, TimelineCard} from "./timeline-money";
import type {WeightFormat} from "./types";
import {VotesCard} from "./votes-card";
import {type ActionOutcome, WhatItDoes} from "./what-it-does";
import {YourVoteCard} from "./your-vote";

const titleStyle = {
    m: "0", fontSize: {base: "28px", md: "36px"}, lineHeight: "1.1", fontWeight: 800, letterSpacing: "-0.02em", overflowWrap: "anywhere",
} as const;

const backTo = ({asset, view: {dao}, parent, left}: DaoPageModel) => left?.back ?? ({
    href: tokenDaoPath(asset.denom, {dao: parent && dao.id, tab: "proposals"}),
    label: `${dao.name} · proposals`,
});

/** A page without a proposal to show. */
const Message = ({model, title, children}: { model: DaoPageModel; title: string; children?: React.ReactNode }) => (
    <InnerHero back={backTo(model)} eyebrow="Proposal" titleId="proposal-title" title={<chakra.h1 id="proposal-title" {...titleStyle}>{title}</chakra.h1>}>
        {children}
    </InnerHero>
);

export const NotThisDaosProposal = ({model}: { model: DaoPageModel }) => (
    <Message model={model} title={`This is not a proposal of ${model.view.dao.name}`}/>
);

function ProposalHero({model, data, nowMs}: { model: DaoPageModel; data: ProposalPageData; nowMs: number }) {
    const proposal = data.model;
    const ends = proposal.status !== "VOTING" || !proposal.votingEnd ? undefined
        : proposal.votingEnded || Date.parse(proposal.votingEnd) <= nowMs ? `Ended ${stampOf(proposal.votingEnd, new Date(nowMs))}` : `Ends ${formatRelative(proposal.votingEnd, nowMs)}`;

    return (
        <InnerHero
            back={backTo(model)}
            eyebrow={(
                <Flex as="span" wrap="wrap" align="center" gap="8px 12px">
                    {`Proposal #${proposal.id}`}
                    {/* The pills keep their own case, not the eyebrow's. */}
                    <Flex as="span" wrap="wrap" gap="8px" textTransform="none" letterSpacing="normal">
                        <StatusPills status={pagePill(proposal)} expedited={proposal.expedited}/>
                        {proposal.archived && <DaoPill>Archived</DaoPill>}
                    </Flex>
                </Flex>
            )}
            titleId="proposal-title"
            title={<chakra.h1 id="proposal-title" {...titleStyle}>{proposal.title}</chakra.h1>}
            pt={{base: "16px", md: "32px"}}
            pb={{base: "20px", md: "28px"}}
        >
            <Flex wrap="wrap" align="center" gap="6px 16px" fontSize="14px" color={ts.muted} data-testid="proposal-meta">
                <span>by <AccountLink denom={model.asset.denom} address={proposal.proposer} name={data.scanDetail?.proposer_label?.name}/></span>
                {ends && (
                    <Flex as="span" align="center" gap="6px">
                        <LuClock size={14} aria-hidden="true"/>
                        {ends}
                    </Flex>
                )}
            </Flex>
        </InnerHero>
    );
}

/** A card's place in the single column of a phone; the desktop's two columns keep their own order. */
const Place = ({phone, children}: { phone: number; children: React.ReactNode }) => (
    <Box order={{base: phone, lg: 0}} minW="0" _empty={{display: "none"}}>{children}</Box>
);

interface ProposalContentProps {
    model: DaoPageModel;
    data: ProposalPageData;
    page: ReturnType<typeof useProposalPage>;
    onSend: () => void;
}

function ProposalContent({model, data, onSend, page: {reload, refresh, version, polls, peek}}: ProposalContentProps) {
    const {asset, view: {dao}} = model;
    const {model: proposal, weightDenom} = data;
    const {id, status, msgs} = proposal;
    const {proposals: deps} = useDaoReads();
    const nowMs = useNow();
    const coins = useCoinFormat();
    const {getAsset} = useAssets();
    const {wallet, connect} = useConnectedWallet();
    const reloadDaos = useReloadAfterProposalTx(asset.denom);
    const reloadToken = useReloadToken(asset.denom);
    // As of the last read after a transaction, not of a poll in between: the token is read again once its change ran.
    const [knownStatus, setKnownStatus] = useState(status);
    const closedAt = useCloseTime(deps.closeTimes, proposal);
    const params = data.params.ok ? data.params.value : null;

    // Read again after every transaction and, in the background, with every poll and when a vote dialog opens:
    // unstaking during the vote cuts a ballot.
    const [voteOpens, setVoteOpens] = useState(0);
    const mine = useAsync(wallet ? `${id}:${wallet}:${status}:${version}` : null, () => loadMyVote(deps, proposal, wallet!), polls + voteOpens);

    // ---- what the actions are ----
    const describe = {daoAddress: dao.address, before: proposal.config, formatCoin: coins.format, tickerOf: coins.ticker};
    const asSent = describeMessages(msgs, describe);
    // What a metadata message changes is told from what the token has now: once it ran, that is the message's own.
    const {tokenMetadata, nominations, treasury: readTreasury, subDaos: subDaoLookup} = deps;
    const metadataDenoms = status === "VOTING" || status === "EXECUTION_FAILED" ? metadataDenomsOf(asSent) : [];
    const metadata = useAsync(
        tokenMetadata && metadataDenoms.length > 0 ? `${id}:metadata:${metadataDenoms.join(",")}:${status}` : null,
        async () => new Map(await Promise.all(metadataDenoms.map(async (denom) => [denom, await tokenMetadata!(denom)] as const))),
    );
    const actions = metadata.data ? describeMessages(msgs, {...describe, metadataOf: (denom) => metadata.data?.get(denom)}) : asSent;

    // The DAOs the actions name by number.
    const otherIds = daoIdsOf(actions).filter((daoId) => daoId !== dao.id);
    const refs = useAsync(otherIds.length > 0 ? `${id}:${otherIds.join(",")}` : null, () => loadDaoRefs(deps, otherIds));
    const prizeOf = useProgramPrizes(programIdsOf(actions));
    const context: ActionContext = {
        formatCoin: coins.format,
        nameOf: (address) => (address === dao.address ? dao.name : undefined),
        daoOf: (daoId) => (daoId === dao.id ? dao : refs.data?.[daoId]),
        daoId: dao.id,
        siteDenom: asset.denom,
        prizeOf: (rewardId) => {
            const prize = prizeOf(rewardId);
            return prize && coins.ticker(prize);
        },
        // Only while it votes: later the supply may already hold the mint.
        tokenFacts: (denom): TokenFacts | undefined => {
            const token = status === "VOTING" ? getAsset(denom) : undefined;
            return token?.supply ? {supply: token.supply.toString(), decimals: token.decimals, fees: null} : undefined;
        },
    };

    // ---- a failed accept whose nomination went out of date: a retry fails the same way ----
    const accepts = actions.flatMap((action) => (action.type === "accept_admin" ? [action.daoId] : []));
    const staleRead = useAsync(
        nominations && status === "EXECUTION_FAILED" && !proposal.archived && accepts.length > 0 ? `${id}:${status}:${version}:${accepts.join(",")}` : null,
        () => loadStaleAccepts({getDao: (daoId) => deps.chain.getDao(daoId), nominations: nominations!}, status, actions),
    );
    const staleId = accepts.find((daoId) => staleRead.data?.has(daoId));
    const stale = staleId === undefined ? undefined : staleRead.data?.get(staleId);
    const staleText = stale && staleId !== undefined ? staleRetryText(context.daoOf(staleId)?.name ?? "the DAO", stale) : undefined;

    const proposalActions = useProposalActions({
        deps,
        onSend,
        data,
        wallet: wallet ?? null,
        nowMs,
        mine,
        refresh: async () => {
            const result = await refresh();
            const now = result === "ok" ? peek()?.model.status : undefined;
            if (now) {
                if (now === "EXECUTED" && knownStatus !== now && changesToken(msgs, asset.denom)) void reloadToken();
                setKnownStatus(now);
            }
            void reloadDaos();
            return result;
        },
        fingerprint: () => proposalFingerprint(peek()?.model),
        retryOff: staleText ? RETRY_OFF : undefined,
        onVoteOpen: () => setVoteOpens((n) => n + 1),
    });

    // ---- what the actions take from the treasury, when running them is next ----
    const kind = settleKind(proposal, nowMs);
    const runsNext = (kind !== null && kind !== "expire") || Boolean(proposalActions.view.voteAndSettle);
    const treasury = useAsync(
        readTreasury && msgs.length > 0 && runsNext ? `${id}:treasury:${dao.address}:${status}:${version}` : null,
        () => readTreasury!(dao.address),
    );
    const retryIso = proposal.retryDeadline ?? retryUntil(proposal, params);
    const retryMs = retryIso ? new Date(retryIso).getTime() : NaN;
    const warnings = treasuryWarnings(
        checkTreasury({msgs, daoAddress: dao.address, treasury: treasury.data && !treasury.error ? treasury.data : null, params, proposal}),
        coins.exact,
        deadlineOf(retryIso, new Date(nowMs)),
        Number.isFinite(retryMs) && nowMs >= retryMs,
    );

    // ---- the SubDAOs it creates: once they are there, linked ----
    const creates = proposalSubDaos(proposal, actions);
    const created = useAsync(
        creates?.state === "executed" && subDaoLookup ? `${id}:created:${creates.txHash ?? ""}` : null,
        () => findCreatedSubDaos(subDaoLookup!, {parent: creates!.parent, names: creates!.names, txHash: creates!.txHash, since: creates!.since}),
    );
    const creationFee = creates?.state === "pending" ? params?.dao_creation_fee : undefined;
    const feeNote = creationFee && /[1-9]/.test(creationFee.amount)
        ? `${coins.format(creationFee)} from the treasury; it ${daoFeeDestinationText(params?.dao_creation_fee_destination ?? "")}`
        : undefined;
    const outcomeOf = (index: number): ActionOutcome | undefined => {
        const action = actions[index];
        if (action.type === "accept_admin") {
            if (staleRead.data?.has(action.daoId)) return {pill: {tone: "bad", text: "Out of date"}};
            return status === "EXECUTED" ? {daoId: action.daoId} : undefined;
        }
        if (action.type !== "create_sub_dao") return undefined;
        const nth = actions.slice(0, index).filter((other) => other.type === "create_sub_dao").length;
        return {
            pill: creates?.state === "failed" ? {tone: "bad", text: "Not run"} : undefined,
            daoId: created.data?.[nth]?.id,
            note: feeNote,
        };
    };

    // The members now tell those after only while the change is still to come.
    const words = allActionWords(actions, context, status === "VOTING" && dao.type === "DAO_TYPE_STATIC_LIST" ? dao.members.length : null);
    const shownActions = actions.map((action, i) => ({type: action.type, words: words[i], outcome: outcomeOf(i)}));

    const bare = (amount: string) => (weightDenom ? coins.amountOf(weightDenom, amount) : amount);
    const weights: WeightFormat = {
        bare,
        full: (amount) => weightText(amount, {daoType: proposal.daoType, format: (raw) => (weightDenom ? coins.format({denom: weightDenom, amount: raw}) : raw)}),
    };
    const step = nextStep(proposal, nowMs, {closedAt, staleText});
    // The boxes give way to one column on a phone, so Box: Flex would keep its own display.
    const column = {flexDirection: "column", gap: "20px", minW: "0", display: {base: "contents", lg: "flex"}} as const;

    return (
        <>
            <ProposalHero model={model} data={data} nowMs={nowMs}/>
            {model.left && <TsNotice mb="16px" role="status" data-testid="dao-left">{model.left.text}</TsNotice>}
            {data.scanFailed && (
                <TsNotice mb="16px" data-testid="scan-retry">
                    <Flex wrap="wrap" align="center" justify="space-between" gap="4px 16px">
                        <span>BZE Scan is not answering: parts of the history are missing.</span>
                        <TextButton onClick={reload}>Retry</TextButton>
                    </Flex>
                </TsNotice>
            )}
            <Box display="grid" gridTemplateColumns={{base: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 340px"}} gap={{base: "16px", lg: "20px"}} alignItems="start">
                <Box {...column}>
                    <Place phone={0}><NextStepCard denom={asset.denom} model={proposal} step={step} actions={proposalActions} warnings={warnings}/></Place>
                    <Place phone={4}>
                        {proposal.summary && <DaoCard title="Summary"><OwnWords text={proposal.summary} lineHeight="1.6"/></DaoCard>}
                    </Place>
                    <Place phone={3}><WhatItDoes denom={asset.denom} status={status} actions={shownActions}/></Place>
                    <Place phone={2}><TallyCard model={proposal} formatWeight={weights.full} formatNumber={weights.bare}/></Place>
                    <Place phone={7}><VotesCard key={version} deps={deps} denom={asset.denom} proposalId={id} formatWeight={weights.full}/></Place>
                </Box>
                <Box as="aside" {...column}>
                    <Place phone={1}>
                        <YourVoteCard
                            actions={proposalActions}
                            model={proposal}
                            mine={mine}
                            weights={weights}
                            onConnect={connect}
                            stake={weightDenom === asset.denom ? {ticker: asset.ticker, href: tokenSectionPath(asset.denom, "stake")} : undefined}
                        />
                    </Place>
                    <Place phone={5}><TimelineCard data={data} denom={asset.denom} nowMs={nowMs} closedAt={closedAt}/></Place>
                    <Place phone={6}><MoneyCard data={data} daoAddress={dao.address} formatCoin={coins.format}/></Place>
                </Box>
            </Box>
            <ProposalDialogs
                denom={asset.denom}
                actions={proposalActions}
                model={proposal}
                weights={weights}
                mine={mine}
                step={step}
                effect={effectOf(actions, context)}
                warnings={warnings}
                formatCoin={coins.format}
            />
        </>
    );
}

interface ProposalViewProps {
    model: DaoPageModel;
    id: string;
    /** Called with every transaction on the proposal that goes to the wallet. */
    onSend: () => void;
}

/** One proposal of the DAO on the page: what it does, how the vote stands and what the wallet can do about it. */
export function ProposalView({model, id, onSend}: ProposalViewProps) {
    const {proposals: deps} = useDaoReads();
    const page = useProposalPage(deps, id);
    const {load, data, reload} = page;

    if (load.loading) {
        return (
            <Flex direction="column" gap="16px" pt={{base: "16px", md: "32px"}} role="status" aria-label="Loading the proposal">
                <Shimmer h="18px" w="160px"/>
                <Shimmer h="44px" w="60%"/>
                <Shimmer h="320px" borderRadius="16px"/>
            </Flex>
        );
    }
    if (load.data?.state === "not-found") return <NotThisDaosProposal model={model}/>;
    if (!data) return <Message model={model} title={`Proposal #${id}`}><Unread what="this proposal" onRetry={reload}/></Message>;
    // The number is the chain's, not the DAO's: another DAO's proposal has no page on this site.
    if (data.model.daoId !== model.view.dao.id) return <NotThisDaosProposal model={model}/>;
    return <ProposalContent model={model} data={data} page={page} onSend={onSend}/>;
}
