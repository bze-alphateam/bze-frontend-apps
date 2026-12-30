'use client';

import React, {Suspense, useState} from "react";
import {useSearchParams} from "next/navigation";
import {chakra, Flex} from "@chakra-ui/react";
import {type Asset, type Dao, DEFAULT_DENOM_BRANDING, parseDaoId, truncateAddress} from "@bze/bze-ui-kit";

import {tokenPagePath, useDenomParam} from "@/hooks/useNavigation";
import {useDaoReads, useDaoView, useProposalCount, useReloadDaos} from "@/hooks/token-site/useDaoReads";
import {useLineageConsent, useSubDaos} from "@/hooks/token-site/useSubDaos";
import {useTokenDao} from "@/hooks/token-site/useTokenDao";
import {useLiveStaked} from "@/hooks/token-site/useTokenLiveUpdates";
import {DAO_SECTION_ID, tokenDaoPath, tokenHolderPath} from "@/lib/token-activity/routes";
import {DAO_TABS, type DaoTab, hasNoVoters, lineageTo, parseDaoTab} from "@/lib/token-site/dao";

import {InnerHero, InnerSite} from "../activity/inner-site";
import {Shimmer} from "../activity/parts";
import {TokenSiteTheme, TsLink, ts} from "../kit";
import {Muted, Unread} from "./bits";
import {NewProposal} from "./composer/new-proposal";
import {CreateDao} from "./create/create-dao";
import {AdminOffer} from "./create/offer";
import {DaoHero} from "./dao-hero";
import {Overview} from "./overview";
import {NotThisDaosProposal, ProposalView} from "./proposal/proposal-view";
import {ProposalsTab} from "./proposals-tab";
import {SubDaosTab} from "./subdaos-tab";
import {TreasuryTab} from "./treasury-tab";
import type {DaoPageModel} from "./types";

interface TabsProps {
    denom: string;
    /** The SubDAO on the page; undefined for the token's own DAO. */
    dao: string | undefined;
    current: DaoTab;
    counts: Partial<Record<DaoTab, number | string>>;
}

/** The page's tabs: links, so each one has its own address. */
function DaoTabs({denom, dao, current, counts}: TabsProps) {
    return (
        <Flex
            as="nav"
            aria-label="DAO"
            gap={{base: "18px", md: "28px"}}
            mb={{base: "16px", md: "24px"}}
            borderBottomWidth="1px"
            borderBottomStyle="solid"
            borderBottomColor={ts.border}
            overflowX="auto"
            overflowY="hidden"
        >
            {DAO_TABS.map(({id, label}) => {
                const selected = id === current;
                return (
                    <TsLink
                        key={id}
                        href={tokenDaoPath(denom, {dao, tab: id === "overview" ? undefined : id})}
                        aria-current={selected ? "page" : undefined}
                        display="inline-flex"
                        alignItems="center"
                        gap="6px"
                        minH="48px"
                        px={{base: "0", md: "4px"}}
                        fontSize={{base: "14px", md: "15px"}}
                        fontWeight={selected ? 700 : 500}
                        color={selected ? ts.fg : ts.muted}
                        boxShadow={selected ? `inset 0 -2px 0 ${ts.pri}` : undefined}
                        textDecoration="none"
                        whiteSpace="nowrap"
                    >
                        {label}
                        {counts[id] !== undefined && <Muted fontWeight={600}>{counts[id]}</Muted>}
                    </TsLink>
                );
            })}
        </Flex>
    );
}

/** The tabs with how many of each thing there are. */
function CountedTabs({model, subDaos, current}: { model: DaoPageModel; subDaos: Dao[] | undefined; current: DaoTab }) {
    const {asset, view, parent} = model;
    const proposals = useProposalCount(view);

    return (
        <DaoTabs
            denom={asset.denom}
            dao={parent ? view.dao.id : undefined}
            current={current}
            counts={{proposals, ...(parent ? {} : {subdaos: subDaos?.length})}}
        />
    );
}

/** A page without a DAO to show: the way back, a heading and what there is to say. */
function DaoMessage({back, title, children}: { back: { href: string; label: string }; title: string; children?: React.ReactNode }) {
    return (
        <InnerHero
            back={back}
            eyebrow="DAO"
            titleId="dao-title"
            title={<chakra.h1 id="dao-title" m="0" fontSize={{base: "28px", md: "36px"}} lineHeight="1.1" fontWeight={800} overflowWrap="anywhere">{title}</chakra.h1>}
        >
            {children}
        </InnerHero>
    );
}

