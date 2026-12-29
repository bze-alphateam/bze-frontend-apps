'use client';

import React, {useCallback, useEffect, useMemo, useState} from "react";
import {useRouter} from "next/navigation";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuArrowLeft} from "react-icons/lu";
import {
    browserStorage, type Relations, showLandedToast, sizeLine, splitStaleNominations, TOKEN_BRAND_KIT_ID, useAssets, useBalances, useDaoActionContext, useProposalComposer,
    useRelations, useSDKTx, useStagedActions, useToast,
} from "@bze/bze-ui-kit";

import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";
import {useConnectedWallet} from "@/hooks/token-site/useConnectedWallet";
import {useDaoReads, useReloadAfterProposalTx} from "@/hooks/token-site/useDaoReads";
import {tokenDaoPath, tokenSectionPath} from "@/lib/token-activity/routes";
import {EMPTY_START, parseProposeStart} from "@/lib/token-site/propose-start";

import {InnerHero} from "../../activity/inner-site";
import {Shimmer} from "../../activity/parts";
import {TsCard, TsDialog, ts} from "../../kit";
import {DaoCard, Muted, TextButton, Unread} from "../bits";
import type {DaoPageModel} from "../types";
import {ActionEditor} from "./action-form";
import {ActionList} from "./action-list";
import type {WordsInput} from "./action-words";
import {Basics} from "./basics";
import {BrandKitModeButton, BrandKitPreview} from "./brand-kit-form";
import {ComposerDialogs, LOST, Question} from "./dialogs";
import {SubmitCard} from "./submit-card";

const titleStyle = {
    m: "0", fontSize: {base: "28px", md: "36px"}, lineHeight: "1.1", fontWeight: 800, letterSpacing: "-0.02em", overflowWrap: "anywhere",
} as const;
const heroSpace = {pt: {base: "16px", md: "32px"}, pb: {base: "20px", md: "28px"}} as const;

/** The form and what goes beside it; one column on a phone. */
const Columns = ({main, aside}: { main: React.ReactNode; aside: React.ReactNode }) => (
    <Flex wrap="wrap" align="flex-start" gap={{base: "16px", md: "20px"}}>
        <Box flex="999 1 560px" minW="0" maxW="100%">{main}</Box>
        <Box as="aside" flex="1 1 340px" minW="0" maxW="100%">{aside}</Box>
    </Flex>
);

const backTo = ({asset, parent, view: {dao}}: DaoPageModel) => ({
    href: tokenDaoPath(asset.denom, {dao: parent && dao.id, tab: "proposals"}),
    label: `${dao.name} · proposals`,
});

function Hero({model}: { model: DaoPageModel }) {
    return (
        <InnerHero
            back={backTo(model)}
            eyebrow="DAO"
            titleId="new-proposal-title"
            title={<chakra.h1 id="new-proposal-title" {...titleStyle}>New proposal</chakra.h1>}
            {...heroSpace}
        />
    );
}

type Staged = ReturnType<typeof useStagedActions>;

interface BrandKitPageProps {
    staged: Staged;
    editor: NonNullable<Staged["editor"]>;
    place: NonNullable<Staged["place"]>;
    words: WordsInput;
}

