'use client';

import {
    gasState, getChainNativeAssetDenom, getTxLanding, useBalance, useProposalActionFlow, useSDKTx, useToast, useTxFeeDenom, type ProposalActions,
    type ProposalActionsInput,
} from '@bze/bze-ui-kit';

export type {DialogHead, ProposalActions, ProposalActionsInput, ProposalDialog} from '@bze/bze-ui-kit';

/** The actions on a proposal (ui-kit's `useProposalActionFlow`), signed and reported by this app's wallet, toaster and balances. */
export function useProposalActions(input: ProposalActionsInput): ProposalActions {
    const {tx, progressTrack} = useSDKTx();
    const {toast} = useToast();
    // The denom the fee is really paid in: a saved fee token that can't pay fees right now leaves it at BZE.
    const fee = useTxFeeDenom();
    const native = useBalance(getChainNativeAssetDenom());
    const feeToken = useBalance(fee.denom);
    const gas = gasState({loading: fee.isLoading || native.isLoading || feeToken.isLoading, nativeEmpty: native.balance.amount.isZero(), feeTokenEmpty: feeToken.balance.amount.isZero()});
    return useProposalActionFlow({...input, lookupTx: input.lookupTx ?? getTxLanding}, {tx, progress: progressTrack, toast, gas});
}