const PageSkeleton = () => (
    <Flex direction="column" gap="16px" pt={{base: "16px", md: "32px"}} role="status" aria-label="Loading the DAO">
        <Shimmer h="18px" w="160px"/>
        <Shimmer h="44px" w="60%"/>
        <Shimmer h="48px"/>
        <Shimmer h="320px" borderRadius="16px"/>
    </Flex>
);

interface DaoContentProps {
    asset: Asset;
    /** The token's own DAO. */
    root: Dao;
    /** The DAO on the page: `root` or one below it. */
    id: string;
    tab: DaoTab;
    /** The proposal asked for, as the address has it; null for the DAO itself. */
    proposal: string | null;
    /** What the new proposal asked for starts with; null when none is asked for. */
    propose: string | null;
    /** A transaction was sent from this proposal's page: it stays on screen whatever that did to the DAOs. */
    kept: boolean;
    /** `root` was the token's DAO and no longer is. */
    rootLeft: boolean;
    onSend: () => void;
}

function DaoContent({asset, root, id, tab, proposal, propose, kept, rootLeft, onSend}: DaoContentProps) {
    const isRoot = id === root.id;
    const {directSubDaos, view: {chain}} = useDaoReads();
    const {view, isError, reload} = useDaoView(id);
    // Only the DAOs below the token's own belong to its site, and only while each one was created or accepted by
    // the one above: anyone can name a DAO as the admin of theirs.
    const chainRead = !isRoot && view?.controller.ok ? view.controller.value : null;
    const lineage = chainRead && lineageTo(chainRead.path, root.address);
    const {consented, isError: consentUnread, reload: checkAgain} = useLineageConsent(
        lineage ?? undefined,
        {getDaoByAddress: chain.getDaoByAddress, consent: directSubDaos.consent},
    );
    const {subDaos: found, isError: subDaosFailed, reload: reloadSubDaos} = useSubDaos(isRoot || consented ? view?.dao : undefined, directSubDaos);
    // The token's own DAO can always vote; any other admin is read, but only for a DAO that needs it to act.
    const parentId = view && view.dao.admin !== root.address ? view.knownDaos.get(view.dao.admin)?.id : undefined;
    const {view: parentView} = useDaoView(view && hasNoVoters(view.dao) ? parentId : undefined);
    useLiveStaked(asset.denom, useReloadDaos());

    const rootPage = {href: tokenDaoPath(asset.denom), label: root.name};
    const unread = (
        <DaoMessage back={isRoot ? {href: tokenPagePath(asset.denom), label: asset.name} : rootPage} title={isRoot ? root.name : "SubDAO"}>
            <Unread what={isRoot ? `${asset.ticker}'s DAO` : "this DAO"} onRetry={reload}/>
        </DaoMessage>
    );
    const notFound = <DaoMessage back={rootPage} title={`This is not one of ${asset.ticker}'s DAOs`}/>;

    // The token's own DAO was found a moment ago: not finding it now is a failed read.
    if (isError || (isRoot && view === null)) return unread;
    if (view === null) return notFound;
    if (!view) return <PageSkeleton/>;

    const {dao, knownDaos} = view;
    const above = lineage ?? [root.address];
    let left: DaoPageModel["left"];
    if (!isRoot) {
        if (!chainRead && !kept) return unread;
        if (chainRead && (!lineage || consented === false)) {
            if (!kept) return notFound;
            left = {text: `${dao.name} is no longer one of ${asset.ticker}'s DAOs.`, back: rootPage};
        } else if (consented === undefined && !kept) {
            if (!consentUnread) return <PageSkeleton/>;
            return (
                <DaoMessage back={rootPage} title="SubDAO">
                    <Unread verb="check" what={`if this is one of ${asset.ticker}'s DAOs`} onRetry={checkAgain}/>
                </DaoMessage>
            );
        }
    }
    if (rootLeft) left = {text: `${root.name} is no longer ${asset.ticker}'s DAO.`, back: {href: tokenPagePath(asset.denom), label: asset.name}};

    const parentName = dao.admin === root.address ? root.name : knownDaos.get(dao.admin)?.name;
    const parentVotes = dao.admin === root.address || (!!parentView && !hasNoVoters(parentView.dao));
    const model: DaoPageModel = {
        asset,
        view,
        left,
        reload,
        parent: isRoot ? undefined : {
            name: parentName ?? truncateAddress(dao.admin),
            // An admin that could not be looked up has its account's page.
            href: parentName ? tokenDaoPath(asset.denom, {dao: parentId}) : tokenHolderPath(asset.denom, dao.admin),
            proposeHref: parentName && parentVotes ? (propose) => tokenDaoPath(asset.denom, {dao: parentId, propose}) : undefined,
        },
    };
    if (propose !== null) return <NewProposal key={id} model={model} start={propose}/>;
    if (proposal !== null) {
        const proposalId = parseDaoId(proposal);
        return proposalId ? <ProposalView key={proposalId} model={model} id={proposalId} onSend={onSend}/> : <NotThisDaosProposal model={model}/>;
    }

    // Two DAOs can administer each other: the ones above this one are not listed below it again.
    const subDaos = found?.filter((sub) => !above.includes(sub.address));
    const list = {model, subDaos, isError: subDaosFailed, onRetry: () => void reloadSubDaos()};

    return (
        <>
            <DaoHero model={model} tab={tab}/>
            <CountedTabs model={model} subDaos={subDaos} current={tab}/>
            {tab === "overview" && <Overview key={id} {...list}/>}
            {tab === "proposals" && <ProposalsTab key={id} model={model}/>}
            {tab === "treasury" && <TreasuryTab model={model}/>}
            {tab === "subdaos" && <SubDaosTab {...list}/>}
        </>
    );
}

