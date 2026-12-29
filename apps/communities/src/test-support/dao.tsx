import type {ReactNode} from "react";
import BigNumber from "bignumber.js";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {
    type Asset, browserStorage, createSubDaoConsent, type Dao, type DaoParams, type DaoProposal, type DaoProposalResponse, type DaoStakeSource, type ProposalDeps, type ScanActivity, type StakeSource, type SubDaoConsentScan, withPageMemory,
} from "@bze/bze-ui-kit";

import {type DaoReads, DaoReadsProvider} from "@/hooks/token-site/useDaoReads";
import {TokenTxFeedProvider} from "@/hooks/token-site/useTokenLiveUpdates";

// Made-up DAOs of one token and in-memory reads, for the tests of the token site's DAO parts.

export const ALPHA = "factory/bze1rootdao/ualpha";
export const ALPHA_ASSET: Asset = {type: "factory", denom: ALPHA, decimals: 6, name: "AlphaTeam", ticker: "ALPHA", logo: "", stable: false, verified: false, supply: BigInt("1000000000000")};
export const WALLET = "bze1walletwalletwallet";

const HOUR = 3600;
/** Unix seconds; texts round down, so leave some slack ("in 14 hours" is 14.5). */
export const inHours = (hours: number): string => String(Math.round(Date.now() / 1000 + hours * HOUR));

const dao = (over: Partial<Dao>): Dao => ({
    pending_admin: "", description: "", members: [], electorate: null, created_at: "1793000000", admin_seq: "0", pending_admin_seq: "0",
    config: {
        min_quorum: "0.334000000000000000", threshold: "0.500000000000000000", voting_period: "172800s", allow_expedite: true, expedited_period: "86400s",
        expedite_quorum: "0.667000000000000000", expedite_threshold: "0.667000000000000000", open_submission: false, proposal_cost: null,
        proposal_deposit: null, deposit_refund_policy: "ALWAYS", cost_destination: "TREASURY", kept_deposit_destination: "TREASURY",
    },
    ...over,
}) as Dao;

/** The token's own DAO: ALPHA's stakers vote, nobody else controls it. */
export const ROOT = dao({
    id: "7", address: "bze1rootdaorootdaoroot", admin: "bze1rootdaorootdaoroot", type: "DAO_TYPE_STAKE", name: "AlphaTeam Council",
    description: "Looks after ALPHA. See https://alpha.example.", electorate: {sr_ids: [], dr_denom: ALPHA},
});
/** A member list the token's DAO runs. */
export const CREW = dao({id: "8", address: "bze1crewcrewcrewcrew", admin: ROOT.address, type: "DAO_TYPE_STATIC_LIST", name: "Alpha Dev Crew", members: [WALLET, "bze1membertwomembertwo", "bze1memberthreememberthree"]});
/** Run by the token's DAO, with nobody to vote yet. */
export const GRANTS = dao({id: "9", address: "bze1grantsgrantsgrants", admin: ROOT.address, type: "DAO_TYPE_STAKE", name: "Alpha Grants", electorate: {sr_ids: [], dr_denom: ""}});
/** One level further down: run by the crew. */
export const NESTED = dao({id: "10", address: "bze1nestednestednested", admin: CREW.address, type: "DAO_TYPE_STATIC_LIST", name: "Alpha Servers", members: [WALLET]});
/** Names the token's DAO as its admin, which never agreed: `WALLET` created it (see `DaoWorld.creators`). */
export const CLAIMS = dao({id: "12", address: "bze1claimsclaimsclaims", admin: ROOT.address, type: "DAO_TYPE_STATIC_LIST", name: "Official ALPHA Fund", members: [WALLET]});
/** Not below the token's DAO. */
export const STRANGER = dao({id: "11", address: "bze1strangerstranger", admin: "bze1strangerstranger", type: "DAO_TYPE_STATIC_LIST", name: "Strangers Club", members: [WALLET]});

export const proposal = (over: Partial<DaoProposal> = {}): DaoProposal => ({
    id: "20", dao_id: ROOT.id, proposer: WALLET, title: "Sell some ALPHA", summary: "", msgs: [], expedited: true, status: "VOTING", submit_height: "100",
    submit_time: inHours(-10), voting_end: inHours(14.5), pinned_config: ROOT.config, pinned_electorate: ROOT.electorate, pinned_denominator: "12500000000",
    pinned_deposit: null, yes: "5000000000", no: "1000000000", abstain: "0", cleanup_cursor: "0", ...over,
});

const POOL: StakeSource = {kind: "dr", stakingDenom: ALPHA, lockDays: 7, staked: "12500000000", own: "0"};

export const activityRow = (over: Partial<ScanActivity> = {}): ScanActivity => ({
    time: "2026-12-28T23:09:00Z", height: 500, tx_index: 0, tx_hash: "A".repeat(64), kind: "transfer", category: "received", is_signer: false, success: true,
    counterparty: {address: "bze1senderdersendersender", label: null, moniker: null}, deltas: [{denom: ALPHA, amount: "15000000000"}], msg_types: [], ...over,
});

const isoOf = (unixSeconds: string): string => new Date(Number(unixSeconds) * 1000).toISOString();

