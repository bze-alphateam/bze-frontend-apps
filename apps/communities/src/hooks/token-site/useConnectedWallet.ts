'use client';

import {useChain} from "@interchain-kit/react";
import {WalletState} from "@interchain-kit/core";
import {getChainName} from "@bze/bze-ui-kit";

/** The connected wallet's address, undefined without one, and the way to connect it. */
export function useConnectedWallet(): { wallet: string | undefined; connect: () => void } {
    const {status, address, connect} = useChain(getChainName());

    return {wallet: status === WalletState.Connected && address ? address : undefined, connect: () => void connect()};
}
