import {useState} from 'react';
import type {EncodeObject} from '@bze/bzejs/types';
import {getTxLanding, type TxLanding} from '../../query/dao_sources';
import {buildCancelDaoProposalMsg, buildCleanupDaoProposalMsg, buildDaoVoteMsg, buildSettleDaoProposalMsg} from '../../utils/dao/msgs';
import {sendDaoTx, type SignAndSend} from '../lib/dao-tx';
import {showLandedToast, type LandedToaster} from '../lib/landed-toast';
import {blockedReason, proposalActions, type GasState, type MyVoteState, type ProposalActionsView, type VoteChoice} from '../lib/proposal-actions';
import type {MyVote, ProposalDeps, ProposalPageData} from '../lib/proposal-loader';
import type {ProposalModel} from '../lib/proposal-model';
import {statusLabel} from '../lib/proposal-status';
import {plainSuccess} from '../lib/tx-result';
import {useActionFlow, type ActionFlow, type ActionKind, type FlowState} from './useActionFlow';
import type {AsyncValue} from './useAsync';

/** The dialog that is open: the vote (with the option picked on the page), vote and settle, settle / retry / mark expired, cancel, clean up. */
export type ProposalDialog =
    | {kind: 'vote'; option: VoteChoice | null}
    | {kind: 'vote-settle'}
    | {kind: 'settle'}
    | {kind: 'cancel'}
    | {kind: 'cleanup'};

/** What a dialog was opened for; a settle and a vote tell their variants apart. */
export type DialogPurpose = 'vote' | 'revote' | 'vote-settle' | 'settle' | 'retry' | 'expire' | 'cancel' | 'cleanup';

/** The dialog's title and the line under it, and what it is for (an app with its own titles names it by that). */
export interface DialogHead {
    purpose: DialogPurpose;
    title: string;
    sub: string;
}

/** The head of a dialog as the proposal is when it opens: it then stays, so it always names what was signed. */
function dialogHead(dialog: ProposalDialog, view: ProposalActionsView, model: ProposalModel): DialogHead {
    const named = `#${model.id} · ${model.title}`;
    switch (dialog.kind) {
        case 'vote': return {purpose: view.vote?.current ? 'revote' : 'vote', title: view.vote?.current ? 'Change your vote' : 'Vote on this proposal', sub: named};
        case 'vote-settle': return {purpose: 'vote-settle', title: 'Vote yes and settle now?', sub: named};
        case 'cancel': return {purpose: 'cancel', title: 'Cancel your proposal?', sub: named};
        case 'cleanup': return {purpose: 'cleanup', title: `Clean up #${model.id}`, sub: `Finished · ${statusLabel(model.status).toLowerCase()}`};
        case 'settle': {
            const kind = view.settle?.kind;
            if (kind === 'retry') return {purpose: 'retry', title: `Retry the actions of #${model.id}`, sub: model.title};
            if (kind === 'expire') return {purpose: 'expire', title: `Mark #${model.id} expired`, sub: model.title};
            return {purpose: 'settle', title: `Settle proposal #${model.id}`, sub: `${model.title} · ${kind === 'early' ? 'expedite bars met' : 'voting ended'}`};
        }
    }
}

/** Everything the page's action parts (Your vote, the state card, the dialogs) draw from: one flow, one dialog. */
export interface ProposalActions {
    view: ProposalActionsView;
    /** Why nothing can be signed now; empty when the wallet can sign. */
    blocked: string;
    gas: GasState;
    wallet: string | null;
    flow: ActionFlow;
    /** The wallet's progress text while a transaction is signed and sent. */
    progress: string;
    dialog: ProposalDialog | null;
    /**
     * The open dialog's title and subtitle, worked out when it opened and kept until it closes (the transaction panel
     * must not rename it). "Only vote yes" in the vote-and-settle dialog turns it into the vote's title.
     */
    head: DialogHead | null;
    /** The flow's state when the dialog opened: the dialog shows its form until the flow moves on from it. */
    stateAtOpen: FlowState | null;
    open: (dialog: ProposalDialog) => void;
    close: () => void;
    vote: (option: VoteChoice) => void;
    voteAndSettle: () => void;
    settle: () => void;
    cancel: () => void;
    cleanup: () => void;
}

/** What signs and reports the page's transactions: the app's own ui-kit hooks (`useSDKTx`, `useToast`, the fee balances). */
export interface ProposalSigner {
    tx: SignAndSend;
    /** The wallet's progress text (`progressTrack`). */
    progress: string;
    toast: LandedToaster;
    /** Whether the wallet can pay the fee (`gasState`). */
    gas: GasState;
}