function DaoLoader({asset}: { asset: Asset }) {
    const params = useSearchParams();
    const {tokenDao, reload} = useTokenDao(asset.denom);
    const back = {href: tokenPagePath(asset.denom), label: asset.name};
    // The address a transaction was sent from, with the token's DAO as it was then: a settle can take the
    // DAO away from the token, and must not take its own page off the screen.
    const [sent, setSent] = useState<{ address: string; root: Dao } | null>(null);
    const address = params.toString();
    const kept = sent?.address === address ? sent : null;
    const own = tokenDao?.status === "qualifies" && (!kept || tokenDao.dao.id === kept.root.id) ? tokenDao.dao : undefined;
    const root = own ?? kept?.root;

    if (params.get("create")) return <CreateDao asset={asset} tokenDao={tokenDao} onRetry={reload}/>;
    if (!root) {
        if (!tokenDao) return <PageSkeleton/>;
        if (tokenDao.status === "unknown") {
            return (
                <DaoMessage back={back} title={`${asset.ticker}'s DAO`}>
                    <Unread what={`${asset.ticker}'s DAO`} onRetry={() => void reload()}/>
                </DaoMessage>
            );
        }
        return (
            <DaoMessage back={back} title={`${asset.ticker} has no DAO`}>
                {tokenDao.status === "none" && tokenDao.admin && <AdminOffer asset={asset} admin={tokenDao.admin}/>}
            </DaoMessage>
        );
    }

    const asked = params.get("dao");
    const id = asked ? parseDaoId(asked) : root.id;
    if (!id) {
        return <DaoMessage back={{href: tokenDaoPath(asset.denom), label: root.name}} title={`This is not one of ${asset.ticker}'s DAOs`}/>;
    }
    return (
        <DaoContent
            key={id}
            asset={asset}
            root={root}
            id={id}
            tab={parseDaoTab(params.get("tab"))}
            proposal={params.get("proposal")}
            propose={params.get("propose")}
            kept={kept !== null}
            rootLeft={!own && tokenDao !== undefined && tokenDao.status !== "unknown"}
            onSend={() => setSent({address, root})}
        />
    );
}

function DaoPageContent() {
    const denom = useDenomParam() ?? "";

    return <InnerSite denom={denom} current={DAO_SECTION_ID}>{(asset) => <DaoLoader asset={asset}/>}</InnerSite>;
}

/**
 * `/token/dao?denom=&dao=&tab=&proposal=&propose=`: the token's DAO, one of the DAOs it runs, a proposal of either or a
 * new one, inside the token's site. `&create=new`: where the token's admin gives it a DAO.
 */
export function DaoPage() {
    return (
        <Suspense fallback={<TokenSiteTheme kit={DEFAULT_DENOM_BRANDING}><div/></TokenSiteTheme>}>
            <DaoPageContent/>
        </Suspense>
    );
}
