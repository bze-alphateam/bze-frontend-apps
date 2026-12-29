'use client';

import {useCallback} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {getDenomConfigInfo} from "@bze/bze-ui-kit";

import {scanKeys} from "@/hooks/token-activity";
import {reloadBrandKit} from "@/hooks/useBrandKit";
import {useCommunitiesContext} from "@/hooks/useCommunitiesContext";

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
