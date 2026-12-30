// @vitest-environment jsdom
import {describe, expect, it, vi} from 'vitest';
import {act, renderHook} from '@testing-library/react';
import type {TxOptions} from '../../hooks/useTx';
import type {KeyValueStorage} from '../lib/browser-storage';
import type {SignAndSend} from '../lib/dao-tx';
import {loadPendingAt, savePendingAt} from '../lib/propose/pending';
import {tokenHandOverKey} from '../lib/token-dao-setup';
import {pageDao} from '../test/dao-page-fixtures';
import {useTokenHandOver, type TokenHandOverDeps} from './useTokenHandOver';

const HONEY = 'factory/bze1creator/honey';
const WALLET = 'bze1creator';
const HASH = 'A'.repeat(64);
const KEY = tokenHandOverKey(HONEY, WALLET);
const DAO = pageDao({id: '5', type: 'DAO_TYPE_STAKE', members: [], electorate: {sr_ids: [], dr_denom: HONEY}});

const memory = (): KeyValueStorage => {
    const data = new Map<string, string>();
    return {getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k)};
};

const setUp = (run: (options: TxOptions) => boolean, chain: Partial<TokenHandOverDeps['chain']> = {}, storage = memory()) => {
    const sign = vi.fn<SignAndSend>(async (_msgs, options) => run(options!));
    const onDone = vi.fn();
    const reads = {denomAdmin: async () => WALLET, getDao: async () => DAO, stakingRewardDenom: async () => HONEY, landing: async () => 'notfound' as const, ...chain};
    const {result} = renderHook(() => useTokenHandOver({sign, denom: HONEY, wallet: WALLET, daoId: DAO.id, storage, chain: reads, onDone}));
    return {result, sign, onDone, storage};
};

describe('useTokenHandOver', () => {
    it("signs one message that makes the DAO's account the admin", async () => {
        const {result, sign, onDone, storage} = setUp((o) => {
            o.onBroadcast?.(HASH);
            o.onSuccess?.({height: 5, txhash: HASH, code: 0});
            return true;
        });
        await act(() => result.current.submit());
        expect(sign).toHaveBeenCalledTimes(1);
        expect(sign.mock.calls[0][0]).toEqual([{typeUrl: '/bze.tokenfactory.MsgChangeAdmin', value: {creator: WALLET, denom: HONEY, newAdmin: DAO.address}}]);
        expect(result.current.state).toEqual({phase: 'done'});
        expect(onDone).toHaveBeenCalledTimes(1);
        expect(loadPendingAt(storage, KEY)).toBeNull();
    });

    it('never opens the wallet for a DAO that changed', async () => {
        const {result, sign} = setUp(() => true, {getDao: async () => ({...DAO, admin: 'bze1someone'})});
        await act(() => result.current.submit());
        expect(sign).not.toHaveBeenCalled();
        expect(result.current.state).toMatchObject({phase: 'failed', stage: 'check'});
    });

    it('can be sent again after the wallet declined', async () => {
        const {result, sign} = setUp((o) => {
            o.onFailure?.('Request rejected', {stage: 'sign'});
            return false;
        });
        await act(() => result.current.submit());
        expect(result.current.state).toMatchObject({phase: 'failed', stage: 'sign', message: 'Request rejected'});
        await act(() => result.current.submit());
        expect(sign).toHaveBeenCalledTimes(2);
    });

    it('remembers an unconfirmed transaction and does not send a second one', async () => {
        const {result, sign, storage} = setUp((o) => {
            o.onBroadcast?.(HASH);
            o.onFailure?.('timed out', {stage: 'timeout', txHash: HASH});
            return false;
        });
        await act(() => result.current.submit());
        await act(() => result.current.submit());
        expect(sign).toHaveBeenCalledTimes(1);
        expect(result.current.state).toEqual({phase: 'unconfirmed', hash: HASH});
        expect(loadPendingAt(storage, KEY)).toEqual({hash: HASH, kind: DAO.id});

        await act(() => result.current.check());
        expect(result.current.state).toMatchObject({phase: 'unconfirmed', note: 'The node does not know the transaction yet. Check again in a moment.'});
        act(() => result.current.allowResubmit());
        expect(result.current.state).toEqual({phase: 'idle'});
        expect(loadPendingAt(storage, KEY)).toBeNull();
    });

    it('picks a remembered transaction up after a reload', async () => {
        const storage = memory();
        savePendingAt(storage, KEY, HASH, DAO.id);
        const {result, onDone} = setUp(() => true, {landing: async () => 'landed', denomAdmin: async () => DAO.address}, storage);
        expect(result.current.state).toEqual({phase: 'unconfirmed', hash: HASH});
        await act(() => result.current.check());
        expect(result.current.state).toEqual({phase: 'done'});
        expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('does not take another admin for the DAO', async () => {
        const storage = memory();
        savePendingAt(storage, KEY, HASH, DAO.id);
        const {result, onDone} = setUp(() => true, {landing: async () => 'landed', denomAdmin: async () => 'bze1someone'}, storage);
        await act(() => result.current.check());
        expect(result.current.state).toMatchObject({phase: 'failed', message: "This wallet is no longer the token's admin."});
        expect(onDone).not.toHaveBeenCalled();
    });

    it('says so when the chain refused it', async () => {
        const storage = memory();
        savePendingAt(storage, KEY, HASH, DAO.id);
        const {result, onDone} = setUp(() => true, {landing: async () => 'failed'}, storage);
        await act(() => result.current.check());
        expect(result.current.state).toMatchObject({phase: 'failed', stage: 'chain'});
        expect(onDone).not.toHaveBeenCalled();
    });
});
