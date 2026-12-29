'use client';

import React, {useEffect} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {
    isActiveRow,
    loadProposalPage,
    loadRowCloseTimes,
    PROPOSAL_FILTERS,
    type ProposalFilter,
    type ProposalListPage,
    type ProposalRow,
    PROPOSALS_PAGE,
    rowNeedsCloseTime,
    rowStatus,
    segmentCounts,
    truncateAddress,
    useAsync,
    useNow,
    usePagedList,
} from "@bze/bze-ui-kit";

import {useDaoReads} from "@/hooks/token-site/useDaoReads";
import {useProposalsUrl} from "@/hooks/token-site/useProposalsUrl";
import {tokenDaoPath} from "@/lib/token-activity/routes";
import {closedOrEnds, hasNoVoters, shareLine} from "@/lib/token-site/dao";

import {Shimmer} from "../activity/parts";
import {TsCard, TsLink, TsNotice, TsTable, ts, tsMix} from "../kit";
import {Muted, StatusPills, TextButton, Unread} from "./bits";
import {FilterGroup, FilterSelect, footerOf, ListFooter, withCount} from "./list-parts";
import {NewProposalButton} from "./new-proposal-button";
import type {DaoPageModel} from "./types";

const NO_TIMES: Record<string, string> = {};

interface RowsProps {
    rows: ProposalRow[];
    nowMs: number;
    hrefOf: (row: ProposalRow) => string;
    /** When the finished ones closed, by id. */
    closed: Record<string, string> | "loading";
    /** The name of an account the page knows. */
    nameOf: (address: string) => string | undefined;
}

/** The desktop's table; it scrolls inside its card when it doesn't fit. */
function ProposalTable({rows, nowMs, hrefOf, closed, nameOf}: RowsProps) {
    return (
        <TsCard hideBelow="md" overflow="hidden">
            <TsTable css={{"& table": {minWidth: "860px", fontSize: "14px"}}}>
                <thead>
                    <tr>
                        <chakra.th scope="col" w="70px">#</chakra.th>
                        <th scope="col">Proposal</th>
                        <th scope="col">Status</th>
                        <th scope="col">Yes · turnout</th>
                        <th scope="col">When</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <chakra.tr key={row.id} data-testid="proposal-row" bg={isActiveRow(row) ? tsMix(ts.pri, 6, "transparent") : undefined}>
                            <chakra.td color={ts.muted}>{`#${row.id}`}</chakra.td>
                            <td>
                                <TsLink href={hrefOf(row)} display="block" color={ts.fg} fontSize="15px" fontWeight={700} textDecoration="none" overflowWrap="anywhere" _hover={{opacity: 0.85}}>
                                    {row.title}
                                </TsLink>
                                {row.proposer && <Muted title={row.proposer}>{`by ${nameOf(row.proposer) ?? truncateAddress(row.proposer)}`}</Muted>}
                            </td>
                            <td><Flex gap="6px" wrap="wrap"><StatusPills status={rowStatus(row, nowMs)} expedited={row.expedited}/></Flex></td>
                            <chakra.td whiteSpace="nowrap">{shareLine(row.tally)}</chakra.td>
                            <chakra.td color={ts.muted}>{closedOrEnds(row, nowMs, closed) || "—"}</chakra.td>
                        </chakra.tr>
                    ))}
                </tbody>
            </TsTable>
        </TsCard>
    );
}

/** The phone's cards, each one a link. */
function ProposalCards({rows, nowMs, hrefOf, closed}: RowsProps) {
    return (
        <Box display={{base: "flex", md: "none"}} flexDirection="column" gap="12px">
            {rows.map((row) => (
                <TsLink key={row.id} href={hrefOf(row)} data-testid="proposal-card" color={ts.fg} textDecoration="none">
                    <TsCard p="16px" display="flex" flexDirection="column" gap="8px">
                        <Flex wrap="wrap" align="center" gap="8px">
                            <Muted>{`#${row.id}`}</Muted>
                            <StatusPills status={rowStatus(row, nowMs)} expedited={row.expedited}/>
                        </Flex>
                        <chakra.strong fontSize="16px" lineHeight="1.35" overflowWrap="anywhere">{row.title}</chakra.strong>
                        <Muted>{[shareLine(row.tally), closedOrEnds(row, nowMs, closed)].filter(Boolean).join(" · ")}</Muted>
                    </TsCard>
                </TsLink>
            ))}
        </Box>
    );
}

