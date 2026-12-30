'use client';

import React, {useCallback, useEffect, useState} from "react";
import {
    type Asset, clearPendingAt, type CreateDaoContext, type CreateDaoDraft, type CreateDaoTx, type Dao, daoCreationFeeText, daoSupplyOf,
    getChainNativeAssetDenom, initialDraft, loadPendingAt, savePendingAt, type TokenDao, type TokenDaoCreateBlocker, tokenDaoCreateBlocker, type TokenDaoSetup, tokenDaoTxKey, useAssets, useSDKTx, withPresetDeposit,
} from "@bze/bze-ui-kit";

import {tokenPagePath} from "@/hooks/useNavigation";
import {useConnectedWallet} from "@/hooks/token-site/useConnectedWallet";
import {useDaoReads, useTokenDaoSetup} from "@/hooks/token-site/useDaoReads";
import {tokenDaoPath, tokenSectionPath} from "@/lib/token-activity/routes";
import {type CreateStep, longEnough, startingVoters} from "@/lib/token-site/create-dao";

import {Shimmer} from "../../activity/parts";
import {TsButton, TsDialog, TsLinkButton} from "../../kit";
import {TextButton, Unread} from "../bits";
import {Question} from "../composer/dialogs";
import {Panel, TxLink} from "../proposal/tx-panel";
import {HandOverPage} from "./hand-over";
import {CreateHero, StateCard} from "./parts";
import {CreateWizard} from "./wizard";

const Loading = ({asset}: { asset: Asset }) => (
    <>
        <CreateHero asset={asset}/>
        <div role="status" aria-label="Loading"><Shimmer h="360px" borderRadius="16px"/></div>
    </>
);

/** The page with one thing to say instead of the steps. */
const Message = ({asset, children}: { asset: Asset; children: React.ReactNode }) => (
    <>
        <CreateHero asset={asset}/>
        {children}
    </>
);

const BackButton = ({asset}: { asset: Asset }) => <TsLinkButton variant="ghost" href={tokenPagePath(asset.denom)}>{`Back to ${asset.ticker}`}</TsLinkButton>;

/** Marks a remembered transaction the chain confirmed: the DAO exists, it only has to be read. */
const CONFIRMED = "confirmed";

/** Why nothing was sent, for the moment the page itself still shows the form. */
const BLOCKED: Record<TokenDaoCreateBlocker, string> = {
    "not-admin": "This wallet is no longer the token's admin.",
    exists: "The token's DAO was already created. Try again in a moment.",
    unread: "The DAO could not be checked. Try again in a moment.",
};

interface AdminCreateProps {
    asset: Asset;
    /** The token's admin. */
    wallet: string;
    onFinished: (dao: Dao) => void;
    /** The wallet turned out not to be the admin any more: reads the token's DAO again. */
    onAdminChanged: () => Promise<void>;
}