/** A proposal as BZE Scan lists it. */
const scanRow = (item: DaoProposal) => ({
    id: Number(item.id), dao_id: Number(item.dao_id), title: item.title, status: item.status.toLowerCase(), proposer: item.proposer, proposer_label: null,
    expedited: item.expedited, submit_time: isoOf(item.submit_time), voting_end: isoOf(item.voting_end), yes: item.yes, no: item.no, abstain: item.abstain,
    denominator: item.pinned_denominator, settled_height: null, message_types: [],
}) as Awaited<ReturnType<ProposalDeps["scan"]["listForDao"]>>["items"][number];

/** What stakes ALPHA: the holders pool, a program and one that unlocks too soon for a DAO; and one of another token. */
export const STAKING: DaoStakeSource[] = [
    {kind: "dr", id: ALPHA, stakingDenom: ALPHA, lock: 7, staked: "12500000000"},
    {kind: "sr", id: "0012", stakingDenom: ALPHA, lock: 14, staked: "0"},
    {kind: "sr", id: "0013", stakingDenom: ALPHA, lock: 3, staked: "800000000"},
    {kind: "sr", id: "0014", stakingDenom: "ubze", lock: 14, staked: "5"},
];

/** The chain's limits. */
export const PARAMS: DaoParams = {
    max_sr_per_dao: "5", max_static_members: "128", max_open_proposals: "10", max_msgs_per_proposal: "16", max_proposal_bytes: "20000", max_title_len: "140",
    max_summary_len: "5000", min_voting_period: "3600s", max_voting_period: "7776000s", execution_window: "1209600s", cleanup_batch_size: "100",
    dao_creation_fee: {denom: "ubze", amount: "50000000000"}, dao_creation_fee_destination: "burner", min_electorate_lock_days: 5, min_expedite_delay: "86400s",
};

/** ALPHA, as the chain has it: the token's DAO is its admin and can mint it. */
const ALPHA_METADATA = {
    description: "The token of AlphaTeam.", denom_units: [{denom: ALPHA, exponent: 0, aliases: []}, {denom: "ALPHA", exponent: 6, aliases: []}],
    base: ALPHA, display: "ALPHA", name: "AlphaTeam", symbol: "ALPHA", uri: "", uri_hash: "",
};

const unused = async (): Promise<never> => {
    throw new Error("not read by these tests");
};

const ALL = [ROOT, CREW, GRANTS, NESTED, STRANGER];

/** A DAO's creation as BZE Scan keeps it: a proposal's settle, whose messages hold who created it. */
const creationScan = (daos: Dao[], creators: Record<string, string>): SubDaoConsentScan => ({
    history: async (id) => ({
        items: [{
            height: 90, tx_index: 0, msg_index: 0, seq: 0, type: "EventDaoCreated", attrs: {id}, tx_hash: "C".repeat(64), time: "2026-10-26T00:00:00Z",
            message: {sender: WALLET, proposal_id: `90${id}`}, proposal_id: null,
        }],
        next_cursor: null,
        total: 1,
    }),
    proposal: async (proposalId) => {
        const created = daos.find((item) => `90${item.id}` === proposalId)!;
        return {msgs: [{"@type": "/bze.dao.MsgCreateDao", creator: creators[created.id] ?? created.admin, admin: created.admin}]};
    },
});

/** What the chain and BZE Scan answer; `over` replaces single reads. */
export interface DaoWorld {
    daos: Dao[];
    /** Who created a DAO, by its id; its admin when left out. */
    creators: Record<string, string>;
    /** Single reads of the DAOs' creations. */
    creationScan: Partial<SubDaoConsentScan>;
    proposals: Record<string, DaoProposal[]>;
    power: Record<string, string>;
    ballots: Record<string, "YES" | "NO" | "ABSTAIN">;
    /** What the chain adds to a proposal, by its id. */
    live: Record<string, Partial<Omit<DaoProposalResponse, "proposal">>>;
    /** Single reads of the proposals' list and pages. */
    proposalChain: Partial<ProposalDeps["chain"]>;
    proposalScan: Partial<ProposalDeps["scan"]>;
    chain: Partial<DaoReads["view"]["chain"]>;
    reads: Partial<DaoReads>;
}

