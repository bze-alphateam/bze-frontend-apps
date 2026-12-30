'use client';

import {
    gasState,
    getChainNativeAssetDenom,
    getTxLanding,
    type ProposalActions,
    type ProposalActionsInput,
    useBalance,
    useProposalActionFlow,
    useSDKTx,
    useToast,
    useTxFeeDenom,
} from "@bze/bze-ui-kit";

/**
 * What a wallet can do on a proposal (ui-kit's `useProposalActionFlow`), signed and reported by this app. `onSend` is
 * called with every transaction that goes to the wallet.
 */
export function useProposalActions({onSend, ...input}: ProposalActionsInput & { onSend: () => void }): ProposalActions {
    const {tx, progressTrack} = useSDKTx();
    const {toast} = useToast();
    // The denom the fee is really paid in: a saved fee token that can't pay fees right now leaves it at BZE.
    const fee = useTxFeeDenom();
    const native = useBalance(getChainNativeAssetDenom());
    const feeToken = useBalance(fee.denom);
    const gas = gasState({
        loading: fee.isLoading || native.isLoading || feeToken.isLoading,
        nativeEmpty: native.balance.amount.isZero(),
        feeTokenEmpty: feeToken.balance.amount.isZero(),
    });

    const send: typeof tx = (...args) => {
        onSend();
        return tx(...args);
    };

    return useProposalActionFlow({...input, lookupTx: input.lookupTx ?? getTxLanding}, {tx: send, progress: progressTrack, toast, gas});
}
