'use client';

import {useCallback} from "react";
import {useQuery, useQueryClient} from "@tanstack/react-query";
import {type ConsentedSubDaosServices, type Dao, type LineageServices, lineageConsented, liveConsentedSubDaos, loadConsentedSubDaos} from "@bze/bze-ui-kit";

/** The start of every DAO's key. */
export const SUB_DAOS_KEY = ["token-site", "sub-daos"] as const;

export const subDaosKey = (address: string) => [...SUB_DAOS_KEY, address] as const;

const STALE_TIME = 60_000;
const RETRIES = 2;

export interface SubDaosState {
    /** Undefined until read; [] when the DAO administers no other. */
    subDaos: Dao[] | undefined;
    isLoading: boolean;
    /** The last read failed; `subDaos` still holds an earlier answer, if any. */
    isError: boolean;
    reload: () => Promise<void>;
}

/**
 * The direct sub-DAOs `dao` created or accepted, whatever their voters (ui-kit's `loadConsentedSubDaos`): a DAO
 * that only names it as its admin is not one. One level: use it again on a sub-DAO when it is opened. Without a
 * DAO it asks nothing.
 */
export function useSubDaos(dao: Pick<Dao, "address"> | undefined, services: ConsentedSubDaosServices = liveConsentedSubDaos): SubDaosState {
    const address = dao?.address ?? "";
    const queryClient = useQueryClient();
    const {data, isLoading, isError, refetch} = useQuery({
        queryKey: subDaosKey(address),
        queryFn: () => loadConsentedSubDaos({address}, services),
        enabled: Boolean(address),
        staleTime: STALE_TIME,
        retry: RETRIES,
    });

    const reload = useCallback(async () => {
        // A disabled query still runs on refetch.
        if (!address) return;
        // refetch alone would join a first read that may be older than the transaction this reload follows.
        await queryClient.cancelQueries({queryKey: subDaosKey(address), exact: true});
        await refetch();
    }, [address, queryClient, refetch]);

    return {subDaos: data, isLoading, isError, reload};
}

export interface LineageState {
    /** Undefined until it is known. */
    consented: boolean | undefined;
    /** It could not be told. */
    isError: boolean;
    reload: () => void;
}

/**
 * Whether each DAO of `lineage` (the accounts from a DAO up to the token's own) was created or accepted by the one
 * above it. Without a lineage it asks nothing.
 */
export function useLineageConsent(lineage: readonly string[] | undefined, services: LineageServices): LineageState {
    const {data, isError, refetch} = useQuery({
        queryKey: [...SUB_DAOS_KEY, "lineage", ...(lineage ?? [])],
        queryFn: () => lineageConsented(lineage!, services),
        enabled: Boolean(lineage),
        staleTime: STALE_TIME,
        retry: RETRIES,
    });

    return {consented: data, isError: isError && data === undefined, reload: useCallback(() => void refetch(), [refetch])};
}
