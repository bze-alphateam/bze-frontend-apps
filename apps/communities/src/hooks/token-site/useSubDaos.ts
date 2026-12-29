'use client';

import {useCallback} from "react";
import {useQuery} from "@tanstack/react-query";
import {type Dao, defaultDirectSubDaosServices, type DirectSubDaosServices, loadDirectSubDaos} from "@bze/bze-ui-kit";

export const subDaosKey = (address: string) => ["token-site", "sub-daos", address] as const;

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
 * The direct sub-DAOs of `dao`, whatever their voters (ui-kit's `loadDirectSubDaos`). One level: use it
 * again on a sub-DAO when it is opened. Without a DAO it asks nothing.
 */
export function useSubDaos(dao: Pick<Dao, "address"> | undefined, services: DirectSubDaosServices = defaultDirectSubDaosServices): SubDaosState {
    const address = dao?.address ?? "";
    const {data, isLoading, isError, refetch} = useQuery({
        queryKey: subDaosKey(address),
        queryFn: () => loadDirectSubDaos({address}, services),
        enabled: Boolean(address),
        staleTime: STALE_TIME,
        retry: RETRIES,
    });

    // A disabled query still runs on refetch.
    const reload = useCallback(async () => {
        if (address) await refetch();
    }, [address, refetch]);

    return {subDaos: data, isLoading, isError, reload};
}
