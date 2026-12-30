'use client';

import {useCallback, useMemo, useState} from 'react';
import NextLink from 'next/link';
import {useRouter} from 'next/navigation';
import {chakra, Flex} from '@chakra-ui/react';
import {LuArrowLeft} from 'react-icons/lu';
import {useChain} from '@interchain-kit/react';
import {
    getChainName, getDexApp, getTxEvents, getTxLanding, NotFoundCard, PageContainer, PageState, Shimmer, useBalances, useBZETx, useToast, useAsync,
    useProposalComposer, useRelations, loadDaoView, dexSourceHref, browserStorage, proposeBlock, splitStaleNominations, composerLinkOf, withoutComposerLink,
    type SignAndBroadcast, type DaoSearchClient, type NominationChain, type DaoView, type DaoViewDeps, type RelationDeps, type Relations, type ComposerLink,
} from '@bze/bze-ui-kit';
import {useLandedToast} from '@/hooks/useLandedToast';
import {useProposalRedirect} from '@/hooks/useProposalRedirect';
import {liveDaoSearch, liveDaoViewDeps, liveNominationChain, liveRelationDeps} from '@/lib/dao-chain';
import {daoTabHref} from '@/lib/dao-tabs';
import {useCoinFormat} from '@/components/dao/page/use-coin-format';
import {Unsupported} from '@/components/dao/unsupported';
import {ActionsList} from './actions-list';
import {ProposeBlockNotice} from './propose-block-notice';
import {DaoSearchProvider} from './nominee-field';
import {useActionContext} from './use-action-context';
import {Basics} from './basics';
import {SizeMeter} from './review';
import {ShortcutApplied, ShortcutsBar} from './shortcuts-bar';
import {SubmitArea} from './submit-area';

interface ComposerProps {
    deps: DaoViewDeps;
    view: DaoView;
    relations: Relations;
    wallet: string | null;
    sign: SignAndBroadcast;
    /** The shortcut or accept link the page was opened with, until it has filled the form once. */
    link: ComposerLink | null;
    /** The link has filled the form (or could not): the page forgets it and drops it from the URL. */
    onLinkUsed: () => void;
}

const Composer = ({deps, view, relations, wallet, sign, link, onLinkUsed}: ComposerProps) => {
    const {dao, sources} = view;
    const router = useRouter();
    const coins = useCoinFormat();
    const {toast} = useToast();
    const landedToast = useLandedToast();
    const {getBalanceByDenom, isLoading: balancesLoading} = useBalances();
    const storage = useMemo(() => browserStorage(), []);

    // a stale nomination is never offered to the actions (picker, accept form, accept link): the picker only shows it greyed out
    const {relations: usable, stale} = useMemo(() => splitStaleNominations(relations), [relations]);
    const ctx = useActionContext(view, usable);

    const balanceOf = useCallback((denom: string) => (balancesLoading ? null : getBalanceByDenom(denom).amount), [balancesLoading, getBalanceByDenom]);
    const composer = useProposalComposer({
        deps, view, ctx, wallet, sign, storage, balanceOf, link, onLinkUsed,
        getTxLanding,
        fetchTxEvents: getTxEvents,
        onLanded: landedToast,
        formatCoin: coins.exact,
        notify: toast.info,
    });
    const {check, status, applied, cost, state} = composer;

    useProposalRedirect(state, router.push);

    if (!check) {
        return <PageState kind="error" title="The rules of the chain did not load" description="The proposal limits could not be read, so a proposal cannot be checked." />;
    }

    const {params, composition} = check;
    const firstSource = sources.ok ? sources.value[0] : undefined;
    const stakeHref = firstSource ? dexSourceHref(getDexApp().href, firstSource) : null;
    const stakeTicker = firstSource ? coins.ticker(firstSource.stakingDenom) : null;
    // a wallet that certainly cannot propose (e.g. opened by link) is told so at the top, not only under the form
    const block = proposeBlock(status, stakeTicker);

    return (
        <Flex wrap="wrap" gap="24px" align="flex-start" data-testid="composer">
            <Flex flex="999 1 560px" minW="0" direction="column" gap="20px">
                {block && <ProposeBlockNotice block={block} />}
                <ShortcutsBar dao={dao} wallet={wallet} status={status} applied={applied} full={composer.full} onApply={composer.applyShortcut} />
                <chakra.section
                    aria-label="The proposal"
                    bg="hg.card"
                    borderWidth="1px"
                    borderColor="hg.hairline"
                    borderRadius="20px"
                    boxShadow="hg.card"
                    p={{base: '16px', md: '28px'}}
                    display="flex"
                    flexDirection="column"
                    gap="22px"
                    minW="0"
                    data-testid="proposal-card"
                >
                    {applied !== null && <ShortcutApplied shortcut={applied} daoName={dao.name} />}
                    <Basics
                        dao={dao} params={params} title={composer.title} summary={composer.summary} expedited={composer.expedited}
                        onTitle={composer.setTitle} onSummary={composer.setSummary} onExpedited={composer.setExpedited}
                    />
                    <Flex direction="column" gap="12px" minW="0">
                        <ActionsList
                            staged
                            wallet={wallet}
                            drafts={composer.drafts}
                            composed={composition.actions}
                            ctx={check.ctx}
                            maxActions={composer.maxActions}
                            formatCoin={coins.exact}
                            onChange={composer.setDrafts}
                            staleNominations={stale}
                            onEditing={composer.setFormOpen}
                        />
                        <SizeMeter size={composition.size} max={composition.maxBytes} count={composer.drafts.length} maxActions={composer.maxActions} />
                    </Flex>
                </chakra.section>
            </Flex>
            <Flex as="aside" flex="1 1 340px" minW="0" direction="column" gap="20px" data-testid="composer-aside">
                <SubmitArea
                    dao={dao}
                    wallet={wallet}
                    status={status}
                    ready={check.ready}
                    short={cost.short}
                    problem={check.problem}
                    state={state}
                    rows={composer.costRows}
                    requirements={cost.requirements}
                    balancesKnown={!balancesLoading && !!wallet}
                    formatCoin={coins.exact}
                    slots={composer.slots}
                    stakeHref={stakeHref}
                    stakeTicker={stakeTicker}
                    onSubmit={composer.send}
                    onCheck={composer.checkLanding}
                    onAllowResubmit={composer.allowResubmit}
                />
            </Flex>
        </Flex>
    );
};

