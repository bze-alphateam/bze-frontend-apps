'use client';

import {createContext, createElement, type ReactNode, useCallback, useContext} from "react";
import {useQuery, useQueryClient} from "@tanstack/react-query";
import {
    browserStorage,
    type ConsentedSubDaosServices,
    type Dao,
    type DaoBallot,
    type DaoSearchClient,
    type DaoVoteOption,
    type DaoView,
    type DaoViewDeps,
    type DaoVotingPowerResponse,
    defaultTokenDaoServices,
    getStakingRewards,
    getTxEvents,
    getTxLanding,
    type KeyValueStorage,
    liveConsentedSubDaos,
    liveDaoSearch,
    liveDaoViewDeps,
    liveNominationChain,
    liveProposalDeps,
    liveRelationDeps,
    liveSubDaoConsent,
    liveSubDaoDeps,
    liveTokenDaoSetupDeps,
    liveTreasuryScan,
    loadDaoExtras,
    loadDaoView,
    loadPendingAt,
    loadSubDaoCounts,
    loadTokenDaoSetup,
    loadVotingPower,
    type NominationChain,
    type Part,
    proposalCounter,
    type ProposalDeps,
    type RelationDeps,
    type SubDaoDeps,
    type TokenDaoSetup,
    type TokenDaoSetupDeps,
    tokenDaoTxKey,
    type TreasuryScan,
} from "@bze/bze-ui-kit";

import {SUB_DAOS_KEY} from "@/hooks/token-site/useSubDaos";
import {tokenDaoKey} from "@/hooks/token-site/useTokenDao";
import {forgetPendingDenomAuthority} from "@/lib/token-site/denom-authority";

/** Everything the DAO section and the DAO page read, injected so tests need no network. */
export interface DaoReads {
    view: DaoViewDeps;
    /** The DAOs a DAO runs, and whether it created or accepted them: anyone can name it as an admin. */
    directSubDaos: ConsentedSubDaosServices;
    /** The open proposals of the SubDAOs. */
    subDaoCounts: SubDaoDeps;
    /** The money that moved in and out of a treasury. */
    activity: TreasuryScan;
    /** The lists and the pages of proposals, and what a transaction on one needs. */
    proposals: ProposalDeps;
    /** A wallet's vote on a proposal; null when it has none. */
    ballot: (proposalId: string, voter: string) => Promise<DaoBallot | null>;
    /** The denom a reward program stakes. Throws when it could not be read. */
    stakingRewardDenom: (rewardId: string) => Promise<string>;
    /** The denom each reward program pays, by the program's id. */
    programPrizes: () => Promise<ReadonlyMap<string, string>>;
    /** What a new proposal can act on: the SubDAOs, the nominations, the staking programs and the tokens. */
    relations: RelationDeps;
    /** Whether a nomination can still be accepted. */
    nominations: NominationChain;
    /** Finds a DAO by its name; null for addresses only. */
    daoSearch: DaoSearchClient | null;
    /** What became of a transaction: whether it landed, and its events. */
    transactions: { landing: typeof getTxLanding; events: typeof getTxEvents };
    /** What giving the token a DAO takes: the chain's limits, the token's staking and the DAO its admin may have created already. */
    setup: TokenDaoSetupDeps;
}

export const liveDaoReads: DaoReads = {
    view: {
        ...liveDaoViewDeps,
        // The proposal pages' treasury read throws on a failure, where the DAO view's answers an empty
        // list: a treasury that could not be read must not look empty.
        chain: {...liveDaoViewDeps.chain, getBalances: liveProposalDeps.treasury ?? liveDaoViewDeps.chain.getBalances},
    },
    directSubDaos: liveConsentedSubDaos,
    subDaoCounts: liveSubDaoDeps,
    activity: liveTreasuryScan,
    proposals: liveProposalDeps,
    ballot: liveProposalDeps.chain.getBallot,
    stakingRewardDenom: defaultTokenDaoServices.stakingRewardDenom,
    programPrizes: async () => new Map((await getStakingRewards()).list.map((program) => [program.reward_id, program.prize_denom])),
    relations: {...liveRelationDeps, consent: liveSubDaoConsent},
    nominations: liveNominationChain,
    daoSearch: liveDaoSearch,
    transactions: {landing: getTxLanding, events: getTxEvents},
    setup: liveTokenDaoSetupDeps,
};

const DaoReadsContext = createContext<DaoReads>(liveDaoReads);

/** Swaps what the DAO parts of the site read from (tests); the app reads the chain and BZE Scan. */
export function DaoReadsProvider({reads, children}: { reads: DaoReads; children: ReactNode }) {
    return createElement(DaoReadsContext.Provider, {value: reads}, children);
}

export const useDaoReads = (): DaoReads => useContext(DaoReadsContext);

