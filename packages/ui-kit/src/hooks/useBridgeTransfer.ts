'use client'

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useChain} from "@interchain-kit/react";
import {WalletState} from "@interchain-kit/core";
import type {RoutePreview} from "../types/cross_chain";
import type {BridgeableAsset} from "./useBridgeableAssets";
import type {WithdrawableAsset, WithdrawDestinationChain} from "./useWithdrawableBalances";
import {getChainName} from "../constants/chain";
import {useIbcBridgeTransfer, type IbcTransferPlan} from "./useIbcBridgeTransfer";
import {useToast} from "./useToast";

interface UseBridgeTransferDepositInput {
    direction: 'deposit';
    asset: BridgeableAsset | undefined;
    amount: string;
    routePreview: RoutePreview | undefined;
}

interface UseBridgeTransferWithdrawInput {
    direction: 'withdraw';
    asset: WithdrawableAsset | undefined;
    destination: WithdrawDestinationChain | undefined;
    amount: string;
    routePreview: RoutePreview | undefined;
}

type UseBridgeTransferInput = UseBridgeTransferDepositInput | UseBridgeTransferWithdrawInput;

interface UseBridgeTransferReturn {
    executeTransfer: () => Promise<boolean>;
    isExecuting: boolean;
    progressMessage: string;
    /**
     * The addresses to show the user, as the wallet reports them now (never the restored copies).
     * Undefined until the wallet answers or while the chain is not connected. A transfer is sent
     * only when the addresses read at send time are these. `sourceAddress` is read for deposits only.
     */
    sourceAddress: string | undefined;
    destAddress: string | undefined;
}

type ChainWallet = ReturnType<typeof useChain>['wallet'];

/** How long the wallet gets to answer before the transfer is refused (a locked extension never does). */
const LIVE_ADDRESS_TIMEOUT_MS = 2_000;

/**
 * The address the wallet extension reports for this chain right now. The wallet library keeps
 * each chain's address in localStorage and restores it without asking the extension, so after an
 * account switch the cached address of a counterparty chain can still be the previous account's.
 * A transfer must never be addressed from that copy.
 *
 * Undefined when the read fails. refreshAccount() does not throw on failure: it marks the chain
 * disconnected, so that state is what tells a failed read.
 */
const readAddress = async (wallet: ChainWallet): Promise<string | undefined> => {
    if (!wallet) return undefined;
    try {
        await wallet.refreshAccount();
        if (wallet.walletState !== WalletState.Connected) return undefined;
        return (await wallet.getAccount())?.address;
    } catch (e) {
        console.error('[useBridgeTransfer] could not read the live address', e);
        return undefined;
    }
};

/** readAddress() for the send: also undefined when the wallet does not answer in time. */
const liveAddress = async (wallet: ChainWallet): Promise<string | undefined> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), LIVE_ADDRESS_TIMEOUT_MS);
    });

    try {
        return await Promise.race([readAddress(wallet), timeout]);
    } finally {
        clearTimeout(timer);
    }
};

interface LiveRead {
    chainName: string;
    address: string;
}

/**
 * The address to display for a chain: read from the wallet on mount and again whenever the chain,
 * the wallet, `routeKey` or the library's own copy changes. A read writes its answer into that
 * copy, so the two differ only when the account has changed since; nothing is shown then until the
 * new read answers. No timeout here: a locked wallet may answer once the user unlocks it.
 */
const useDisplayedAddress = (chain: ReturnType<typeof useChain>, chainName: string, routeKey: string, enabled: boolean) => {
    const {wallet, address: storedAddress, status} = chain;
    const [lastRead, setLastRead] = useState<LiveRead | undefined>();
    const isActive = enabled && status === WalletState.Connected;

    useEffect(() => {
        if (!isActive) return;
        let current = true;
        void readAddress(wallet).then((address) => {
            if (current) setLastRead(address ? {chainName, address} : undefined);
        });
        return () => {
            current = false;
        };
    }, [isActive, wallet, chainName, routeKey, storedAddress]);

    const isShown = isActive && lastRead?.chainName === chainName && lastRead.address === storedAddress;
    return {address: isShown ? lastRead?.address : undefined, setLastRead};
};

/**
 * Orchestrates an IBC deposit or withdraw. Deposit flows work off a
 * `BridgeableAsset` (discovered asset on BZE with a fixed counterparty);
 * withdraw flows work off a `WithdrawableAsset` plus the user's chosen
 * destination chain (which is locked for IBC vouchers and free for BZE/factory
 * tokens). Both collapse into the same `IbcTransferPlan` that
 * `useIbcBridgeTransfer` consumes.
 */
