import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type BigNumber from 'bignumber.js';
import type {DaoCoin, DaoParams, DaoVotingPowerResponse} from '../../types/dao';
import {buildSubmitProposalMsg} from '../../utils/dao/msgs';
import type {ActionContext, ActionDraft} from '../lib/actions/types';
import {loadVotingPower, type DaoView, type DaoViewDeps, type Part} from '../lib/dao-view-loader';
import {composeProposal, type Composition} from '../lib/propose/compose';
import {costRows, summarizeCost, type CostRow, type CostSummary} from '../lib/propose/cost';
import {describeAll} from '../lib/propose/describe';
import {proposerStatus, type ProposerStatus} from '../lib/propose/eligibility';
import {forgetLegacyDraft} from '../lib/propose/pending';
import {
    acceptPrefilledToast, acceptShortcutDraft, prefilledToast, shortcutDraft, shortcutInDraft, type ComposerLink, type Prefill, type Shortcut,
} from '../lib/propose/shortcuts';
import {builtMsgs, newDraftKey, openingDraft, type ActionPick} from '../lib/propose/staged-actions';
import {useAsync} from './useAsync';
import {useProposalSubmit, type ProposalSubmitDeps, type SubmitState} from './useProposalSubmit';

/** What the composer works with; the wallet, the balances, the toasts and the token knowledge are the app's. */
export interface ProposalComposerInput extends Omit<ProposalSubmitDeps, 'daoId'> {
    deps: DaoViewDeps;
    view: DaoView;
    /** What the actions read about the DAO (`useDaoActionContext`); null while the chain's rules are not known. */
    ctx: ActionContext | null;
    wallet: string | null;
    /** The wallet's balance of a token, in base units; null while it is not known. */
    balanceOf: (denom: string) => BigNumber | null;
    /** Every digit of an amount: it is money the user signs for. */
    formatCoin: (coin: DaoCoin) => string;
    /** A line of information for the user (a toast). */
    notify: (text: string) => void;
    /** The shortcut or accept link the page was opened with, until it has filled the form once. */
    link?: ComposerLink | null;
    /** The link has filled the form (or could not): the page forgets it. */
    onLinkUsed?: () => void;
    /** An action whose form is open from the start; read once. */
    pick?: ActionPick | null;
}

/** What the form comes to; needs the chain's rules. */
export interface ComposerCheck {
    params: DaoParams;
    ctx: ActionContext;
    composition: Composition;
    /** What still keeps the proposal from being sent, in one sentence. */
    problem: string | undefined;
    /** Everything is there and can be shown: only the wallet's side is left. */
    ready: boolean;
}

export interface ProposalComposer {
    title: string;
    setTitle: (value: string) => void;
    summary: string;
    setSummary: (value: string) => void;
    expedited: boolean;
    setExpedited: (value: boolean) => void;
    drafts: ActionDraft[];
    setDrafts: (drafts: ActionDraft[]) => void;
    /** The form the list opens with (`pick`), for `useStagedActions`. */
    openingDraft: ActionDraft | null;
    /** Told by the list when a form opens or closes: nothing is sent while one is open. */
    setFormOpen: (open: boolean) => void;
    maxActions: number;
    full: boolean;

    /** The wallet's own members change that is in the list ("Request to join" or "Leave"). */
    applied: Shortcut | null;
    applyShortcut: (shortcut: Shortcut) => void;

    /** Null when the chain's rules could not be read: nothing can be checked. */
    check: ComposerCheck | null;
    /** Whether the wallet may propose; null without a wallet or the chain's rules. */
    status: ProposerStatus | null;
    cost: CostSummary;
    costRows: CostRow[];
    /** The proposals in voting and the most the DAO may have, when they were read. */
    slots: {open: number; max: number} | null;

    state: SubmitState;
    /** Signs and sends the proposal; does nothing while it is not ready. */
    send: () => void;
    checkLanding: () => Promise<void>;
    allowResubmit: () => void;
}

/** What the form opens with: a link's prefill, and which info toast that prefill gets. */
interface Opening {
    draft: Prefill | null;
    prefilled: Shortcut | null;
    accepted: string | null;
}

/**
 * The state of a new proposal, from the first letter to the landed transaction: what is typed, the actions, whether it
 * can be sent and by this wallet, and where the last attempt stands. Nothing is kept on the device but the lock of an
 * unconfirmed transaction (`useProposalSubmit`): leaving the page and coming back starts again.
 */
