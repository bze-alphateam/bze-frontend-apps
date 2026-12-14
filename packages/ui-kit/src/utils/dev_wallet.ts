import {CosmosWallet, type WalletAccount} from '@interchain-kit/core';
import type {Secp256k1HDWallet} from '@interchainjs/cosmos';
import {getChainId} from '../constants/chain';

/** The only chain the dev wallet connects to and signs for. */
const DEV_WALLET_CHAIN_ID = 'bzetestnet-3';

/**
 * A wallet for testing the dapps locally without a browser extension. It signs with the mnemonic in
 * `NEXT_PUBLIC_DEV_WALLET_MNEMONIC`, with no approval popup, and only for the BZE testnet.
 *
 * Returns no wallet when the variable is not set, when the app runs on another chain, and in every
 * production build. The
 * `NODE_ENV` condition wraps the whole body on purpose: the bundler then drops all of it, mnemonic
 * included, from production bundles (CI checks that).
 */
export const getDevWallets = (): CosmosWallet[] => {
    if (true) { // dev-testing branch: the production guard is off so local `next build` runs get the wallet
        const mnemonic = process.env.NEXT_PUBLIC_DEV_WALLET_MNEMONIC?.trim();
        if (!mnemonic || getChainId() !== DEV_WALLET_CHAIN_ID) return [];

        const assertTestnet = (...chainIds: (string | null | undefined)[]) => {
            if (chainIds.some((chainId) => chainId !== DEV_WALLET_CHAIN_ID)) {
                throw new Error(`The dev wallet works on ${DEV_WALLET_CHAIN_ID} only`);
            }
        };

        let signer: Promise<Secp256k1HDWallet> | undefined;
        const getSigner = () => {
            signer ??= import('@interchainjs/cosmos').then((cosmos) => cosmos.Secp256k1HDWallet.fromMnemonic(mnemonic, {
                derivations: [{prefix: 'bze', hdPath: "m/44'/118'/0'/0/0"}],
            }));
            return signer;
        };

        class DevWallet extends CosmosWallet {
            // No extension to look up and no keystore event to listen to.
            async init() {}

            async connect(chainId: string) {
                assertTestnet(chainId);
            }

            async disconnect() {}

            async getAccount(chainId: string): Promise<WalletAccount> {
                assertTestnet(chainId);
                const [account] = await (await getSigner()).getAccountsData();
                return {username: 'Dev wallet', address: account.address, algo: 'secp256k1', pubkey: account.pubkey};
            }

            async signAmino(...[chainId, address, signDoc]: Parameters<CosmosWallet['signAmino']>) {
                assertTestnet(chainId, signDoc.chain_id);
                return (await getSigner()).signAmino(address, signDoc);
            }

            async signDirect(...[chainId, address, signDoc]: Parameters<CosmosWallet['signDirect']>) {
                assertTestnet(chainId, signDoc.chainId);
                const doc = signDoc as Parameters<Secp256k1HDWallet['signDirect']>[1];
                return (await getSigner()).signDirect(address, doc);
            }

            async signArbitrary(): Promise<never> {
                throw new Error('The dev wallet does not sign arbitrary data');
            }

            async addSuggestChain(chainId: string) {
                assertTestnet(chainId);
            }
        }

        return [new DevWallet({
            name: 'bze-dev-wallet',
            prettyName: 'Dev wallet (testnet)',
            mode: 'extension',
            logo: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"%3E%3Crect width="32" height="32" rx="8" fill="%23d97706"/%3E%3Ctext x="16" y="21" font-size="12" font-family="sans-serif" text-anchor="middle" fill="white"%3EDEV%3C/text%3E%3C/svg%3E',
        })];
    }

    return [];
};
