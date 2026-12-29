'use client';

import React from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import type {Dao} from "@bze/bze-ui-kit";

import {useDaoTreasury} from "@/hooks/token-site/useDaoReads";
import {tokenDaoPath} from "@/lib/token-activity/routes";
import {treasuryText} from "@/lib/token-site/dao";

import {Shimmer} from "../activity/parts";
import {TsCard, TsLinkButton, ts} from "../kit";
import {DaoRows, SubDaoIcon, Unread} from "./bits";
import {type SubDaosProps, useSubDaoWords} from "./overview";
import {useTreasuryView} from "./treasury-card";

interface SubDaoCardProps {
    sub: Dao;
    href: string;
    words: ReturnType<ReturnType<typeof useSubDaoWords>>;
}

function SubDaoCard({sub, href, words}: SubDaoCardProps) {
    const viewOf = useTreasuryView();
    const {data: balances, isError} = useDaoTreasury(sub.address);
    const titleId = `subdao-${sub.id}`;

    return (
        <TsCard as="article" aria-labelledby={titleId} p={{base: "16px", md: "24px"}} display="flex" flexDirection="column" gap="12px" minW="0">
            <Flex align="center" gap="12px">
                <SubDaoIcon/>
                <chakra.h3 id={titleId} m="0" flex="1" minW="0" fontSize="18px" lineHeight="1.3" fontWeight={700} overflowWrap="anywhere">{sub.name}</chakra.h3>
            </Flex>
            <DaoRows rows={[
                {id: "voters", label: "Voters", value: words.voters},
                {id: "proposals", label: "Proposals", value: words.noVoters ? "None" : words.open ?? "—"},
                {id: "treasury", label: "Treasury", value: balances ? treasuryText(viewOf(balances)) : isError ? "—" : <Shimmer h="18px" w="72px"/>},
            ]}/>
            <TsLinkButton variant="ghost" href={href} aria-label={`Open ${sub.name}`} mt="auto">Open</TsLinkButton>
        </TsCard>
    );
}

/** The SubDAOs tab: a card for each DAO this one runs. */
export function SubDaosTab({model, subDaos, isError, onRetry}: SubDaosProps) {
    const {asset, view: {dao}} = model;
    const wordsOf = useSubDaoWords(dao, subDaos ?? []);

    if (!subDaos) return isError ? <Unread what="the SubDAOs" onRetry={onRetry}/> : <Shimmer h="220px" borderRadius="16px"/>;
    if (subDaos.length === 0) return <chakra.p m="0" color={ts.muted}>{`${dao.name} runs no SubDAOs.`}</chakra.p>;

    return (
        <>
            <chakra.p hideBelow="md" m="0" mb="16px" color={ts.muted}>{`${dao.name}'s proposals can act for these DAOs.`}</chakra.p>
            <Box display="grid" gridTemplateColumns="repeat(auto-fit, minmax(min(320px, 100%), 1fr))" gap={{base: "12px", md: "20px"}}>
                {subDaos.map((sub) => <SubDaoCard key={sub.id} sub={sub} href={tokenDaoPath(asset.denom, {dao: sub.id})} words={wordsOf(sub)}/>)}
            </Box>
        </>
    );
}