const ROOT_KEY = ["token-site", "dao"] as const;
const STALE_TIME = 30_000;
const RETRIES = 2;
// Same cadence as the holders pool and the reward programs.
const RELOAD_INTERVAL = 150_000;

const newer = <T>(previous: Part<T> | undefined, next: Part<T>): Part<T> => (next.ok || !previous?.ok ? next : previous);

/** The view just read, with the parts it failed to read taken from the one shown before. */
const keepReadParts = (previous: DaoView | null | undefined, next: DaoView): DaoView => (previous ? {
    ...next,
    params: newer(previous.params, next.params),
    controller: newer(previous.controller, next.controller),
    treasury: newer(previous.treasury, next.treasury),
    openProposals: newer(previous.openProposals, next.openProposals),
    sources: newer(previous.sources, next.sources),
} : next);

export interface DaoViewState {
    /** Undefined while it loads or when it could not be read; null when the chain has no such DAO. */
    view: DaoView | null | undefined;
    isError: boolean;
    reload: () => void;
}

/** One DAO as its page shows it (ui-kit's `loadDaoView`), cached for the whole site and read again every few minutes. */
export function useDaoView(id: string | undefined): DaoViewState {
    const {view: deps} = useDaoReads();
    const queryClient = useQueryClient();
    const queryKey = [...ROOT_KEY, "view", id ?? ""];
    const {data, isError, refetch} = useQuery<DaoView | null>({
        queryKey,
        queryFn: async () => {
            const result = await loadDaoView(deps, id!);
            return result.state === "ok" ? keepReadParts(queryClient.getQueryData<DaoView | null>(queryKey), result.view) : null;
        },
        enabled: Boolean(id),
        staleTime: STALE_TIME,
        refetchInterval: RELOAD_INTERVAL,
        retry: RETRIES,
    });

    return {view: data, isError: isError && data === undefined, reload: useCallback(() => void refetch(), [refetch])};
}

export interface MyDaoPower {
    /** Undefined without a wallet, while it loads and when it could not be read. */
    power: DaoVotingPowerResponse | undefined;
    isError: boolean;
    /** The wallet's option on an open proposal: null without a vote, undefined when not known. */
    votedOn: (proposalId: string) => DaoVoteOption | null | undefined;
    reload: () => void;
}

/** The wallet's voting power in a DAO and its votes on the open proposals, from the chain. */
export function useMyDaoPower(daoId: string, wallet: string | undefined, openIds: readonly string[]): MyDaoPower {
    const {view: deps, ballot} = useDaoReads();
    const power = useQuery({
        queryKey: [...ROOT_KEY, "power", daoId, wallet ?? ""],
        queryFn: async () => {
            const answer = await loadVotingPower(deps, daoId, wallet!);
            if (!answer) throw new Error(`the node has no voting power for DAO ${daoId}`);
            return answer;
        },
        enabled: Boolean(wallet),
        staleTime: STALE_TIME,
        refetchInterval: RELOAD_INTERVAL,
        retry: RETRIES,
    });
    const votes = useQuery({
        queryKey: [...ROOT_KEY, "votes", wallet ?? "", ...openIds],
        // A vote that could not be read is left out, so it stays unknown.
        queryFn: async () => new Map((await Promise.all(openIds.map(async (id): Promise<[string, DaoVoteOption | null][]> => {
            try {
                return [[id, (await ballot(id, wallet!))?.option ?? null]];
            } catch {
                return [];
            }
        }))).flat()),
        enabled: Boolean(wallet) && openIds.length > 0,
        staleTime: STALE_TIME,
        refetchInterval: RELOAD_INTERVAL,
    });

    const {refetch} = power;
    return {
        power: power.data,
        isError: power.isError && !power.data,
        votedOn: (proposalId) => votes.data?.get(proposalId),
        reload: useCallback(() => void refetch(), [refetch]),
    };
}

/** The open proposals of the DAOs `dao` runs, by DAO id; undefined until BZE Scan answered. */
export function useSubDaoCounts(dao: Pick<Dao, "address">, hasSubDaos: boolean): ReadonlyMap<string, number> | undefined {
    const {subDaoCounts} = useDaoReads();

    return useQuery({
        queryKey: [...ROOT_KEY, "sub-dao-counts", dao.address],
        queryFn: () => loadSubDaoCounts(subDaoCounts, dao),
        enabled: hasSubDaos,
        staleTime: STALE_TIME,
    }).data;
}

/**
 * How many of a DAO's proposals are open, out of how many ("1/5"); "0" for a DAO that never had one. Without
 * BZE Scan only the chain's open ones; undefined while neither is known.
 */
