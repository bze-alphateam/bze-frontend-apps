// @vitest-environment jsdom
import {createPublicKey, verify} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {SignDoc} from '@bze/bzejs/cosmos/tx/v1beta1/tx';
import {CosmosWallet, WalletState} from '@interchain-kit/core';
import {WalletManagerStore} from '@interchain-kit/store';
import {chains} from 'chain-registry';

import {getDevWallets} from '../index';

// The public BIP39 test vector, not a wallet anyone uses.
const MNEMONIC = `${'abandon '.repeat(11)}about`;
const TESTNET = 'bzetestnet-3';

beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_DEV_WALLET_MNEMONIC', MNEMONIC);
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', TESTNET);
});
afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
});

const isSignedBy = (pubkey: Uint8Array, signBytes: Uint8Array, signature: string) => {
    // DER header of a compressed secp256k1 public key
    const der = Buffer.concat([Buffer.from('3036301006072a8648ce3d020106052b8104000a032200', 'hex'), pubkey]);
    const key = createPublicKey({key: der, format: 'der', type: 'spki'});
    return verify('sha256', signBytes, {key, dsaEncoding: 'ieee-p1363'}, Buffer.from(signature, 'base64'));
};

const aminoDoc = (chainId: string) => ({
    account_number: '1', chain_id: chainId, fee: {amount: [], gas: '1'}, memo: 'hi', msgs: [], sequence: '0',
});
const directDoc = (chainId: string) => ({
    bodyBytes: new Uint8Array([1]), authInfoBytes: new Uint8Array([2]), chainId, accountNumber: BigInt(7),
});

describe('getDevWallets', () => {
    it('returns nothing without a mnemonic', () => {
        vi.stubEnv('NEXT_PUBLIC_DEV_WALLET_MNEMONIC', '');
        expect(getDevWallets()).toEqual([]);
    });

    it.each(['beezee-1', ''])('returns nothing when the app chain is "%s"', (chainId) => {
        vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', chainId);
        expect(getDevWallets()).toEqual([]);
    });

    it('returns nothing in production, even with a mnemonic', () => {
        vi.stubEnv('NODE_ENV', 'production');
        expect(getDevWallets()).toEqual([]);
    });

    it('connects to the testnet when the app also lists mainnet chains', async () => {
        const mainnets = chains.filter((chain) => ['beezee', 'osmosis'].includes(chain.chainName));
        const beezee = mainnets.find((chain) => chain.chainName === 'beezee')!;
        const testnet = {...beezee, chainName: 'bze-test', chainId: TESTNET};
        const [wallet] = getDevWallets();
        const store = new WalletManagerStore([...mainnets, testnet], [], [wallet]);
        await store.init();
        await store.connect(wallet.info.name, testnet.chainName);

        const state = store.getChainWalletState(wallet.info.name, testnet.chainName);
        expect(state?.walletState).toBe(WalletState.Connected);
        expect(state?.account?.address).toMatch(/^bze1/);
        // the wallet picker shows its error view for any message here
        expect(store.wallets[0].errorMessage).toBe('');
    });

    it('signs amino and direct transactions the chain can verify', async () => {
        const [wallet] = getDevWallets();
        const {address, pubkey} = await wallet.getAccount(TESTNET);

        const amino = aminoDoc(TESTNET);
        const aminoSigned = await wallet.signAmino(TESTNET, address, amino);
        // the keys of aminoDoc are already in canonical (sorted) order
        expect(isSignedBy(pubkey, Buffer.from(JSON.stringify(amino)), aminoSigned.signature.signature)).toBe(true);

        const direct = directDoc(TESTNET);
        const directSigned = await wallet.signDirect(TESTNET, address, direct);
        expect(isSignedBy(pubkey, SignDoc.encode(direct).finish(), directSigned.signature.signature)).toBe(true);
    });

    it('refuses every other chain, also when only the document names it', async () => {
        const [wallet] = getDevWallets();
        const {address} = await wallet.getAccount(TESTNET);
        const refusal = /bzetestnet-3 only/;

        await expect(wallet.connect('beezee-1')).rejects.toThrow(refusal);
        await expect(wallet.getAccount('osmosis-1')).rejects.toThrow(refusal);
        await expect(wallet.signAmino(TESTNET, address, aminoDoc('beezee-1'))).rejects.toThrow(refusal);
        await expect(wallet.signDirect(TESTNET, address, directDoc('beezee-1'))).rejects.toThrow(refusal);
    });

    it('is a CosmosWallet, which is how useTx finds it', () => {
        expect(getDevWallets()[0]).toBeInstanceOf(CosmosWallet);
    });
});
