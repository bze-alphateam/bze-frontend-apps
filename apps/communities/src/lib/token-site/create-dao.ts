import {
    type DaoConfig,
    type DaoRulesDraft,
    daoRulesPresets,
    type DaoRulesPreset,
    daoSourceKey,
    daoSourceRows,
    type DaoStakeElectorate,
    type DaoStakeSource,
    type DaoSupplyOf,
    formatDaoDuration,
    formatRatio,
    pickTokenElectorate,
    plural,
    secondsOf,
    type TokenDaoSetup,
    type TokenElectorate,
} from "@bze/bze-ui-kit";

import {isPositive, type PrizeOf, sourceTitles, unlockText} from "./dao";

// The words and small models of "Create a DAO for T", on top of ui-kit's create logic.

export type CreateStep = "name" | "voters" | "rules" | "review";

export const CREATE_STEPS: { id: CreateStep; label: string; title: string }[] = [
    {id: "name", label: "Name", title: "What is it called?"},
    {id: "voters", label: "Voters", title: "Whose stake votes?"},
    {id: "rules", label: "Rules", title: "How are decisions made?"},
    {id: "review", label: "Review", title: "Review"},
];

type Sources = Pick<TokenDaoSetup, "sources" | "params">;

/** What of T's staking can vote in its DAO: the DAO starts with the sources that have stake. */
export function startingVoters(denom: string, {sources, params}: Sources): Pick<TokenElectorate, "electorate" | "hasSources" | "live"> {
    const {hasSources, live} = pick(denom, sources, params);
    const {electorate} = pick(denom, sources.filter((source) => isPositive(source.staked)), params);
    return {electorate, hasSources, live};
}

function pick(denom: string, sources: readonly DaoStakeSource[], params: Sources["params"]): TokenElectorate {
    const pool = sources.find((source) => source.kind === "dr");
    return pickTokenElectorate({
        denom,
        rewards: sources.filter((source) => source.kind === "sr").map((source) => ({
            reward_id: source.id, staking_denom: source.stakingDenom, lock: source.lock, staked_amount: source.staked,
        })),
        denomReward: pool && {staking_denom: pool.stakingDenom, lock: pool.lock, staked_amount: pool.staked},
        params,
    });
}

/** "5 days or more", the shortest unlock time of a DAO's voters. */
export const longEnough = (days: number): string => `${days} ${plural(days, "day", "days")} or more`;

/** What is said while T has staking that can vote and nothing is staked in it; T may still be staked where it can't. */
export function nobodyStakes(denom: string, ticker: string, {sources, params}: Sources): { title: string; text: string } {
    const own = sources.filter((source) => source.stakingDenom === denom);
    if (!own.some((source) => isPositive(source.staked))) {
        return {title: `Nobody stakes ${ticker} yet`, text: `Someone has to stake ${ticker} before a DAO can start.`};
    }
    const days = params.min_electorate_lock_days;
    const voting = own.filter((source) => source.lock >= days);
    const places = [
        ...(voting.some((source) => source.kind === "dr") ? ["the holders pool"] : []),
        ...(voting.some((source) => source.kind === "sr") ? [`a program with an unlock time of ${longEnough(days)}`] : []),
    ];
    return {title: `No ${ticker} is staked where it can vote yet`, text: `Stake ${ticker} in ${places.join(" or ")} before a DAO can start.`};
}

export interface VoterOption {
    key: string;
    source: DaoStakeSource;
    title: string;
    sub: string;
    selected: boolean;
    disabled: boolean;
}