/**
 * The Proposals tab: every proposal of the DAO, the ones still moving first, by status and page (both in the
 * address). Without BZE Scan only the active ones can be listed, from the chain.
 */
export function ProposalsTab({model}: { model: DaoPageModel }) {
    const nowMs = useNow();
    const {proposals: deps} = useDaoReads();
    const {asset, parent, view: {dao, knownDaos}} = model;
    const subDao = parent ? dao.id : undefined;
    const {query: {filter, page}, pushPage, replacePage, setFilter} = useProposalsUrl(asset.denom, subDao);
    const list = usePagedList<ProposalListPage, { state: "needs-scan" }>(
        `${dao.id}|${filter}`, page, PROPOSALS_PAGE, (position) => loadProposalPage(deps, dao.id, filter, position), dao.id,
    );

    const {pastEnd} = list;
    useEffect(() => {
        if (pastEnd !== null) replacePage(pastEnd);
    }, [pastEnd, replacePage]);

    const rows = list.items;
    const {closeTimes} = deps;
    const needClose = rows.filter(rowNeedsCloseTime).map((row) => row.id).join(",");
    const closeRead = useAsync(closeTimes && needClose ? `${dao.id}|${needClose}` : null, () => loadRowCloseTimes(closeTimes!, rows));

    const counts = segmentCounts(list.latest?.counts);
    const options = PROPOSAL_FILTERS.map(({value, label}) => ({value, label, count: counts[value]}));
    const change = (value: ProposalFilter) => {
        if (value !== filter) setFilter(value);
    };

    const content = () => {
        if (list.loading || pastEnd !== null) return <Shimmer h="240px" borderRadius="16px"/>;
        if (list.error) return <Unread what="the proposals" onRetry={list.retry}/>;
        if (list.result?.state === "needs-scan") {
            return (
                <TsNotice tone="warning" data-testid="needs-scan">
                    <span>BZE Scan is not answering, so only the active proposals can be listed.</span>
                    <Flex wrap="wrap" gap="4px 16px" mt="4px">
                        <TextButton onClick={() => setFilter("active")}>Show the active ones</TextButton>
                        <TextButton onClick={list.retry}>Retry</TextButton>
                    </Flex>
                </TsNotice>
            );
        }
        if (rows.length === 0) {
            return <TsCard p="24px" color={ts.muted}>{filter === "all" ? "No proposals yet" : "No proposals with this status"}</TsCard>;
        }

        const shown: RowsProps = {
            rows,
            nowMs,
            hrefOf: (row) => tokenDaoPath(asset.denom, {dao: subDao, proposal: row.id}),
            closed: closeRead.loading ? "loading" : closeRead.data ?? NO_TIMES,
            nameOf: (address) => knownDaos.get(address)?.name,
        };
        return (
            <>
                <ProposalTable {...shown}/>
                <ProposalCards {...shown}/>
                <Box px="4px"><ListFooter {...footerOf(list, {page, pageSize: PROPOSALS_PAGE, one: "proposal", many: "proposals"}, pushPage)}/></Box>
            </>
        );
    };

    return (
        <Box as="section" aria-label="Proposals" display="flex" flexDirection="column" gap={{base: "12px", md: "16px"}}>
            <Flex wrap="wrap" align="center" justify="space-between" gap="12px 16px">
                <FilterGroup label="Status" value={filter} options={options} onChange={change} display={{base: "none", md: "flex"}} maxW="100%"/>
                {!hasNoVoters(dao) && <NewProposalButton denom={asset.denom} dao={subDao} variant="primary" w={{base: "100%", md: "auto"}}/>}
            </Flex>
            <Box display={{base: "flex", md: "none"}}>
                <FilterSelect
                    label="Status"
                    value={filter}
                    options={options.map(({value, label, count}) => ({value, label: withCount(label, count)}))}
                    onChange={(value) => change(value as ProposalFilter)}
                />
            </Box>
            {list.source === "chain" && !list.loading && (
                <TsNotice data-testid="from-chain">
                    <Flex wrap="wrap" align="center" justify="space-between" gap="4px 16px">
                        <span>BZE Scan is not answering, so these are read from the chain.</span>
                        <TextButton onClick={list.retry}>Retry</TextButton>
                    </Flex>
                </TsNotice>
            )}
            {content()}
        </Box>
    );
}