export function useProposalComposer({
    deps, view, ctx, wallet, balanceOf, formatCoin, notify, link = null, onLinkUsed, pick = null, sign, storage, getTxLanding, fetchTxEvents, onLanded, readTimeoutMs,
}: ProposalComposerInput): ProposalComposer {
    const {dao, openProposals, sources} = view;
    const params = view.params.ok ? view.params.value : null;
    const openCount = openProposals.ok ? openProposals.value.length : null;

    // the form starts blank, or filled in by the link it was opened with ("Request to join", "Leave", "Propose accepting")
    const [opening] = useState<Opening>(() => {
        if (link === null) return {draft: null, prefilled: null, accepted: null};
        // the same rule as the buttons: a DAO that cannot take a proposal now (no voters, full) gets no shortcut
        const blocked = wallet && params ? proposerStatus({dao, params, wallet, power: {ok: false}, openCount, sources}) : null;
        if (link.kind === 'accept') {
            // "Propose accepting" names the nominating DAO; it only picks from the confirmed, not stale nominations
            const draft = acceptShortcutDraft(link.daoId, ctx?.incoming ?? null, newDraftKey, blocked);
            const name = draft ? ctx?.incoming?.find((n) => n.id === link.daoId)?.name ?? null : null;
            return {draft, prefilled: null, accepted: name};
        }
        const prefilled = shortcutDraft(link.shortcut, dao, wallet, newDraftKey, blocked);
        return {draft: prefilled, prefilled: prefilled !== null ? link.shortcut : null, accepted: null};
    });
    const [firstDraft] = useState(() => (pick && ctx ? openingDraft(pick, ctx, newDraftKey) : null));

    const [title, setTitle] = useState(opening.draft?.title ?? '');
    const [summary, setSummary] = useState(opening.draft?.summary ?? '');
    const [expedited, setExpedited] = useState(opening.draft?.expedited ?? false);
    const [drafts, setDrafts] = useState<ActionDraft[]>(opening.draft?.actions ?? []);
    // a form the user has not added yet: its action is not in the proposal, so nothing is sent while it is open
    const [formOpen, setFormOpen] = useState(firstDraft !== null);
    const {state, submit, check: checkLanding, allowResubmit} = useProposalSubmit({sign, daoId: dao.id, storage, getTxLanding, fetchTxEvents, onLanded, readTimeoutMs});

    const power = useAsync<Part<DaoVotingPowerResponse | null>>(
        wallet ? `${dao.id}:${wallet}` : null,
        () => loadVotingPower(deps, dao.id, wallet ?? '').then(
            (value): Part<DaoVotingPowerResponse | null> => ({ok: true, value}),
            (): Part<DaoVotingPowerResponse | null> => ({ok: false}),
        ),
    );

    // what is sent is what is shown: trimmed text, once
    const input = useMemo(() => ({title: title.trim(), summary: summary.trim(), expedited, actions: drafts}), [title, summary, expedited, drafts]);
    const composition = useMemo(() => (ctx ? composeProposal(input, ctx) : null), [input, ctx]);
    const cost = useMemo(() => summarizeCost(dao.config, balanceOf), [dao.config, balanceOf]);
    const status = wallet && params ? proposerStatus({dao, params, wallet, power: power.data ?? {ok: false}, openCount, sources}) : null;

    // a draft an older version of the page saved is never restored: it is deleted
    useEffect(() => {
        forgetLegacyDraft(storage, dao.id);
    }, [storage, dao.id]);

    // the link has done its work: it never fills the form again, after a remount, a reload or a return to the page
    const linked = link !== null;
    useEffect(() => {
        if (linked) onLinkUsed?.();
    }, [linked, onLinkUsed]);

    // a shortcut link that filled the form says so, once per load
    const linkToastShown = useRef(false);
    useEffect(() => {
        if ((opening.prefilled === null && opening.accepted === null) || linkToastShown.current) return;
        linkToastShown.current = true;
        notify(opening.accepted !== null ? acceptPrefilledToast(opening.accepted) : prefilledToast(opening.prefilled!, dao.name));
    }, [opening.prefilled, opening.accepted, dao.name, notify]);

    const maxActions = Number(params?.max_msgs_per_proposal ?? '0');

    // a shortcut button: the wallet's own members change is added, and the title filled in when there is none yet
    const applyShortcut = useCallback((shortcut: Shortcut) => {
        const prefilled = shortcutDraft(shortcut, dao, wallet, newDraftKey, status);
        // never past the most actions a proposal may run
        if (!prefilled || drafts.length + prefilled.actions.length > maxActions) return;
        setDrafts([...drafts, ...prefilled.actions]);
        setTitle((t) => (t.trim() === '' ? prefilled.title : t));
        notify(prefilledToast(shortcut, dao.name));
    }, [dao, wallet, status, maxActions, drafts, notify]);

    let check: ComposerCheck | null = null;
    if (params && ctx && composition) {
        const {unreadable} = describeAll(builtMsgs(composition.actions), dao, formatCoin, ctx.subDaos);
        check = {
            params,
            ctx,
            composition,
            problem: composition.contentError ?? composition.expeditedError ?? composition.actions.find((a) => a.error)?.error
                ?? (unreadable > 0 ? 'Some actions could not be read back: their cards say which. A proposal is only sent when everything it signs can be shown.' : undefined)
                ?? (formOpen ? 'An action is still open: add it to the proposal or cancel it.' : undefined),
            ready: composition.ready && unreadable === 0 && !formOpen,
        };
    }

    return {
        title, setTitle, summary, setSummary, expedited, setExpedited, drafts, setDrafts,
        openingDraft: firstDraft,
        setFormOpen,
        maxActions,
        full: drafts.length >= maxActions,
        applied: shortcutInDraft(drafts, wallet),
        applyShortcut,
        check,
        status,
        cost,
        costRows: costRows(dao.config, formatCoin),
        slots: openCount !== null && params ? {open: openCount, max: Number(params.max_open_proposals)} : null,
        state,
        send: () => {
            if (!wallet || !check?.ready) return;
            void submit(buildSubmitProposalMsg({proposer: wallet, daoId: dao.id, title: input.title, summary: input.summary, msgs: check.composition.msgs, expedited}));
        },
        checkLanding,
        allowResubmit,
    };
}