export function useProposalCount({dao, openProposals}: Pick<DaoView, "dao" | "openProposals">): string | undefined {
    const {view: deps} = useDaoReads();
    const {data} = useQuery({
        queryKey: [...ROOT_KEY, "extras", dao.id],
        queryFn: () => loadDaoExtras(deps, dao.id),
        staleTime: STALE_TIME,
        refetchInterval: RELOAD_INTERVAL,
        retry: false,
    });

    const counter = proposalCounter(data, openProposals);
    return counter ? (counter.total === 0 ? "0" : counter.label) : undefined;
}

/** What the DAOs' voters stake, by DAO id: the denoms known so far (a reward program's is read by its id). */
export function useVoterDenoms(daos: readonly Dao[]): (dao: Dao) => string[] {
    const {stakingRewardDenom} = useDaoReads();
    const ids = [...new Set(daos.flatMap((dao) => dao.electorate?.sr_ids ?? []))].sort();
    const {data} = useQuery({
        queryKey: [...ROOT_KEY, "program-denoms", ...ids],
        queryFn: async () => new Map((await Promise.all(ids.map(async (id): Promise<[string, string][]> => {
            try {
                return [[id, await stakingRewardDenom(id)]];
            } catch {
                return [];
            }
        }))).flat()),
        enabled: ids.length > 0,
        staleTime: STALE_TIME,
    });

    return ({electorate}) => {
        const denoms = [electorate?.dr_denom, ...(electorate?.sr_ids ?? []).map((id) => data?.get(id))];
        return [...new Set(denoms.filter((denom): denom is string => Boolean(denom)))];
    };
}

/** The denom a reward program pays, for the programs in `ids`; undefined while it isn't known. */
export function useProgramPrizes(ids: readonly string[]): (rewardId: string) => string | undefined {
    const {programPrizes} = useDaoReads();
    const {data} = useQuery({
        queryKey: [...ROOT_KEY, "program-prizes"],
        queryFn: programPrizes,
        enabled: ids.length > 0,
        staleTime: STALE_TIME,
    });

    return (rewardId) => data?.get(rewardId);
}

/** The balances of a DAO's account, for a list of DAOs. */
export function useDaoTreasury(address: string) {
    const {view: {chain}} = useDaoReads();

    return useQuery({
        queryKey: [...ROOT_KEY, "treasury", address],
        queryFn: () => chain.getBalances(address),
        staleTime: STALE_TIME,
        retry: RETRIES,
    });
}

const heldInPage = new Map<string, string>();

/** Where the transactions that give a token its DAO are remembered: the browser's storage, else this page only. */
export const setupStorage = (): KeyValueStorage => browserStorage() ?? {
    getItem: (key) => heldInPage.get(key) ?? null,
    setItem: (key, value) => void heldInPage.set(key, value),
    removeItem: (key) => void heldInPage.delete(key),
};

export interface TokenDaoSetupState {
    /** Undefined while it loads and when it could not be read. */
    setup: TokenDaoSetup | undefined;
    /** The last read failed: whether there is a DAO already is not known, whatever was read before. */
    isError: boolean;
    isFetching: boolean;
    reload: () => Promise<unknown>;
}

/** Where the token's admin (`wallet`) stands with giving it a DAO. Only ever read for the admin. */
export function useTokenDaoSetup(denom: string, wallet: string): TokenDaoSetupState {
    const {setup: deps} = useDaoReads();
    const {data, isError, isFetching, refetch} = useQuery<TokenDaoSetup>({
        queryKey: [...ROOT_KEY, "setup", denom, wallet],
        queryFn: () => loadTokenDaoSetup({denom, creator: wallet, sentHash: loadPendingAt(setupStorage(), tokenDaoTxKey(denom, wallet))?.hash ?? null}, deps),
        // Read again on every page that shows it: staking or creating the DAO changes it.
        staleTime: 0,
        // Not when the wallet's window closes, in the middle of a form.
        refetchOnWindowFocus: false,
        retry: RETRIES,
    });

    return {setup: data, isError, isFetching, reload: refetch};
}

/** Reads everything about the site's DAOs that is on screen again (after a transaction). */
export function useReloadDaos(): () => Promise<void> {
    const queryClient = useQueryClient();

    return useCallback(() => queryClient.invalidateQueries({queryKey: ROOT_KEY}), [queryClient]);
}

/**
 * Reads the site's DAOs again after a transaction on one of their proposals, which can change more than the
 * DAO itself: who the token's admin is, and which DAOs there are below it.
 */
export function useReloadAfterProposalTx(denom: string): () => Promise<void> {
    const queryClient = useQueryClient();

    return useCallback(async () => {
        // A read on its way may be older than the transaction.
        forgetPendingDenomAuthority(denom);
        await Promise.all([ROOT_KEY, tokenDaoKey(denom), SUB_DAOS_KEY].map((queryKey) => queryClient.invalidateQueries({queryKey})));
    }, [denom, queryClient]);
}