export function daoReads(over: Partial<DaoWorld> = {}): DaoReads {
    const {daos = ALL, creators = {[CLAIMS.id]: WALLET}, proposals = {[ROOT.id]: [proposal()]}, power = {}, ballots = {}, live = {}, proposalChain = {}, proposalScan = {}, chain = {}, reads = {}} = over;
    const consent = createSubDaoConsent({...creationScan(daos, creators), ...over.creationScan});
    const byAddress = (address: string) => daos.find((item) => item.address === address) ?? null;
    const pathOf = (from: Dao): string[] => {
        const path = [from.address];
        for (let next = byAddress(from.admin); next && !path.includes(next.address); next = byAddress(next.admin)) path.push(next.address);
        return path;
    };

    const ballot = async (proposalId: string, voter: string) => (ballots[proposalId]
        ? {proposal_id: proposalId, voter, option: ballots[proposalId], weight: "1", shares: []}
        : null);
    const getDao = async (id: string) => daos.find((item) => item.id === id) ?? null;
    const getParams = async () => PARAMS;
    const balancesOf = async (address: string) => (address === ROOT.address ? [{denom: ALPHA, amount: "15000000000"}, {denom: "ubze", amount: "5000000000"}] : []);
    const getController = async (id: string) => {
        const path = pathOf(daos.find((item) => item.id === id)!);
        return {controller: path[path.length - 1], end_reason: "SELF_OWNED", path} as never;
    };
    const getDaoByAddress = async (address: string) => byAddress(address);
    const daosByAdmin = async (admin: string) => ({items: daos.filter((item) => item.admin === admin), nextKey: null});
    const getVotingPower = async (id: string) => ({
        current: power[id] ?? "0",
        proposals: (proposals[id] ?? []).map((item) => ({proposal_id: item.id, eligible_weight: power[id] ?? "0", shares: []})),
    }) as never;

    return {
        view: {
            chain: {
                getDao,
                getDaoByAddress,
                getParams,
                getController,
                getBalances: balancesOf,
                getOpenProposals: async (id) => proposals[id] ?? [],
                getStakeSources: async (electorate) => (electorate.dr_denom ? [POOL] : []),
                getVotingPower,
                ...chain,
            },
            scan: {daoDetail: async () => null, history: unused, votesByVoter: unused} as never,
        },
        directSubDaos: {daosByAdmin, consent},
        subDaoCounts: {
            chain: {getDaosByAdmin: daosByAdmin},
            scan: {
                listDaos: async ({admin}: { admin?: string }) => ({
                    items: daos.filter((item) => item.admin === admin).map((item) => ({id: Number(item.id), proposals_open: (proposals[item.id] ?? []).length})),
                    next_cursor: null,
                }),
            },
        } as never,
        activity: {activity: async () => ({items: [activityRow()], next_cursor: null, total: 1})},
        proposals: {
            chain: {
                getProposal: async (id) => {
                    const found = Object.values(proposals).flat().find((item) => item.id === id);
                    return found ? {
                        proposal: found, voting_ended: Number(found.voting_end) * 1000 <= Date.now(), retry_deadline: "0", expedite_settleable: false, ...live[id],
                    } : null;
                },
                getDao,
                getParams,
                getBallot: ballot,
                getBallots: async () => ({items: [], nextKey: null}),
                getVotingPower,
                getDaoProposals: async (id) => ({items: proposals[id] ?? [], nextKey: null}),
                getStakingDenom: async () => ALPHA,
                getStakes: async () => [],
                ...proposalChain,
            },
            scan: {
                listForDao: async (id) => ({items: (proposals[id] ?? []).map(scanRow), next_cursor: null, total: (proposals[id] ?? []).length, status_counts: null}),
                detail: async () => null,
                votes: async () => null,
                ...proposalScan,
            },
        },
        ballot,
        stakingRewardDenom: async () => ALPHA,
        programPrizes: async () => new Map([["0012", "ubze"]]),
        relations: {
            consent,
            chain: {
                getDao,
                getDaosByAdmin: daosByAdmin,
                getBalances: balancesOf,
                getStakeOptions: async () => [{kind: "dr", id: ALPHA, stakingDenom: ALPHA, lock: 7, staked: "12500000000", own: "0"}],
            },
            scan: {daosNominating: async () => []},
            tokens: {
                allMetadata: async () => [ALPHA_METADATA],
                authority: async () => ({admin: ROOT.address, mintable: true}),
                supply: async () => "210322000000",
                fees: async () => ({communityPool: "", transferFee: new BigNumber(0), gasSurcharge: new BigNumber(0)}),
                brandKit: async () => null,
            },
        },
        nominations: {getController, getDaoByAddress},
        daoSearch: null,
        transactions: {landing: async () => "notfound", events: async () => []},
        setup: {
            getParams,
            getSources: async () => STAKING,
            getDao,
            denomAdmin: async () => WALLET,
            stakingRewardDenom: async () => ALPHA,
            scan: {filtersSupported: async () => "yes", listDaos: async () => ({items: [], next_cursor: null, supported: true, total: null})},
            daoDetail: async () => null,
            landing: async () => "notfound",
            events: async () => [],
        },
        // A new one each time, as after a reload of the page.
        setupStorage: withPageMemory(browserStorage),
        ...reads,
    };
}

/** The providers the DAO parts need: a fresh cache, the given reads and no live feed. */
export function daoWrapper(reads: DaoReads) {
    const client = new QueryClient({defaultOptions: {queries: {retryDelay: 0}}});
    const feed = {subscribe: () => () => {}, loadPrograms: async () => []};

    return function Wrapper({children}: { children: ReactNode }) {
        return (
            <QueryClientProvider client={client}>
                <ChakraProvider value={defaultSystem}>
                    <TokenTxFeedProvider feed={feed}>
                        <DaoReadsProvider reads={reads}>{children}</DaoReadsProvider>
                    </TokenTxFeedProvider>
                </ChakraProvider>
            </QueryClientProvider>
        );
    };
}
