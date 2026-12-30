'use client';

import {useCallback} from "react";
import {useQuery, useQueryClient} from "@tanstack/react-query";
import {defaultTokenDaoServices, resolveTokenDao, type TokenDao, type TokenDaoServices} from "@bze/bze-ui-kit";

import {forgetPendingDenomAuthority, readDenomAuthority} from "@/lib/token-site/denom-authority";

/** The chain reads, with the denom's admin read shared with the rest of the token page. */
export const tokenDaoServices: TokenDaoServices = {
    ...defaultTokenDaoServices,
    denomAdmin: async (denom) => (await readDenomAuthority(denom))?.admin,
};

export const tokenDaoKey = (denom: string) => ["token-site", "token-dao", denom] as const;

const STALE_TIME = 60_000;
const RETRIES = 2;

/** An `unknown` answer as an error: React Query retries it and keeps the last good answer. */
class TokenDaoUnread extends Error {
    readonly answer: TokenDao;

    constructor(answer: TokenDao) {
        super(`the token's DAO could not be read (${answer.reason})`);
        this.name = "TokenDaoUnread";
        this.answer = answer;
    }
}

export interface TokenDaoState {
    /** Undefined until known, and without a denom. */
    tokenDao: TokenDao | undefined;
    isLoading: boolean;
    /** Reads it again from the chain (after a transaction, or on Retry); every user of the denom gets the answer. */
    reload: () => Promise<void>;
}

/**
 * The DAO of a token (ui-kit's `resolveTokenDao`), one cached read per denom for the whole site. A failed
 * read is `unknown` once its retries are over; a DAO already found stays when a later re-read fails.
 */
export function useTokenDao(denom: string | undefined, services: TokenDaoServices = tokenDaoServices): TokenDaoState {
    const queryClient = useQueryClient();
    const {data, error, isLoading, refetch} = useQuery<TokenDao>({
        queryKey: tokenDaoKey(denom ?? ""),
        queryFn: async () => {
            const answer = await resolveTokenDao(denom!, services);
            if (answer.status === "unknown") throw new TokenDaoUnread(answer);
            return answer;
        },
        enabled: Boolean(denom),
        staleTime: STALE_TIME,
        retry: RETRIES,
    });

    const reload = useCallback(async () => {
        // A disabled query still runs on refetch.
        if (!denom) return;
        // A read on its way may be older than the transaction this reload follows. Drop it: refetch
        // alone would join a first read, and the admin read would join the one the page shares.
        await queryClient.cancelQueries({queryKey: tokenDaoKey(denom), exact: true});
        forgetPendingDenomAuthority(denom);
        await refetch();
    }, [denom, queryClient, refetch]);

    let tokenDao = data;
    // An old "no DAO" is not repeated after a failed re-read.
    if (error && (!data || data.status === "none")) {
        tokenDao = error instanceof TokenDaoUnread ? error.answer : {status: "unknown", reason: "dao-unread"};
    }

    return {tokenDao, isLoading, reload};
}
