'use client';

import React from "react";
import {Flex} from "@chakra-ui/react";
import {type DaoType, type ProposalRow, rowStatus} from "@bze/bze-ui-kit";

import {type MyVoteOn, proposalLine} from "@/lib/token-site/dao";

import {TsLink, TsLinkButton, ts} from "../kit";
import {DaoPill, Muted, StatusPills} from "./bits";

/** The wallet's vote on a proposal; nothing while it isn't known. */
function MyVotePill({vote}: { vote: MyVoteOn }) {
    if (vote.kind === "unknown") return null;
    return <DaoPill tone={vote.kind === "voted" ? "ok" : undefined}>{vote.text}</DaoPill>;
}

interface RowActionProps {
    row: ProposalRow;
    nowMs: number;
    href: string;
    /** The wallet's vote; undefined without a wallet. */
    vote: MyVoteOn | undefined;
}

const actionWidth = {base: "100%", md: "auto"} as const;

/** Beside an open proposal: the way to settle it once voting ended, else the wallet's vote or the way to vote. */
export function RowAction({row, nowMs, href, vote}: RowActionProps) {
    if (rowStatus(row, nowMs).key === "settle") return <TsLinkButton variant="ghost" href={href} w={actionWidth}>Settle</TsLinkButton>;
    if (!vote) return null;
    if (vote.kind !== "not-voted") return <MyVotePill vote={vote}/>;
    return (
        <Flex wrap="wrap" align="center" gap="12px" w={actionWidth}>
            <MyVotePill vote={vote}/>
            <TsLinkButton href={href} w={actionWidth}>Vote</TsLinkButton>
        </Flex>
    );
}

interface OpenProposalProps {
    row: ProposalRow;
    type: DaoType;
    nowMs: number;
    /** The proposal's own page. */
    href: string;
    /** On the right (under the text on a phone): the wallet's vote, a button. */
    aside?: React.ReactNode;
}

/** An open proposal: its number and status, its title, when it ends and how the vote stands. */
export function OpenProposal({row, type, nowMs, href, aside}: OpenProposalProps) {
    const status = rowStatus(row, nowMs);

    return (
        <Flex data-testid="open-proposal" wrap="wrap" align="center" justify="space-between" gap="16px">
            <Flex direction="column" gap="6px" flex="1 1 260px" minW="0">
                <Flex wrap="wrap" align="center" gap="8px">
                    <Muted>{`#${row.id}`}</Muted>
                    <StatusPills status={status} expedited={row.expedited}/>
                </Flex>
                <TsLink href={href} fontSize="17px" fontWeight={700} overflowWrap="anywhere" color={ts.fg} textDecoration="none" _hover={{opacity: 0.85}}>{row.title}</TsLink>
                <Muted>{proposalLine(row, type, nowMs)}</Muted>
            </Flex>
            {aside}
        </Flex>
    );
}
