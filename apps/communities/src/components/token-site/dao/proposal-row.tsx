'use client';

import React from "react";
import {chakra, Flex} from "@chakra-ui/react";
import {type DaoType, type ProposalRow, rowStatus} from "@bze/bze-ui-kit";

import {type MyVoteOn, proposalLine} from "@/lib/token-site/dao";

import {TsLink, ts} from "../kit";
import {DaoPill, Muted} from "./bits";

/** The wallet's vote on a proposal; nothing while it isn't known. */
export function MyVotePill({vote}: { vote: MyVoteOn }) {
    if (vote.kind === "unknown") return null;
    return <DaoPill tone={vote.kind === "voted" ? "ok" : undefined}>{vote.text}</DaoPill>;
}

interface OpenProposalProps {
    row: ProposalRow;
    type: DaoType;
    nowMs: number;
    /** Where the title leads; plain text when absent. */
    href?: string;
    /** On the right (under the text on a phone): the wallet's vote, a button. */
    aside?: React.ReactNode;
}

/** An open proposal: its number and status, its title, when it ends and how the vote stands. */
export function OpenProposal({row, type, nowMs, href, aside}: OpenProposalProps) {
    const status = rowStatus(row, nowMs);
    const title = {fontSize: "17px", fontWeight: 700, overflowWrap: "anywhere"} as const;

    return (
        <Flex data-testid="open-proposal" wrap="wrap" align="center" justify="space-between" gap="16px">
            <Flex direction="column" gap="6px" flex="1 1 260px" minW="0">
                <Flex wrap="wrap" align="center" gap="8px">
                    <Muted>{`#${row.id}`}</Muted>
                    <DaoPill tone={status.key === "settle" ? "warn" : undefined} live={status.key === "voting"}>{status.label}</DaoPill>
                    {row.expedited && <DaoPill>Expedited</DaoPill>}
                </Flex>
                {href
                    ? <TsLink href={href} {...title} color={ts.fg} textDecoration="none" _hover={{opacity: 0.85}}>{row.title}</TsLink>
                    : <chakra.strong {...title}>{row.title}</chakra.strong>}
                <Muted>{proposalLine(row, type, nowMs)}</Muted>
            </Flex>
            {aside}
        </Flex>
    );
}