/** The brand kit's form has the page to itself: the proposal waits behind it, as it was. */
function BrandKitPage({staged, editor, place, words}: BrandKitPageProps) {
    const [opened] = useState(editor.draft);
    const [asking, setAsking] = useState(false);
    const {fields} = editor.draft;
    const leave = () => (editor.draft === opened ? staged.cancel() : setAsking(true));

    return (
        <>
            <Flex as="section" aria-labelledby="brand-kit-title" direction="column" gap="12px" {...heroSpace}>
                <TextButton alignSelf="flex-start" color={ts.muted} onClick={leave}><LuArrowLeft size={14} aria-hidden="true"/>New proposal</TextButton>
                <chakra.span fontSize="12px" letterSpacing="0.14em" textTransform="uppercase" fontWeight={700} color={ts.pri}>Add an action</chakra.span>
                <chakra.h1 id="brand-kit-title" {...titleStyle}>Brand kit</chakra.h1>
            </Flex>
            <Columns
                main={(
                    <DaoCard
                        title={fields.mode === "remove" ? "Remove brand kit" : "Edit brand kit"}
                        p={{base: "16px", md: "28px"}}
                        gap="22px"
                        aside={<BrandKitModeButton fields={fields} ctx={place.ctx} onChange={(next) => staged.changeDraft({...editor.draft, fields: next})}/>}
                    >
                        <ActionEditor staged={staged} editor={editor} place={place} words={words} addLabel="Add to proposal" onPage/>
                    </DaoCard>
                )}
                aside={fields.mode !== "remove" && <DaoCard title="Preview"><BrandKitPreview fields={fields} ctx={place.ctx}/></DaoCard>}
            />
            <TsDialog open={asking} title="Discard this action?" onClose={() => setAsking(false)}>
                <Box><Question text={LOST} no="Keep editing" yes="Discard" onNo={() => setAsking(false)} onYes={staged.cancel}/></Box>
            </TsDialog>
        </>
    );
}

function Composer({model, relations, start}: { model: DaoPageModel; relations: Relations; start: string }) {
    const {asset, parent, view} = model;
    const {dao, sources} = view;
    const router = useRouter();
    const reads = useDaoReads();
    const coins = useCoinFormat();
    const {assets, getAsset} = useAssets();
    const {getBalanceByDenom, isLoading: balancesLoading} = useBalances();
    const {wallet, connect} = useConnectedWallet();
    const {tx} = useSDKTx();
    const {toast} = useToast();
    const reloadDaos = useReloadAfterProposalTx(asset.denom);
    const [storage] = useState(browserStorage);

    const {relations: usable, stale} = useMemo(() => {
        const split = splitStaleNominations(relations);
        // The token of this site comes first, wherever a token is chosen.
        const {tokens} = split.relations;
        const sorted = tokens && [...tokens].sort((a, b) => Number(b.denom === asset.denom) - Number(a.denom === asset.denom));
        return {...split, relations: {...split.relations, tokens: sorted}};
    }, [relations, asset.denom]);
    const ctx = useDaoActionContext(view, usable, {assets, getAsset, ticker: coins.ticker});
    const [{pick, inner}, setStart] = useState(() => parseProposeStart(start, relations.subDaos));

    const composer = useProposalComposer({
        deps: reads.view,
        view,
        ctx,
        wallet: wallet ?? null,
        balanceOf: useCallback((denom: string) => (balancesLoading ? null : getBalanceByDenom(denom).amount), [balancesLoading, getBalanceByDenom]),
        formatCoin: coins.exact,
        notify: toast.info,
        pick,
        sign: tx,
        storage,
        getTxLanding: reads.transactions.landing,
        fetchTxEvents: reads.transactions.events,
        onLanded: (hash) => showLandedToast(toast, hash),
    });
    const {check, state, setFormOpen} = composer;

    // The form that was asked for is open: the address no longer asks, so a reload starts empty.
    const own = parent && dao.id;
    useEffect(() => {
        if (start !== EMPTY_START) window.history.replaceState(null, "", tokenDaoPath(asset.denom, {dao: own, propose: EMPTY_START}));
    }, [start, asset.denom, own]);

    const created = state.phase === "done" ? state.proposalId : null;
    const landed = state.phase === "done";
    useEffect(() => {
        if (!landed) return;
        void reloadDaos();
        if (created) router.push(tokenDaoPath(asset.denom, {dao: own, proposal: created}));
    }, [landed, created, asset.denom, own, reloadDaos, router]);

    if (!check || !ctx) {
        return (
            <>
                <Hero model={model}/>
                <Unread what="the limits of a proposal" onRetry={model.reload}/>
            </>
        );
    }
    return (
        <Form
            {...{model, composer, check, ctx, stale, inner}}
            words={{denom: asset.denom, formatCoin: coins.exact}}
            onEditing={(open) => {
                setFormOpen(open);
                if (!open) setStart({pick: null, inner: null});
            }}
            submit={(
                <SubmitCard
                    denom={asset.denom}
                    dao={dao}
                    composer={composer}
                    wallet={wallet}
                    onConnect={connect}
                    formatCoin={coins.exact}
                    stake={stakeOf((sources.ok ? sources.value[0]?.stakingDenom : undefined) ?? (parent ? undefined : asset.denom), asset.denom, coins.ticker)}
                    proposalsHref={backTo(model).href}
                />
            )}
        />
    );
}

