'use client';

import React from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import type {Asset} from "@bze/bze-ui-kit";

import {useConnectedWallet} from "@/hooks/token-site/useConnectedWallet";
import {useReloadDaos, useTokenDaoSetup} from "@/hooks/token-site/useDaoReads";
import {useLiveStaked} from "@/hooks/token-site/useTokenLiveUpdates";
import {DAO_SECTION_ID, tokenDaoPath, tokenSectionPath} from "@/lib/token-activity/routes";
import {longEnough, nobodyStakes, startingVoters} from "@/lib/token-site/create-dao";

import {TsCard, TsLinkButton, ts, tsContainer} from "../../kit";
import {Muted, Unread} from "../bits";

interface OfferWords {
    title: string;
    text: string;
    action: React.ReactNode;
}

interface OfferProps {
    asset: Asset;
    wallet: string;
    /** On the token page, which has the DAO and stake sections; elsewhere the offer is just the card. */
    onTokenPage: boolean;
}

function Offer({asset: {denom, ticker}, wallet, onTokenPage}: OfferProps) {
    const {setup, isError, reload} = useTokenDaoSetup(denom, wallet);
    const createPath = tokenDaoPath(denom, {create: true});
    const stakePath = onTokenPage ? "#stake" : tokenSectionPath(denom, "stake");
    // The first stake changes what is offered.
    useLiveStaked(denom, useReloadDaos());
    if (!setup && !isError) return null;

    const words = (): OfferWords | null => {
        // A DAO that was found is there, whatever a later read says.
        if (setup?.unfinished) {
            return {
                title: `${setup.unfinished.name} is almost ready`,
                text: `Make it ${ticker}'s admin to show it here for everyone.`,
                action: <TsLinkButton href={createPath}>{`Make it ${ticker}'s admin`}</TsLinkButton>,
            };
        }
        if (!setup || isError) return null;
        if (setup.pendingHash) {
            return {
                title: `${ticker}'s DAO isn't confirmed yet`,
                text: "Your transaction is taking longer than usual.",
                action: <TsLinkButton variant="ghost" href={createPath}>See where it stands</TsLinkButton>,
            };
        }
        const voters = startingVoters(denom, setup);
        if (!voters.hasSources) {
            return {
                title: `Create a DAO for ${ticker}`,
                text: `First ${ticker} needs a holders pool or program with an unlock time of ${longEnough(setup.params.min_electorate_lock_days)}.`,
                action: <TsLinkButton variant="ghost" href={stakePath}>Go to Stake</TsLinkButton>,
            };
        }
        if (!voters.live) {
            return {...nobodyStakes(denom, ticker, setup), action: <TsLinkButton href={stakePath}>{`Stake ${ticker}`}</TsLinkButton>};
        }
        return {
            title: `Create a DAO for ${ticker}`,
            text: `Let ${ticker}'s stakers decide by vote.`,
            action: <TsLinkButton href={createPath}>Create a DAO</TsLinkButton>,
        };
    };
    const offer = words();

    const card = offer ? (
        <TsCard p={{base: "16px", md: "24px"}} display="flex" flexDirection="column" gap="14px" data-testid="dao-offer">
            <chakra.h2 m="0" fontSize="22px" lineHeight="1.3" fontWeight={700} overflowWrap="anywhere">{offer.title}</chakra.h2>
            <chakra.p m="0" color={ts.muted}>{offer.text}</chakra.p>
            <Flex wrap="wrap" gap="12px">{offer.action}</Flex>
            <Muted>{`Only you see this: your wallet is ${ticker}'s admin.`}</Muted>
        </TsCard>
    ) : <Unread what={`${ticker}'s DAO`} onRetry={() => void reload()}/>;

    if (!onTokenPage) return card;
    return (
        <Box as="section" id={DAO_SECTION_ID} aria-label="DAO" {...tsContainer} pt={{base: "72px", md: "112px"}}>
            {card}
        </Box>
    );
}

/** The way to give the token a DAO, for the wallet that is its admin; nothing for everyone else. */
export function AdminOffer({asset, admin, onTokenPage = false}: { asset: Asset; admin: string; onTokenPage?: boolean }) {
    const {wallet} = useConnectedWallet();

    return wallet === admin ? <Offer key={wallet} asset={asset} wallet={wallet} onTokenPage={onTokenPage}/> : null;
}