/** `/dao/[id]/propose`: write a proposal to a DAO and submit it. */
export const ProposePage = ({id, deps = liveDaoViewDeps, relationDeps = liveRelationDeps, nominationChain = liveNominationChain, daoSearch = liveDaoSearch}: {
    id: string;
    deps?: DaoViewDeps;
    relationDeps?: RelationDeps;
    /** The chain reads of the stale check, run on each nomination before the composer offers to accept it. */
    nominationChain?: NominationChain;
    /** The nominee field's DAO name search; null leaves it paste only. */
    daoSearch?: DaoSearchClient | null;
}) => {
    const {address} = useChain(getChainName());
    const {tx} = useBZETx();
    const [reload, setReload] = useState(0);
    const result = useAsync(`${id}:${reload}`, () => loadDaoView(deps, id));
    const data = result.data;
    // what the actions need to know about the DAO's relations is read before the composer opens: an accept link is checked against it once
    const dao = data?.state === 'ok' ? data.view.dao : null;
    const relations = useRelations(relationDeps, `${id}:${reload}`, dao, nominationChain);
    // the link is read from the URL until it has filled the form once, then forgotten: clearing the form keeps it clear.
    // It is read on render, not at mount: after a client-side navigation the new URL is only in place once that commits.
    const [linkUsed, setLinkUsed] = useState(false);
    const link: ComposerLink | null = linkUsed || typeof window === 'undefined' ? null : composerLinkOf(window.location.search);
    const onLinkUsed = useCallback(() => {
        setLinkUsed(true);
        // the History API keeps Next's router in step without a navigation, so the form is not reloaded; the state
        // must be null (Next skips a call that carries its own state)
        window.history.replaceState(null, '', `${window.location.pathname}${withoutComposerLink(window.location.search)}${window.location.hash}`);
    }, []);
    // a shortcut link (join / leave / accept) waits for a wallet: it prepares a proposal that wallet submits
    const waitingForWallet = !address && link !== null;

    return (
        <DaoSearchProvider value={daoSearch}>
        <PageContainer pt={{base: '20px', md: '28px'}} pb={{base: '40px', md: '64px'}}>
            <Flex direction="column" gap="24px">
                {/* the proposal page's top: back to the DAO's Proposals tab, then the title; no breadcrumb */}
                <chakra.section display="flex" flexDirection="column" gap="16px" minW="0" data-testid="propose-top">
                    {dao && (
                        <chakra.a asChild alignSelf="flex-start" display="inline-flex" alignItems="center" gap="6px" fontSize="14px" fontWeight="500" color="fg.muted" _hover={{color: 'hg.link'}} overflowWrap="anywhere">
                            <NextLink href={daoTabHref(dao.id, 'proposals')} data-testid="propose-back"><LuArrowLeft size={14} aria-hidden />{`${dao.name} · proposals`}</NextLink>
                        </chakra.a>
                    )}
                    <chakra.h1 m="0" fontSize={{base: '28px', md: '36px'}} lineHeight="1.15" fontWeight="800" letterSpacing="-0.02em" data-testid="propose-title">New proposal</chakra.h1>
                </chakra.section>
                {(result.loading || (dao !== null && relations.loading)) && (
                    <Flex wrap="wrap" gap="24px" align="flex-start" aria-hidden data-testid="propose-loading">
                        <Shimmer flex="999 1 560px" minW="0" h="520px" borderRadius="20px" />
                        <Shimmer flex="1 1 340px" minW="0" h="360px" borderRadius="20px" />
                    </Flex>
                )}
                {!result.loading && !!result.error && (
                    <PageState
                        kind="error"
                        title="This DAO did not load"
                        description="The chain did not answer."
                        action={<chakra.button type="button" color="hg.link" fontWeight="600" cursor="pointer" onClick={() => setReload((n) => n + 1)}>Try again</chakra.button>}
                    />
                )}
                {data?.state === 'unsupported' && <Unsupported />}
                {data?.state === 'not-found' && (
                    <NotFoundCard
                        title="DAO not found"
                        description="We couldn't find one for this link. It may be on mainnet or testnet only."
                        actionLabel="All DAOs"
                        href="/"
                        linkAs={NextLink}
                    />
                )}
                {data?.state === 'ok' && !relations.loading && (waitingForWallet
                    ? <div data-testid="shortcut-needs-wallet"><PageState kind="empty" title="Connect your wallet" description="Connect your wallet to open the proposal this link prepares for you." /></div>
                    : <Composer deps={deps} view={data.view} relations={relations.relations} wallet={address ?? null} sign={tx} link={link} onLinkUsed={onLinkUsed} />)}
            </Flex>
        </PageContainer>
        </DaoSearchProvider>
    );
};
