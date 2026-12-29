'use client';

import React, {useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {
    filterCounts, loadVotesPage, optionLabel, type ProposalDeps, usePagedList, VOTES_PAGE, type VotesFilter, type VotesPage,
} from "@bze/bze-ui-kit";

import {Shimmer} from "../../activity/parts";
import {TsNotice, ts} from "../../kit";
import {DaoCard, DaoPill, Muted, type PillTone, Unread} from "../bits";
import {FilterGroup, footerOf, ListFooter} from "../list-parts";
import {AccountLink} from "./parts";

const FILTERS: { value: VotesFilter; label: string }[] = [
    {value: "all", label: "All"},
    {value: "YES", label: optionLabel("YES")},
    {value: "NO", label: optionLabel("NO")},
    {value: "ABSTAIN", label: optionLabel("ABSTAIN")},
];

export const voteTone = (option: string): PillTone | undefined => (option === "YES" ? "ok" : option === "NO" ? "bad" : undefined);

interface VotesCardProps {
    deps: ProposalDeps;
    denom: string;
    proposalId: string;
    formatWeight: (amount: string) => string;
}

/** Who voted, how and with what weight. Without BZE Scan the chain's own votes, while it keeps them. */
export function VotesCard({deps, denom, proposalId, formatWeight}: VotesCardProps) {
    // `turn` counts the filter changes: each one is a new list, from its first page.
    const [{filter, turn, page}, setView] = useState<{ filter: VotesFilter; turn: number; page: number }>({filter: "all", turn: 0, page: 1});
    const option = filter === "all" ? null : filter;
    const list = usePagedList<VotesPage>(
        `${proposalId}|${filter}|${turn}`, page, VOTES_PAGE, (position) => loadVotesPage(deps, proposalId, option, position), proposalId,
    );
    const goTo = (next: number) => setView((was) => ({...was, page: next}));
    // The list got shorter than the page asked: show its last page.
    if (list.pastEnd !== null && list.pastEnd !== page) goTo(list.pastEnd);

    const counts = filterCounts(list.latest?.counts ?? null);
    const total = counts.all ?? (option === null ? list.total : null);
    const pick = (next: VotesFilter) => {
        if (next !== filter) setView((was) => ({filter: next, turn: was.turn + 1, page: 1}));
    };

    const content = () => {
        if (list.loading || list.pastEnd !== null) return <Shimmer h="96px" borderRadius="12px"/>;
        if (list.error) return <Unread what="the votes" onRetry={list.retry}/>;
        if (list.items.length === 0 && !list.hasPrev && !list.hasNext) {
            return <chakra.span color={ts.muted}>{option ? `Nobody voted ${optionLabel(option).toLowerCase()}` : "No votes yet"}</chakra.span>;
        }

        const footer = footerOf(list, {page, pageSize: VOTES_PAGE, one: "vote", many: "votes"}, goTo);
        return (
            <>
                <Box css={{"& > *": {borderTop: `1px solid ${ts.border}`}}}>
                    {list.items.map((vote) => (
                        <Flex key={vote.voter} data-testid="vote-row" align="center" gap="12px" py="12px">
                            <Box flex="1" minW="0" overflowWrap="anywhere"><AccountLink denom={denom} address={vote.voter} name={vote.name ?? undefined}/></Box>
                            <DaoPill tone={voteTone(vote.option)}>{optionLabel(vote.option)}</DaoPill>
                            <chakra.span minW="96px" textAlign="right" fontVariantNumeric="tabular-nums">
                                <chakra.strong display="block">{formatWeight(vote.effectiveWeight)}</chakra.strong>
                                {vote.effectiveWeight !== vote.weight && <Muted>{`Cast with ${formatWeight(vote.weight)}`}</Muted>}
                            </chakra.span>
                        </Flex>
                    ))}
                </Box>
                {(footer.hasPrev || footer.hasNext) && <ListFooter {...footer}/>}
            </>
        );
    };

    return (
        <DaoCard title="Votes" gap="16px" aside={total !== null && <Muted>{`${total.toLocaleString("en-US")} ${total === 1 ? "vote" : "votes"}`}</Muted>}>
            <FilterGroup label="Votes" value={filter} options={FILTERS.map((item) => ({...item, count: counts[item.value]}))} onChange={pick}/>
            {list.source === "chain" && <TsNotice>BZE Scan is not answering, so these are read from the chain.</TsNotice>}
            {content()}
        </DaoCard>
    );
}
