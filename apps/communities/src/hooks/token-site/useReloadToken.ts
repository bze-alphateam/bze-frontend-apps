'use client';

import {useCallback, useEffect, useRef} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {getDenomConfigInfo, type ProposalModel} from "@bze/bze-ui-kit";

import {scanKeys} from "@/hooks/token-activity";
import {reloadBrandKit} from "@/hooks/useBrandKit";
import {useCommunitiesContext} from "@/hooks/useCommunitiesContext";
import {changesToken} from "@/lib/token-site/dao-proposal";

/**
 * Reads again what the site keeps of the token itself, after a transaction that may have changed it: its brand
 * kit, its fees (a fresh read replaces the cached ones), its name and supply, and BZE Scan's record of it. Its
 * admin and its DAO are `useReloadAfterProposalTx`'s.
 */
export function useReloadToken(denom: string): () => Promise<void> {
    const {refreshAssetsAfterTx} = useCommunitiesContext();
    const queryClient = useQueryClient();

    return useCallback(async () => {
        await Promise.allSettled([
            reloadBrandKit(denom),
            getDenomConfigInfo(denom, {fresh: true}),
            // Once the assets have waited for BZE Scan to index the block.
            refreshAssetsAfterTx(denom).finally(() => queryClient.invalidateQueries({queryKey: scanKeys.token(denom)})),
        ]);
    }, [denom, queryClient, refreshAssetsAfterTx]);
}

/**
 * Reads the token again when a proposal that changes it is seen to have run: once, whichever read of the proposal
 * shows it (after a transaction or a poll) and whoever settled it. Never for one that had run when it was first read.
 */
export function useReloadTokenOnExecution(denom: string, proposal: Pick<ProposalModel, "status" | "msgs"> | undefined): void {
    const reloadToken = useReloadToken(denom);
    const lastStatus = useRef<ProposalModel["status"] | undefined>(undefined);

    useEffect(() => {
        if (!proposal) return;
        const before = lastStatus.current;
        lastStatus.current = proposal.status;
        if (before && before !== "EXECUTED" && proposal.status === "EXECUTED" && changesToken(proposal.msgs, denom)) void reloadToken();
    }, [denom, proposal, reloadToken]);
}
