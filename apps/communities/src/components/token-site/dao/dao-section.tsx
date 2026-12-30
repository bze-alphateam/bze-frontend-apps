'use client';

import React from "react";
import {Box, chakra, Flex, Grid} from "@chakra-ui/react";
import {LuArrowRight} from "react-icons/lu";
import {type Asset, type Dao, type Part, rowStatus, shortNumberFormat, type TokenDao, uAmountToBigNumberAmount, useNow} from "@bze/bze-ui-kit";

import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";
import {useConnectedWallet} from "@/hooks/token-site/useConnectedWallet";
import {useDaoReads, useDaoView, useMyDaoPower, useReloadDaos} from "@/hooks/token-site/useDaoReads";
import {useSubDaos} from "@/hooks/token-site/useSubDaos";
import {useLiveStaked} from "@/hooks/token-site/useTokenLiveUpdates";
import {DAO_SECTION_ID, tokenDaoPath} from "@/lib/token-activity/routes";
import {featuredRow, isPositive, myVoteOn, openRows, treasuryText} from "@/lib/token-site/dao";

import {Shimmer} from "../activity/parts";
import {TsCard, TsLinkButton, TsSection, ts, tsContainer} from "../kit";
import {ByWidth, Muted, StatTile, TextButton, TextLink, Unread} from "./bits";
import {AdminOffer} from "./create/offer";
import {NewProposalButton} from "./new-proposal-button";
import {OpenProposal, RowAction} from "./proposal-row";
import {useTreasuryView} from "./treasury-card";

/** A tile's text: a shimmer while it loads, a dash when it could not be read. */
function tile(state: Part<React.ReactNode> | undefined): { children: React.ReactNode; sub?: string } {
    if (!state) return {children: <Shimmer h="26px" w="70%"/>};
    return state.ok ? {children: state.value} : {children: "—", sub: "Couldn't load"};
}

