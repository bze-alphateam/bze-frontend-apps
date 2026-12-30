'use client';

import React from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import type {Dao} from "@bze/bze-ui-kit";

import {useDaoTreasury} from "@/hooks/token-site/useDaoReads";
import {tokenDaoPath} from "@/lib/token-activity/routes";
import {hasNoVoters, treasuryText} from "@/lib/token-site/dao";
import {manageStart, SUB_DAO_START} from "@/lib/token-site/propose-start";

import {Shimmer} from "../activity/parts";
import {TsCard, TsLinkButton, ts} from "../kit";
import {DaoRows, SubDaoIcon, TextLink, Unread} from "./bits";
import {NewProposalButton} from "./new-proposal-button";
import {type SubDaosProps, useSubDaoWords} from "./overview";
import {useTreasuryView} from "./treasury-card";

interface SubDaoCardProps {
    sub: Dao;
    href: string;
    /** The proposal of the DAO above that acts for this one; none while nobody can vote there. */
    manageHref?: string;
    words: ReturnType<ReturnType<typeof useSubDaoWords>>;
}

function SubDaoCard({sub, href, manageHref, words}: SubDaoCardProps) {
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
            <Flex align="center" gap="16px" mt="auto">
                <TsLinkButton variant="ghost" href={href} aria-label={`Open ${sub.name}`} flex="1">Open</TsLinkButton>
                {manageHref && <TextLink href={manageHref} aria-label={`Manage ${sub.name} by proposal`} minH="44px">Manage by proposal</TextLink>}
            </Flex>
        </TsCard>
    );
}

/** The SubDAOs tab: a card for each DAO this one runs. */
export function SubDaosTab({model, subDaos, isError, onRetry}: SubDaosProps) {
    const {asset, parent, view: {dao}} = model;
    const own = parent && dao.id;
    const wordsOf = useSubDaoWords(dao, subDaos ?? []);

    if (!subDaos) return isError ? <Unread what="the SubDAOs" onRetry={onRetry}/> : <Shimmer h="220px" borderRadius="16px"/>;

    const none = subDaos.length === 0;
    const proposes = !hasNoVoters(dao);

    return (
        <>
            <Flex wrap="wrap" align="center" justify="space-between" gap="12px 16px" mb="16px">
                <chakra.p hideBelow={none ? undefined : "md"} m="0" color={ts.muted}>
                    {none ? `${dao.name} runs no SubDAOs.` : `Proposals of ${dao.name} can act for these DAOs.`}
                </chakra.p>
                {proposes && (
                    <NewProposalButton denom={asset.denom} dao={own} start={SUB_DAO_START} w={{base: "100%", md: "auto"}}>Propose a new SubDAO</NewProposalButton>
                )}
            </Flex>
            <Box display="grid" gridTemplateColumns="repeat(auto-fit, minmax(min(320px, 100%), 1fr))" gap={{base: "12px", md: "20px"}}>
                {subDaos.map((sub) => (
                    <SubDaoCard
                        key={sub.id}
                        sub={sub}
                        href={tokenDaoPath(asset.denom, {dao: sub.id})}
                        manageHref={proposes ? tokenDaoPath(asset.denom, {dao: own, propose: manageStart(sub.id)}) : undefined}
                        words={wordsOf(sub)}
                    />
                ))}
            </Box>
        </>
    );
}
