import {useCallback, useRef, useState} from 'react';
import type {KeyValueStorage} from '../lib/browser-storage';
import {sendDaoTx, type SignAndSend} from '../lib/dao-tx';
import {clearPendingAt, loadPendingAt, savePendingAt} from '../lib/propose/pending';
import {buildChangeTokenAdminMsg, handOverTarget, tokenHandOverKey, type TokenDaoSetupDeps} from '../lib/token-dao-setup';

export type HandOverState =
    | {phase: 'idle'}
    | {phase: 'working'}
    /** Nothing changed. `check`: refused by our own reads, before the wallet opened. */
    | {phase: 'failed'; stage: 'check' | 'prepare' | 'sign' | 'chain'; message: string; hash?: string}
    /** Sent, but not seen in a block: it may still land. `note` is the last answer of `check`. */
    | {phase: 'unconfirmed'; hash: string | null; note?: string}
    | {phase: 'done'};

export interface TokenHandOverDeps {
    sign: SignAndSend;
    denom: string;
    /** The token's admin, which signs. */
    wallet: string;
    /** The DAO that becomes the admin. */
    daoId: string;
    /** Where an unconfirmed hash is remembered across a reload (null: only this page remembers it). */
    storage: KeyValueStorage | null;
    chain: Pick<TokenDaoSetupDeps, 'denomAdmin' | 'getDao' | 'stakingRewardDenom' | 'landing'>;
    /** The DAO is the token's admin now. */
    onDone: () => void;
}

/**
 * Makes a DAO the admin of a token: one MsgChangeAdmin, signed by the admin. The DAO and the admin are read again from
 * the chain before the wallet opens. An unconfirmed transaction is remembered, never sent again blindly.
 */
export function useTokenHandOver({sign, denom, wallet, daoId, storage, chain, onDone}: TokenHandOverDeps) {
    const key = tokenHandOverKey(denom, wallet);
    const [state, setState] = useState<HandOverState>(() => {
        const pending = loadPendingAt(storage, key);
        return pending?.kind === daoId ? {phase: 'unconfirmed', hash: pending.hash} : {phase: 'idle'};
    });
    const [checking, setChecking] = useState(false);
    const busy = useRef(false);

    const finish = useCallback(() => {
        clearPendingAt(storage, key);
        setState({phase: 'done'});
        onDone();
    }, [storage, key, onDone]);

    const submit = useCallback(async (): Promise<void> => {
        if (busy.current || state.phase === 'unconfirmed' || state.phase === 'done') return;
        busy.current = true;
        setState({phase: 'working'});
        try {
            const target = await handOverTarget({denom, wallet, daoId}, chain);
            if ('error' in target) {
                setState({phase: 'failed', stage: 'check', message: target.error});
                return;
            }
            const outcome = await sendDaoTx(
                sign,
                [buildChangeTokenAdminMsg({creator: wallet, denom, newAdmin: target.address})],
                (hash) => savePendingAt(storage, key, hash, daoId),
            );
            if (outcome.ok) {
                finish();
            } else if (outcome.unconfirmed || outcome.stage === 'timeout') {
                setState({phase: 'unconfirmed', hash: outcome.txHash ?? null});
            } else {
                clearPendingAt(storage, key);
                setState({phase: 'failed', stage: outcome.stage, message: outcome.error, hash: outcome.txHash});
            }
        } finally {
            busy.current = false;
        }
    }, [state.phase, denom, wallet, daoId, chain, sign, storage, key, finish]);

    /** After an unconfirmed transaction: asks the node what became of it. */
    const check = useCallback(async (): Promise<void> => {
        if (state.phase !== 'unconfirmed' || busy.current) return;
        const {hash} = state;
        busy.current = true;
        setChecking(true);
        try {
            const [landing, admin, dao] = await Promise.all([hash ? chain.landing(hash) : 'notfound' as const, chain.denomAdmin(denom), chain.getDao(daoId)]);
            if (admin === undefined || !dao) throw new Error('the admin or the DAO could not be read');
            if (admin === dao.address) {
                finish();
            } else if (admin !== wallet) {
                clearPendingAt(storage, key);
                setState({phase: 'failed', stage: 'check', message: "This wallet is no longer the token's admin."});
            } else if (landing === 'notfound') {
                setState({phase: 'unconfirmed', hash, note: 'The node does not know the transaction yet. Check again in a moment.'});
            } else {
                // refused, or an old transaction: the wallet is the admin (again)
                clearPendingAt(storage, key);
                setState(landing === 'failed' ? {phase: 'failed', stage: 'chain', message: 'Nothing changed. You can try again.', hash: hash ?? undefined} : {phase: 'idle'});
            }
        } catch {
            setState({phase: 'unconfirmed', hash, note: 'The node could not be asked. Check again in a moment.'});
        } finally {
            busy.current = false;
            setChecking(false);
        }
    }, [state, chain, denom, wallet, daoId, storage, key, finish]);

    /** The user saw that the transaction did not land: it can be sent again. */
    const allowResubmit = useCallback(() => {
        clearPendingAt(storage, key);
        setState({phase: 'idle'});
    }, [storage, key]);

    return {state, checking, submit, check, allowResubmit};
}