function Summary({asset, dao}: { asset: Asset; dao: Dao }) {
    const nowMs = useNow();
    const coins = useCoinFormat();
    const viewOf = useTreasuryView();
    const {wallet, connect} = useConnectedWallet();
    const {directSubDaos} = useDaoReads();
    const {view, isError, reload} = useDaoView(dao.id);
    const {subDaos, isError: subDaosFailed} = useSubDaos(dao, directSubDaos);
    const rows = view?.openProposals.ok ? openRows(view.openProposals.value) : [];
    const row = featuredRow(rows, nowMs);
    const {power, isError: powerFailed, votedOn} = useMyDaoPower(dao.id, wallet, row ? [row.id] : []);
    useLiveStaked(asset.denom, useReloadDaos());

    // The DAO was there a moment ago: a view that isn't is a failed read, not an answer.
    if (isError || view === null) return <Unread what={`${asset.ticker}'s DAO`} onRetry={reload}/>;

    const proposalPath = row && tokenDaoPath(asset.denom, {proposal: row.id});
    const treasury = view && (view.treasury.ok
        ? {ok: true as const, value: treasuryText(viewOf(view.treasury.value))}
        : {ok: false as const});
    const myPower = (): Part<React.ReactNode> | undefined => {
        if (!wallet) return {ok: true, value: <TextButton onClick={connect}>Connect</TextButton>};
        if (power) {
            const short = `${shortNumberFormat(uAmountToBigNumberAmount(power.current, asset.decimals))} ${asset.ticker}`;
            return {ok: true, value: <ByWidth phone={short} desktop={coins.format({denom: asset.denom, amount: power.current})}/>};
        }
        return powerFailed ? {ok: false} : undefined;
    };

    const vote = row && wallet ? myVoteOn(dao, row.id, power, votedOn(row.id)) : undefined;
    const isStaker = power ? isPositive(power.current) : undefined;
    // Someone who can't vote (no wallet, no stake) only looks at it.
    const looksOnly = !wallet || (isStaker === false && vote?.kind !== "voted" && vote?.kind !== "not-voted");
    const canSettle = row && rowStatus(row, nowMs).key === "settle";
    const line = {borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: ts.border, pt: "18px"} as const;

    return (
        <TsCard p={{base: "16px", md: "28px"}} display="flex" flexDirection="column" gap="18px" data-testid="dao-summary">
            <Grid templateColumns={{base: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))"}} gap="12px">
                <StatTile id="open" label="Open proposals" {...tile(view && (view.openProposals.ok ? {ok: true, value: rows.length} : {ok: false}))}/>
                <StatTile id="power" label="Your voting power" shortLabel="Voting power" {...tile(myPower())}/>
                <StatTile id="treasury" label="Treasury" {...tile(treasury)}/>
                <StatTile id="subdaos" label="SubDAOs" {...tile(subDaos ? {ok: true, value: subDaos.length} : subDaosFailed ? {ok: false} : undefined)}/>
            </Grid>
            {row && proposalPath && (
                <Box {...line}>
                    <OpenProposal
                        row={row}
                        type={dao.type}
                        nowMs={nowMs}
                        href={proposalPath}
                        aside={looksOnly && !canSettle
                            ? <TsLinkButton variant="ghost" href={proposalPath}>View</TsLinkButton>
                            : <RowAction row={row} nowMs={nowMs} href={proposalPath} vote={vote}/>}
                    />
                </Box>
            )}
            {view?.openProposals.ok && !row && (
                <Flex {...line} wrap="wrap" align="center" justify="space-between" gap="12px">
                    <chakra.span color={ts.muted}>No open proposals</chakra.span>
                    <NewProposalButton denom={asset.denom} dao={undefined}/>
                </Flex>
            )}
            {isStaker === false && (
                <Flex {...line} wrap="wrap" align="center" justify="space-between" gap="12px">
                    <Muted>{`Stake ${asset.ticker} to vote on the next proposals.`}</Muted>
                    <TextLink href="#stake">{`Stake ${asset.ticker}`}</TextLink>
                </Flex>
            )}
        </TsCard>
    );
}

interface DaoSectionProps {
    asset: Asset;
    /** From `useTokenDao`; undefined while it loads. */
    tokenDao: TokenDao | undefined;
    /** Reads the token's DAO again. */
    onRetry: () => void | Promise<void>;
}

/**
 * The token's DAO on its page, for a DAO that is T's admin and whose voters are T's stakers: its open
 * proposals, the viewer's voting power, the treasury and the SubDAOs, with the way to its own page.
 * For a token without one: the way to create it for the token's admin, nothing for anyone else. A retry when it could
 * not be told.
 */
export function DaoSection({asset, tokenDao, onRetry}: DaoSectionProps) {
    if (tokenDao?.status === "unknown") {
        return (
            <Box as="section" id={DAO_SECTION_ID} aria-label="DAO" {...tsContainer} pt={{base: "72px", md: "112px"}}>
                <Unread what={`${asset.ticker}'s DAO`} onRetry={() => void onRetry()}/>
            </Box>
        );
    }
    if (tokenDao?.status === "none" && tokenDao.admin) return <AdminOffer asset={asset} admin={tokenDao.admin} onTokenPage/>;
    if (tokenDao?.status !== "qualifies") return null;

    return (
        <TsSection
            id={DAO_SECTION_ID}
            eyebrow="DAO"
            title={tokenDao.dao.name}
            description={`${asset.ticker}'s stakers decide here.`}
            action={(
                <TsLinkButton variant="ghost" href={tokenDaoPath(asset.denom)} w={{base: "100%", md: "auto"}}>
                    Open the DAO
                    <LuArrowRight size={16} aria-hidden="true"/>
                </TsLinkButton>
            )}
        >
            <Summary asset={asset} dao={tokenDao.dao}/>
        </TsSection>
    );
}