export interface ProposalActionsInput {
    deps: ProposalDeps;
    data: ProposalPageData;
    wallet: string | null;
    nowMs: number;
    /** The wallet's ballot and eligible weight, read once by the page. */
    mine: AsyncValue<MyVote>;
    /** Re-reads the proposal in place after a transaction. */
    refresh: () => Promise<'ok' | 'gone' | 'failed'>;
    /** What the proposal shows now (its status), read fresh after a re-read. */
    fingerprint: () => string;
    /** Where a broadcast transaction stands on the node (`getTxLanding` by default). */
    lookupTx?: (hash: string) => Promise<TxLanding>;
    /** Set when a retry would fail the same way: Retry is off with this reason. */
    retryOff?: string;
    /** Called when a vote dialog opens (vote, vote and settle): the page re-reads the wallet's voting power. */
    onVoteOpen?: () => void;
}

/** Whether running the messages can change a factory token, also through an admin execute. */
const changesTokens = (msgs: readonly unknown[]): boolean => JSON.stringify(msgs).includes('"/bze.tokenfactory.');

const myVoteState = (wallet: string | null, mine: AsyncValue<MyVote>): MyVoteState => {
    if (!wallet) return {state: 'ok', ballot: null, eligibleWeight: null};
    if (mine.loading) return {state: 'loading'};
    if (mine.error || !mine.data) return {state: 'failed'};
    return {state: 'ok', ballot: mine.data.ballot, eligibleWeight: mine.data.eligibleWeight};
};

/**
 * The actions on a proposal: vote and revote, vote and settle in one transaction, settle, retry or mark expired,
 * cancel (the proposer) and clean up. What is offered comes from `proposalActions`; every transaction goes through
 * one `useActionFlow` (its lock is what keeps a transaction from being sent twice) with `daoTxOptions`.
 */
export function useProposalActionFlow(
    {deps, data, wallet, nowMs, mine, refresh, fingerprint, lookupTx = getTxLanding, retryOff, onVoteOpen}: ProposalActionsInput,
    {tx, progress, toast, gas}: ProposalSigner,
): ProposalActions {
    const {model} = data;
    const flow = useActionFlow({
        send: (msgs) => sendDaoTx(tx, msgs),
        // read again after every transaction that landed, also one found by "Check again"
        refresh: () => {
            if (changesTokens(model.msgs)) deps.tokensChanged?.();
            return refresh();
        },
        fingerprint,
        lookupTx,
        isGone: async () => (await deps.chain.getProposal(model.id)) === null,
        onLanded: (hash) => showLandedToast(toast, hash),
        // each batch had its own toast; the page reloads into the archived view, which does not say what they add up to
        onCleaned: (batches, processed) => {
            if (batches > 1) toast.success('Clean-up finished', `${batches} batches${processed ? `, ${processed} ballots deleted` : ''}`);
        },
    });
    const [dialog, setDialog] = useState<{open: ProposalDialog; at: FlowState; head: DialogHead} | null>(null);
    // its transaction did what it was sent for: close the dialog (adjusted while rendering, so no empty dialog is ever drawn)
    // by identity: the flow makes a new state object per step, so the same object means nothing was sent from this dialog
    if (dialog && dialog.at !== flow.state && plainSuccess(flow.state, model.status)) setDialog(null);

    const params = data.params.ok ? data.params.value : null;
    const view = proposalActions({model, wallet, myVote: myVoteState(wallet, mine), params, gas, nowMs, retryOff});

    const run = (kind: ActionKind, msgs: EncodeObject[]) => void flow.run(kind, msgs);
    const voteMsg = (option: VoteChoice): EncodeObject => buildDaoVoteMsg({voter: wallet ?? '', proposalId: model.id, option});
    const settleMsg = (): EncodeObject => buildSettleDaoProposalMsg({sender: wallet ?? '', proposalId: model.id});

    return {
        view,
        blocked: blockedReason(wallet, gas),
        gas,
        wallet,
        flow,
        progress,
        dialog: dialog?.open ?? null,
        head: dialog?.head ?? null,
        stateAtOpen: dialog?.at ?? null,
        open: (next) => {
            if (next.kind === 'vote' || next.kind === 'vote-settle') onVoteOpen?.();
            setDialog({open: next, at: flow.state, head: dialogHead(next, view, model)});
        },
        close: () => setDialog(null),
        vote: (option) => {
            // "Only vote yes" sends a plain vote from the vote-and-settle dialog: from then on it is the vote's dialog
            if (!flow.locked && dialog?.open.kind === 'vote-settle') {
                setDialog({...dialog, head: {purpose: 'vote', title: 'Vote on this proposal', sub: dialog.head.sub}});
            }
            run('vote', [voteMsg(option)]);
        },
        voteAndSettle: () => run('vote-settle', [voteMsg('YES'), settleMsg()]),
        // a retry is the same message as a settle; the flow keeps which one it was for the result
        settle: () => run(view.settle?.kind === 'retry' ? 'retry' : 'settle', [settleMsg()]),
        cancel: () => run('cancel', [buildCancelDaoProposalMsg({proposer: wallet ?? '', proposalId: model.id})]),
        cleanup: () => void flow.runCleanup(buildCleanupDaoProposalMsg({sender: wallet ?? '', proposalId: model.id, limit: 0})),
    };
}