/** What the token's admin does next: create the DAO, make the one it created the token's admin, or first get the token staked. */
function AdminCreate({asset, wallet, onFinished, onAdminChanged}: AdminCreateProps) {
    const {setup: deps, setupStorage: storage} = useDaoReads();
    const {setup, isError, isFetching, reload} = useTokenDaoSetup(asset.denom, wallet);
    const {getAsset, denomTicker, denomDecimals} = useAssets();
    const {tx} = useSDKTx();
    const {denom, ticker} = asset;
    // Kept here, so a transaction that turns out refused leads back to the form as it was.
    const [saved, setSaved] = useState<CreateDaoDraft | null>(null);
    const [step, setStep] = useState<CreateStep>("name");
    const [sending, setSending] = useState(false);
    const [attempt, setAttempt] = useState(0);
    // The transaction the question "Create it again?" is about.
    const [asking, setAsking] = useState<string | null>(null);
    const key = tokenDaoTxKey(denom, wallet);
    // The chain took the last transaction, whatever the node that is read from says yet.
    const isConfirmed = () => loadPendingAt(storage, key)?.kind === CONFIRMED;
    const [confirmed, setConfirmed] = useState(isConfirmed);
    // Said by the wallet in this very page: the form is over, whatever is read next.
    const [created, setCreated] = useState(false);

    // A refusal is said once: the next visit starts afresh.
    const refusedHash = setup?.refusedHash ?? null;
    useEffect(() => {
        if (refusedHash && loadPendingAt(storage, key)?.hash === refusedHash) clearPendingAt(storage, key);
    }, [refusedHash, storage, key]);

    const sign = useCallback<CreateDaoTx>((msgs, options) => tx(msgs, {
        ...options,
        onBroadcast: (hash) => {
            savePendingAt(storage, key, hash);
            options?.onBroadcast?.(hash);
        },
    }), [tx, storage, key]);

    if (setup?.unfinished) {
        const {params, unfinished} = setup;
        const fee = params.dao_creation_fee;
        const {amount} = daoCreationFeeText({
            fee, destination: params.dao_creation_fee_destination, txFeeDenom: fee.denom, decimalsOf: denomDecimals, tickerOf: denomTicker,
        });
        return <HandOverPage key={unfinished.id} asset={asset} wallet={wallet} dao={unfinished} fee={/[1-9]/.test(fee.amount) ? amount : "No creation fee"} onFinished={onFinished}/>;
    }
    if (!sending && (created || (confirmed && (isError || setup?.pendingHash)))) {
        return (
            <Message asset={asset}>
                <StateCard title="The DAO was created" text="It could not be read yet. Try again in a moment.">
                    <TsButton disabled={isFetching} onClick={() => void reload()}>Retry</TsButton>
                </StateCard>
            </Message>
        );
    }
    if (isError && !sending) {
        return <Message asset={asset}><Unread what={`${ticker}'s DAO`} onRetry={() => void reload()}/></Message>;
    }
    if (!setup) return <Loading asset={asset}/>;
    if (setup.pendingHash && !sending) {
        const allowAgain = () => {
            setAsking(null);
            // Another tab may have seen it land in the meantime, or sent another one.
            if (isConfirmed()) setConfirmed(true);
            else if (loadPendingAt(storage, key)?.hash === asking) clearPendingAt(storage, key);
            void reload();
        };
        return (
            <Message asset={asset}>
                <Panel tone="warning" title="Taking longer than usual" testId="create-unconfirmed">
                    <span>{"The DAO may still be created, so don't send it again yet."}</span>
                    <TxLink denom={denom} hash={setup.pendingHash}/>
                    <TextButton disabled={isFetching} onClick={() => void reload()}>{isFetching ? "Checking…" : "Check again"}</TextButton>
                    <TextButton textAlign="left" disabled={isFetching} onClick={() => setAsking(setup.pendingHash)}>I checked: it did not land, let me create it again</TextButton>
                </Panel>
                <TsDialog open={asking !== null} title="Create it again?" onClose={() => setAsking(null)}>
                    <div><Question text="If the first one landed, you pay the creation fee twice." no="Keep waiting" yes="Create again" onNo={() => setAsking(null)} onYes={allowAgain}/></div>
                </TsDialog>
            </Message>
        );
    }

    const voters = startingVoters(denom, setup);
    if (!sending && !voters.hasSources) {
        return (
            <Message asset={asset}>
                <StateCard title={`${ticker} can't vote yet`} text={`It needs a holders pool or program with an unlock time of ${longEnough(setup.params.min_electorate_lock_days)}.`}>
                    <TsLinkButton variant="ghost" href={tokenSectionPath(denom, "stake")}>Go to Stake</TsLinkButton>
                </StateCard>
            </Message>
        );
    }
    if (!sending && !voters.live) {
        return (
            <Message asset={asset}>
                <StateCard title={`Nobody stakes ${ticker} yet`} text={`Someone has to stake ${ticker} before a DAO can start.`}>
                    <TsLinkButton href={tokenSectionPath(denom, "stake")}>{`Stake ${ticker}`}</TsLinkButton>
                </StateCard>
            </Message>
        );
    }

    const beforeSend = async (): Promise<string | null> => {
        const blocker = await tokenDaoCreateBlocker({denom, wallet, sentHash: () => loadPendingAt(storage, key)?.hash ?? null}, deps);
        if (!blocker) return null;
        if (isConfirmed()) setConfirmed(true);
        // The page then shows what is there instead of the form.
        await (blocker === "not-admin" ? onAdminChanged() : reload());
        return BLOCKED[blocker];
    };
    const ctx: CreateDaoContext = {
        creator: wallet, params: setup.params, sources: setup.sources, lockedStakingDenom: denom, nativeDenom: getChainNativeAssetDenom(),
        decimalsOf: denomDecimals, tickerOf: denomTicker, supplyOf: daoSupplyOf(getAsset),
    };
    return (
        <CreateWizard
            key={attempt}
            asset={asset}
            ctx={ctx}
            draft={draftOf(saved, voters.electorate, ctx, setup, denom)}
            onDraft={setSaved}
            step={step}
            onStep={setStep}
            sign={sign}
            refused={refusedHash !== null && !isFetching}
            beforeSend={beforeSend}
            checking={isFetching || isError}
            onSending={() => setSending(true)}
            onSent={async (status) => {
                const landed = status === "created" || status === "unread";
                const hash = loadPendingAt(storage, key)?.hash;
                setConfirmed(landed);
                setCreated(landed);
                if (landed && hash) savePendingAt(storage, key, hash, CONFIRMED);
                // What the transaction came to is read from the chain, whatever the wallet answered.
                await reload();
                // An unconfirmed one keeps its form locked: should it turn out refused, the next one starts afresh.
                if (status === "pending") setAttempt((n) => n + 1);
                setSending(false);
            }}
        />
    );
}

