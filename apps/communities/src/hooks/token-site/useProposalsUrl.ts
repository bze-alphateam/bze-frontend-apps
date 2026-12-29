'use client';

import {useCallback} from "react";
import {useRouter, useSearchParams} from "next/navigation";
import {parseProposalsQuery, type ProposalFilter, type ProposalsQuery} from "@bze/bze-ui-kit";

import {tokenDaoPath} from "@/lib/token-activity/routes";

export interface ProposalsUrl {
    query: ProposalsQuery;
    /** Another page, as a new history entry: Back returns to the page before. */
    pushPage: (page: number) => void;
    /** Another page in place of this one (a page past the end goes to the last one). */
    replacePage: (page: number) => void;
    /** Another status, in place of this one and from its first page. */
    setFilter: (filter: ProposalFilter) => void;
}

/** The Proposals tab's status and page, kept in its address. `dao` is a SubDAO's id. */
export function useProposalsUrl(denom: string, dao: string | undefined): ProposalsUrl {
    const router = useRouter();
    const search = useSearchParams().toString();

    const go = useCallback((how: "push" | "replace", change: Partial<ProposalsQuery>) => {
        const {filter, page} = {...parseProposalsQuery(search), ...change};
        router[how](tokenDaoPath(denom, {dao, tab: "proposals", status: filter === "all" ? undefined : filter, page}), {scroll: false});
    }, [router, denom, dao, search]);

    return {
        query: parseProposalsQuery(search),
        pushPage: useCallback((page: number) => go("push", {page}), [go]),
        replacePage: useCallback((page: number) => go("replace", {page}), [go]),
        setFilter: useCallback((filter: ProposalFilter) => go("replace", {filter, page: 1}), [go]),
    };
}