const stakeOf = (stakingDenom: string | undefined, siteDenom: string, ticker: (denom: string) => string) => (stakingDenom ? {
    ticker: ticker(stakingDenom),
    href: stakingDenom === siteDenom ? tokenSectionPath(siteDenom, "stake") : undefined,
} : null);

interface FormProps {
    model: DaoPageModel;
    composer: ReturnType<typeof useProposalComposer>;
    check: NonNullable<ReturnType<typeof useProposalComposer>["check"]>;
    ctx: NonNullable<ReturnType<typeof useDaoActionContext>>;
    stale: ReturnType<typeof splitStaleNominations>["stale"];
    inner: string | null;
    words: WordsInput;
    onEditing: (open: boolean) => void;
    submit: React.ReactNode;
}

/** The proposal being written, and beside it what sending it takes. */
function Form({model, composer, check: {params, composition}, ctx, stale, inner, words, onEditing, submit}: FormProps) {
    const {drafts, setDrafts, maxActions, openingDraft} = composer;
    const staged = useStagedActions({drafts, composed: composition.actions, ctx, maxActions, onChange: setDrafts, onEditing, initialDraft: openingDraft});
    const {editor, place} = staged;
    const size = sizeLine(composition.size, composition.maxBytes, drafts.length, maxActions);

    if (editor && place && editor.draft.type === TOKEN_BRAND_KIT_ID) {
        return <BrandKitPage key={editor.draft.key} staged={staged} editor={editor} place={place} words={words}/>;
    }
    return (
        <>
            <Hero model={model}/>
            <Columns
                main={(
                    <TsCard as="section" aria-label="The proposal" p={{base: "16px", md: "28px"}} display="flex" flexDirection="column" gap="22px">
                        <Basics {...composer} dao={model.view.dao} params={params}/>
                        <Flex as="section" aria-labelledby="actions-title" direction="column" gap="12px" pt="20px" borderTopWidth="1px" borderTopStyle="solid" borderTopColor={ts.border}>
                            <Flex align="center" justify="space-between" gap="16px">
                                <chakra.h2 id="actions-title" m="0" fontSize="18px" fontWeight={700}>Actions</chakra.h2>
                                {drafts.length > 0 && <TextButton onClick={staged.clearAll}>Clear all</TextButton>}
                            </Flex>
                            {drafts.length === 0 && <Muted>No actions: if it passes, nothing runs. Add an action to make it do something.</Muted>}
                            <ActionList drafts={drafts} staged={staged} words={words}/>
                            {staged.full && <Muted>{`A proposal can run at most ${maxActions} actions.`}</Muted>}
                            {size.text && <Muted role="status" color={size.level === "over" ? ts.danger : "hg.warning.text"}>{size.text}</Muted>}
                        </Flex>
                    </TsCard>
                )}
                aside={submit}
            />
            <ComposerDialogs staged={staged} words={words} stale={stale} inner={inner}/>
        </>
    );
}

/** `/token/dao?denom=&dao=&propose=`: a new proposal of the DAO on the page. */
export function NewProposal({model, start}: { model: DaoPageModel; start: string }) {
    const {dao} = model.view;
    const {relations: deps, nominations} = useDaoReads();
    const {relations, loading} = useRelations(deps, dao.id, dao, nominations);

    if (loading) {
        return (
            <>
                <Hero model={model}/>
                <Box role="status" aria-label="Loading the actions"><Columns main={<Shimmer h="480px" borderRadius="16px"/>} aside={<Shimmer h="320px" borderRadius="16px"/>}/></Box>
            </>
        );
    }
    return <Composer model={model} relations={relations} start={start}/>;
}