export function useBridgeTransfer(input: UseBridgeTransferInput): UseBridgeTransferReturn {
    const {toast} = useToast();

    // Determine the signing chain: deposits sign on the foreign source chain,
    // withdraws always sign on BZE.
    const signingChainName = useMemo(() => {
        if (input.direction === 'deposit') {
            return input.asset?.counterparty.chainName ?? getChainName();
        }
        return getChainName();
    }, [input]);

    const bzeChain = useChain(getChainName());

    // Counterparty chain depends on direction:
    //   deposit  → the asset's fixed counterparty
    //   withdraw → whichever chain the user selected from the destination picker
    const counterpartyChainName = useMemo(() => {
        if (input.direction === 'deposit') return input.asset?.counterparty.chainName ?? getChainName();
        return input.destination?.chainName ?? getChainName();
    }, [input]);
    const counterpartyChain = useChain(counterpartyChainName);

    const ibcTransfer = useIbcBridgeTransfer(signingChainName);

    const isDeposit = input.direction === 'deposit';
    const hasRoute = input.direction === 'deposit' ? !!input.asset : !!input.destination;
    // A withdraw shows only its receiver, so the BeeZee end is read for display on deposits only.
    const {address: shownBzeAddress, setLastRead: setBzeRead} =
        useDisplayedAddress(bzeChain, getChainName(), counterpartyChainName, hasRoute && isDeposit);
    const {address: shownCounterpartyAddress, setLastRead: setCounterpartyRead} =
        useDisplayedAddress(counterpartyChain, counterpartyChainName, counterpartyChainName, hasRoute);

    // The library keeps one wallet object per wallet and chain, so this tells a send-time read
    // whether the route it was made for is still the selected one.
    const counterpartyWallet = counterpartyChain.wallet;
    const selectedWallet = useRef(counterpartyWallet);
    useEffect(() => {
        selectedWallet.current = counterpartyWallet;
    }, [counterpartyWallet]);

    const executeTransfer = useCallback(async (): Promise<boolean> => {
        if (!input.amount) {
            toast.error("Transfer failed", "Missing amount.");
            return false;
        }
        if (!input.asset) {
            toast.error("Transfer failed", "Missing asset.");
            return false;
        }
        if (!bzeChain.address || !counterpartyChain.address) {
            const counterpartyDisplay =
                input.direction === 'deposit'
                    ? input.asset.counterparty.displayName
                    : input.destination?.displayName ?? 'the destination chain';
            toast.error(
                "Transfer failed",
                `Please connect your wallet on ${counterpartyDisplay} first.`,
            );
            return false;
        }

        // Both ends are read from the wallet at send time, never from the restored state.
        const [bzeAddress, counterpartyAddress] = await Promise.all([
            liveAddress(bzeChain.wallet),
            liveAddress(counterpartyWallet),
        ]);
        const isEveryAddressShown = !!shownCounterpartyAddress && (!isDeposit || !!shownBzeAddress);
        const warnNothingShown = () => toast.warning(
            "Waiting for your wallet",
            "Your wallet had not given its address yet, so nothing was sent. Check the address once it appears, then press Transfer again. If it does not appear, reconnect your wallet.",
        );
        if (!bzeAddress || !counterpartyAddress) {
            // A failed read disconnects the chain; still connected means the wallet is slow to answer.
            const isStillConnected = [bzeChain.wallet, counterpartyWallet].every(w => w?.walletState === WalletState.Connected);
            if (!isEveryAddressShown && isStillConnected) {
                warnNothingShown();
                return false;
            }
            toast.error(
                "Transfer failed",
                "Could not read your address from the wallet. Please reconnect your wallet and try again.",
            );
            return false;
        }

        let plan: IbcTransferPlan;

        if (input.direction === 'deposit') {
            // Deposit: sign on the counterparty chain, send the denom held on
            // that chain (base denom for a voucher, the BZE coin's own voucher
            // there for BZE/factory tokens) through the counterparty-side
            // channel, receiver = BZE.
            const {asset} = input;
            plan = {
                isDeposit: true,
                sourceChannel: asset.ibcData.counterparty.channelId,
                tokenDenom: asset.sourceDenom,
                decimals: asset.bzeAsset.decimals,
                sourceAddress: counterpartyAddress,
                destAddress: bzeAddress,
                amount: input.amount,
            };
        } else {
            // Withdraw: sign on BZE, send the BZE-side denom through the
            // BZE-side channel for the chosen destination. For IBC vouchers
            // the BZE-side channel is the one the voucher arrived on; for
            // BZE-native / factory tokens it's whichever channel reaches the
            // user's chosen destination. Both values already live on the
            // WithdrawDestinationChain, so the plan-building step is uniform.
            if (!input.destination) {
                toast.error("Transfer failed", "Please choose a destination chain.");
                return false;
            }
            plan = {
                isDeposit: false,
                sourceChannel: input.destination.bzeSideChannelId,
                tokenDenom: input.asset.balance.denom,
                decimals: input.asset.balance.decimals,
                sourceAddress: bzeAddress,
                destAddress: counterpartyAddress,
                amount: input.amount,
            };
        }

        // Send only to (and, for a deposit, from) the addresses the user was looking at.
        const counterpartyMatches = counterpartyAddress === shownCounterpartyAddress;
        const bzeMatches = !isDeposit || bzeAddress === shownBzeAddress;
        if (!counterpartyMatches || !bzeMatches) {
            // The pickers stay usable during the read: never overwrite the read of a newly picked route.
            if (selectedWallet.current === counterpartyWallet) {
                setCounterpartyRead({chainName: counterpartyChainName, address: counterpartyAddress});
                if (isDeposit) setBzeRead({chainName: getChainName(), address: bzeAddress});
            }
            if (!isEveryAddressShown) {
                warnNothingShown();
                return false;
            }
            toast.warning(
                "Check the address",
                "The address in your wallet is not the one that was shown. Nothing was sent. Check the updated address, then press Transfer again.",
            );
            return false;
        }

        return ibcTransfer.executeIbcTransfer(plan);
    }, [
        input, isDeposit, counterpartyChainName, bzeChain.address, bzeChain.wallet, counterpartyChain.address, counterpartyWallet,
        shownBzeAddress, shownCounterpartyAddress, setBzeRead, setCounterpartyRead, ibcTransfer, toast,
    ]);

    // routePreview is accepted for signature parity with the upcoming Skip
    // phase — today every transfer is pure IBC, so we don't branch on it.
    void input.routePreview;

    return {
        executeTransfer,
        isExecuting: ibcTransfer.isExecuting,
        progressMessage: ibcTransfer.progressMessage,
        sourceAddress: isDeposit ? shownCounterpartyAddress : undefined,
        destAddress: isDeposit ? shownBzeAddress : shownCounterpartyAddress,
    };
}
