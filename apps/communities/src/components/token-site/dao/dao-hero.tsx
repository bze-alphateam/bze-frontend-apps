'use client';

import React from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuCheck, LuCopy} from "react-icons/lu";
import {type DaoView, describeControl, linkify, truncateAddress} from "@bze/bze-ui-kit";

import {tokenPagePath} from "@/hooks/useNavigation";
import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";
import {tokenHolderPath} from "@/lib/token-activity/routes";
import {type DaoTab, hasNoVoters, votersText} from "@/lib/token-site/dao";

import {InnerHero} from "../activity/inner-site";
import {useCopy} from "../activity/parts";
import {TsLink, ts} from "../kit";
import {mono} from "./bits";
import type {DaoPageModel} from "./types";

/** A label and its value on the hero's line of facts. */
const Fact = ({label, children}: { label: string; children: React.ReactNode }) => (
    <Flex as="span" align="center" gap="8px" minW="0">
        <chakra.span color={ts.muted}>{label}</chakra.span>
        {children}
    </Flex>
);

function CopyAddress({address}: { address: string }) {
    const {copied, copy} = useCopy(address);
    const Icon = copied ? LuCheck : LuCopy;

    return (
        <chakra.button
            type="button"
            aria-label={copied ? "Copied" : "Copy the DAO address"}
            onClick={copy}
            display="inline-flex"
            p="6px"
            border="0"
            bg="transparent"
            color={ts.muted}
            cursor="pointer"
            _focusVisible={{outline: `2px solid ${ts.fg}`, outlineOffset: "2px"}}
        >
            <Icon size={15} aria-hidden="true"/>
        </chakra.button>
    );
}

/** Who can act for the token's DAO without a vote: nobody, or the account or DAO that is its admin. */
function Admin({view, denom}: { view: DaoView; denom: string }) {
    const {dao, controller, knownDaos, unresolved} = view;
    const control = describeControl(dao, controller.ok ? controller.value : null, knownDaos, unresolved);

    if (control.kind === "self-owned") {
        return (
            <>
                <Box as="span" display="flex" color="hg.success.text"><LuCheck size={16} aria-hidden="true"/></Box>
                <strong>Nobody</strong>
            </>
        );
    }
    const name = knownDaos.get(dao.admin)?.name;
    return name
        ? <chakra.strong overflowWrap="anywhere">{name}</chakra.strong>
        : <TsLink href={tokenHolderPath(denom, dao.admin)} title={dao.admin} {...mono} color={ts.fg}>{truncateAddress(dao.admin)}</TsLink>;
}

/** The DAO's own words as plain text; a web address in them opens in a new tab. */
const Description = ({text}: { text: string }) => (
    <chakra.p m="0" fontSize="16px" lineHeight="1.55" color={ts.muted} maxW="760px" whiteSpace="pre-line" overflowWrap="anywhere">
        {linkify(text).map((segment, i) => (segment.kind === "link"
            ? <chakra.a key={i} href={segment.href} target="_blank" rel="noopener noreferrer nofollow" color={ts.pri}>{segment.text}</chakra.a>
            : segment.text))}
    </chakra.p>
);

/** The top of a DAO's page: the way back, its name and text, who controls it and who votes. */
export function DaoHero({model, tab}: { model: DaoPageModel; tab: DaoTab }) {
    const coins = useCoinFormat();
    const {asset, view, parent} = model;
    const {dao, sources} = view;
    const voters = hasNoVoters(dao)
        ? "None yet"
        : votersText(dao, sources.ok ? sources.value.map((source) => coins.ticker(source.stakingDenom)) : []);

    return (
        <InnerHero
            back={parent ? {href: parent.href, label: parent.name} : {href: tokenPagePath(asset.denom), label: asset.name}}
            eyebrow={parent ? "SubDAO" : "DAO"}
            titleId="dao-title"
            title={(
                <chakra.h1 id="dao-title" m="0" fontSize={{base: "32px", md: "44px"}} lineHeight="1.08" letterSpacing="-0.03em" fontWeight={800} overflowWrap="anywhere">
                    {dao.name}
                </chakra.h1>
            )}
            pt={{base: "16px", md: "32px"}}
            pb={{base: "20px", md: "28px"}}
        >
            {/* A phone keeps the text and the facts to the Overview. */}
            <Box display={tab === "overview" ? "flex" : {base: "none", md: "flex"}} flexDirection="column" gap="12px">
                {dao.description && <Description text={dao.description}/>}
                <Box display="flex" flexWrap="wrap" flexDirection={{base: "column", md: "row"}} alignItems={{base: "flex-start", md: "center"}} gap={{base: "8px", md: "28px"}} fontSize="14px">
                    {parent
                        ? <Fact label="Run by"><TsLink href={parent.href} color={ts.fg} fontWeight={700} overflowWrap="anywhere">{parent.name}</TsLink></Fact>
                        : <Fact label="Admin"><Admin view={view} denom={asset.denom}/></Fact>}
                    <Fact label="Voters"><strong>{voters}</strong></Fact>
                    {!parent && (
                        <Fact label="Address">
                            <TsLink href={tokenHolderPath(asset.denom, dao.address)} title={dao.address} {...mono} color={ts.fg}>{truncateAddress(dao.address)}</TsLink>
                            <CopyAddress address={dao.address}/>
                        </Fact>
                    )}
                </Box>
            </Box>
        </InnerHero>
    );
}