/** The staking of T to pick the voters from; what can't vote comes last, with why. */
export function voterOptions(
    {sources, params, electorate, denom, ticker, prizeOf}: Sources & { electorate: DaoStakeElectorate; denom: string; ticker: string; prizeOf: PrizeOf },
): VoterOption[] {
    const tooShort = (source: DaoStakeSource) => source.lock < params.min_electorate_lock_days;
    const rows = daoSourceRows({sources, electorate, params, lockedDenom: denom, tickerOf: () => ticker});
    const sorted = [...rows.filter((row) => !tooShort(row)), ...rows.filter(tooShort)];
    const titles = sourceTitles(sorted, prizeOf, (prize) => `Fixed-term program, pays ${prize}`);

    return sorted.map((row, i) => ({
        key: daoSourceKey(row),
        source: row,
        title: titles[i],
        sub: tooShort(row)
            ? `Unlocks in ${row.lock} ${plural(row.lock, "day", "days")}. A DAO needs ${params.min_electorate_lock_days} or more.`
            : row.disabledReason ? `A DAO can vote with at most ${params.max_sr_per_dao} ${plural(Number(params.max_sr_per_dao), "program", "programs")}.` : unlockText({lockDays: row.lock}),
        selected: row.selected,
        // What is picked can always be dropped.
        disabled: Boolean(row.disabledReason) && !row.selected,
    }));
}

/** The picked sources in one line: "Holders pool, Fixed-term program (BZE)". */
export function votersNames(sources: readonly DaoStakeSource[], {sr_ids, dr_denom}: DaoStakeElectorate, prizeOf: PrizeOf): string {
    const picked = sources.filter((source) => (source.kind === "dr" ? source.id === dr_denom : sr_ids.includes(source.id)));
    return sourceTitles(picked, prizeOf).join(", ");
}

const PRESET_LINES: [id: string, line: string][] = [
    ["token-community", "For many voters"],
    ["simple-majority", "Calm and predictable"],
    ["small-council", "3-15 people who act fast"],
];

/** The rules to start from, the one for a token first. */
export function rulesPresets(denom: string, supplyOf: DaoSupplyOf): DaoRulesPreset[] {
    const presets = daoRulesPresets({stake: true, depositDenom: denom, supplyOf});
    return PRESET_LINES.flatMap(([id, line]) => presets.filter((preset) => preset.id === id).map((preset) => ({...preset, line})));
}

export const REFUNDS: { value: DaoRulesDraft["refundPolicy"]; label: string }[] = [
    {value: "ONLY_PASSED", label: "Only if it passes"},
    {value: "ALWAYS", label: "Always"},
    {value: "NEVER", label: "Never"},
];
export const KEPT_DEPOSITS: { value: DaoRulesDraft["keptDepositDestination"]; label: string }[] = [
    {value: "TREASURY", label: "The DAO's treasury"},
    {value: "BURN", label: "Burned"},
];

const REFUND_WORDS: Record<DaoConfig["deposit_refund_policy"], string> = {
    ONLY_PASSED: "Back only if it passes", ALWAYS: "Always comes back", NEVER: "Never comes back",
};

const durationWords = (duration: string): string => {
    const seconds = secondsOf(duration);
    return seconds === null ? duration : formatDaoDuration(seconds);
};

export interface ReviewRow {
    id: string;
    label: string;
    value: string;
    sub?: string;
}

/** The rules that get signed, a row each. */
export function rulesRows(config: DaoConfig, formatCoin: (coin: { denom: string; amount: string }) => string): ReviewRow[] {
    const {proposal_cost: cost, proposal_deposit: deposit} = config;
    return [
        {id: "turnout", label: "Turnout", value: formatRatio(config.min_quorum)},
        {id: "yes", label: "Yes", value: `More than ${formatRatio(config.threshold)} of voters`},
        {id: "voting-time", label: "Voting time", value: durationWords(config.voting_period)},
        config.allow_expedite
            ? {id: "expedited", label: "Expedited", value: durationWords(config.expedited_period), sub: `Early with more than ${formatRatio(config.expedite_threshold)} of all voting power`}
            : {id: "expedited", label: "Expedited", value: "Not allowed"},
        {id: "who", label: "Who can propose", value: config.open_submission ? "Anyone" : "Only stakers"},
        cost
            ? {id: "cost", label: "Proposal cost", value: formatCoin(cost), sub: config.cost_destination === "BURN" ? "Burned" : "Goes to the DAO's treasury"}
            : {id: "cost", label: "Proposal cost", value: "None"},
        deposit
            ? {id: "deposit", label: "Proposal deposit", value: formatCoin(deposit), sub: REFUND_WORDS[config.deposit_refund_policy]}
            : {id: "deposit", label: "Proposal deposit", value: "None"},
    ];
}