/** The form as it stands: what was filled in, or the start of a self-owned DAO of the token's stakers. */
function draftOf(saved: CreateDaoDraft | null, electorate: CreateDaoDraft["electorate"], ctx: CreateDaoContext, {sources}: TokenDaoSetup, denom: string): CreateDaoDraft {
    const draft = saved ?? initialDraft({creator: ctx.creator, preset: {type: "DAO_TYPE_STAKE", electorate, stakingDenom: denom}, locked: {type: true, stakingDenom: denom}, ctx});
    const has = (kind: "sr" | "dr", id: string) => sources.some((source) => source.kind === kind && source.id === id);
    const {sr_ids, dr_denom} = draft.electorate;
    // A program that ended since it was picked can't vote any more.
    const picked = {sr_ids: sr_ids.filter((id) => has("sr", id)), dr_denom: has("dr", dr_denom) ? dr_denom : ""};
    // The suggested deposit follows the token's supply, which may load later.
    return withPresetDeposit({...draft, electorate: picked}, denom, ctx.supplyOf);
}

/** Why there is nothing to do here for this visitor. */
function NotHere({asset, tokenDao}: { asset: Asset; tokenDao: Exclude<TokenDao, { status: "unknown" }> }) {
    const {ticker, denom} = asset;
    if (tokenDao.status === "qualifies") {
        return (
            <StateCard title={`${ticker} already has a DAO`} text={tokenDao.dao.name}>
                <TsLinkButton variant="ghost" href={tokenDaoPath(denom)}>Open the DAO</TsLinkButton>
            </StateCard>
        );
    }
    const [title, text] = tokenDao.status === "admin-dao-other-voters"
        ? [`${tokenDao.dao.name} runs ${ticker}`, `Only ${ticker}'s admin can create its DAO.`]
        : tokenDao.reason === "not-a-dao"
            ? [`Only ${ticker}'s admin can do this`, `Connect the wallet that runs ${ticker}.`]
            : tokenDao.reason === "unsupported"
                ? ["DAOs aren't available yet", "This network doesn't run them."]
                : [`${ticker} can't have a DAO`, "It has no admin to hand over."];
    return <StateCard title={title} text={text}><BackButton asset={asset}/></StateCard>;
}

interface CreateDaoProps {
    asset: Asset;
    /** From `useTokenDao`; undefined while it loads. */
    tokenDao: TokenDao | undefined;
    /** Reads the token's DAO again. */
    onRetry: () => Promise<void>;
}

/**
 * `/token/dao?denom=&create=new`: the token's admin gives it a DAO its stakers vote in. Two transactions: the DAO is
 * created, then it is made the token's admin. In between the page opens on the second one.
 */
export function CreateDao({asset, tokenDao, onRetry}: CreateDaoProps) {
    const {wallet} = useConnectedWallet();
    // The token's DAO is read again once it is done, and this page must not turn into "already has a DAO".
    const [finished, setFinished] = useState<Dao | null>(null);
    // A later read of the admin that fails doesn't take the form away from the wallet that was it.
    const [admitted, setAdmitted] = useState<string | null>(null);
    const isAdmin = Boolean(wallet) && tokenDao?.status === "none" && tokenDao.admin === wallet;
    if (isAdmin && wallet && admitted !== wallet) setAdmitted(wallet);

    if (finished) {
        return (
            <Message asset={asset}>
                <StateCard done title={`${finished.name} runs ${asset.ticker}`} text={`It is on ${asset.ticker}'s page now, for everyone.`}>
                    <TsLinkButton href={tokenDaoPath(asset.denom)}>Open the DAO</TsLinkButton>
                    <TsLinkButton variant="ghost" href={tokenDaoPath(asset.denom, {propose: "new"})}>New proposal</TsLinkButton>
                </StateCard>
            </Message>
        );
    }
    const unread = !tokenDao || tokenDao.status === "unknown";
    if (wallet && (isAdmin || (unread && admitted === wallet))) return <AdminCreate key={wallet} asset={asset} wallet={wallet} onFinished={setFinished} onAdminChanged={onRetry}/>;
    if (!tokenDao) return <Loading asset={asset}/>;
    return (
        <Message asset={asset}>
            {tokenDao.status === "unknown" ? <Unread what={`${asset.ticker}'s DAO`} onRetry={() => void onRetry()}/> : <NotHere asset={asset} tokenDao={tokenDao}/>}
        </Message>
    );
}
