import {
    categoryWord,
    type Dao,
    type DaoProposal,
    type DaoType,
    type DaoVoteOption,
    type DaoVotingPowerResponse,
    formatDay,
    formatRelative,
    membersCount,
    noWeightView,
    optionLabel,
    percentDown,
    plural,
    type ProposalRow,
    rowFromChain,
    rowStatus,
    rowWhen,
    type ScanActivity,
    type StakeSource,
    type TreasuryView,
    truncateAddress,
    turnoutShare,
    whenLine,
    yesShare,
} from "@bze/bze-ui-kit";

// The words and small models of the token site's DAO section and DAO page, on top of ui-kit's
// shared DAO logic.

export type DaoTab = "overview" | "proposals" | "treasury" | "subdaos";

/** The DAO page's tabs, in their order. */
export const DAO_TABS: { id: DaoTab; label: string }[] = [
    {id: "overview", label: "Overview"},
    {id: "proposals", label: "Proposals"},
    {id: "treasury", label: "Treasury"},
    {id: "subdaos", label: "SubDAOs"},
];

/** A `?tab=` value as a tab: anything missing or unknown is Overview. */
export const parseDaoTab = (value: string | null | undefined): DaoTab =>
    DAO_TABS.find((tab) => tab.id === value)?.id ?? "overview";

/**
 * The accounts from a DAO up to the token's own DAO (`root`), both included, out of the admin chain the
 * chain walked (`path`, starting at the DAO). Null when `root` isn't above it: not one of the token's
 * DAOs. Two DAOs can administer each other, so the walk stops at the first `root`.
 */
export function lineageTo(path: readonly string[], root: string): string[] | null {
    const end = path.indexOf(root);
    return end === -1 ? null : path.slice(0, end + 1);
}

type Voters = Pick<Dao, "type" | "members" | "electorate">;

/** Nobody can vote in the DAO: an empty member list, or no staking source. Its admin acts for it. */
export const hasNoVoters = ({type, members, electorate}: Voters): boolean =>
    type === "DAO_TYPE_STATIC_LIST"
        ? members.length === 0
        : (electorate?.sr_ids ?? []).length === 0 && !electorate?.dr_denom;

/** Who votes in a DAO that has voters: "3 members", "ALPHA stakers", or "Stakers" while the token isn't known. */
export function votersText(dao: Voters, tickers: readonly string[]): string {
    if (dao.type === "DAO_TYPE_STATIC_LIST") return membersCount(dao.members.length);
    return tickers.length > 0 ? `${[...new Set(tickers)].join(", ")} stakers` : "Stakers";
}

const endOf = (row: ProposalRow): number => (row.votingEnd ? new Date(row.votingEnd).getTime() : Number.POSITIVE_INFINITY);

/** The proposals in voting as rows, the soonest end first (so the ones waiting to be settled lead). */
export const openRows = (proposals: readonly DaoProposal[]): ProposalRow[] =>
    proposals.map(rowFromChain).sort((a, b) => endOf(a) - endOf(b));

/** The one proposal the token page shows: the next to end that can still be voted on, else one waiting to be settled. */
export const featuredRow = (rows: readonly ProposalRow[], nowMs: number): ProposalRow | undefined =>
    rows.find((row) => rowStatus(row, nowMs).key === "voting") ?? rows[0];

/**
 * A share at one decimal, still rounded down ("83.33%" is "83.3%"), as the token site writes them. A share
 * under 0.1% keeps its second decimal, so it doesn't read as nothing.
 */
export const oneDecimal = (share: string): string => {
    const digits = /^(\d+)\.(\d)\d%$/.exec(share);
    if (!digits || (digits[1] === "0" && digits[2] === "0")) return share;
    return digits[2] === "0" ? `${digits[1]}%` : `${digits[1]}.${digits[2]}%`;
};

/** The line under a proposal's title: "Ends in 14 hours · 83.3% yes · 48% turnout", "Ends in 20 hours · 1 of 3 voted". */
export function proposalLine(row: ProposalRow, type: DaoType, nowMs: number): string {
    const when = rowStatus(row, nowMs).key === "settle"
        ? "Voting ended"
        : whenLine(row, nowMs, formatRelative(row.votingEnd, nowMs), formatDay(row.votingEnd));
    if (!row.tally) return when;

    const {yes, no, abstain, denominator} = row.tally;
    if (type === "DAO_TYPE_STATIC_LIST") {
        return `${when} · ${BigInt(yes) + BigInt(no) + BigInt(abstain)} of ${denominator} voted`;
    }
    const decided = BigInt(yes) + BigInt(no) > BigInt(0);
    return [when, ...(decided ? [`${oneDecimal(yesShare(row.tally))} yes`] : []), `${oneDecimal(turnoutShare(row.tally))} turnout`].join(" · ");
}

/** The list's "Yes · turnout" cell: "83.3% · 48%"; a dash for what there is nothing to say about. */
export const shareLine = (tally: ProposalRow["tally"]): string =>
    tally ? `${oneDecimal(yesShare(tally))} · ${oneDecimal(turnoutShare(tally))}` : "—";

/**
 * The list's When: "Ends in 14 hours" while it votes, then only the day it closed ("2 Dec 2026"). `closed` are the
 * close times read for the rows on screen. Empty while the day isn't known: the planned end is never shown for it.
 */
export function closedOrEnds(row: ProposalRow, nowMs: number, closed: Record<string, string> | "loading"): string {
    if (row.status === "VOTING") return rowWhen(row, nowMs, closed);
    if (closed !== "loading" && closed[row.id]) return formatDay(closed[row.id]);
    // Cancelled or settled early, maybe: only its close time tells the day.
    if (row.status === "CANCELLED" || row.expedited) return "";
    return endOf(row) <= nowMs ? formatDay(row.votingEnd) : "";
}

/** What the wallet did, or can do, on an open proposal. `unknown`: not read, so nothing is said. */
export type MyVoteOn =
    | { kind: "voted" | "not-voted" | "cannot"; text: string }
    | { kind: "unknown" };

/** `voted` is the wallet's option on the proposal: null without a ballot, undefined when it could not be read. */
export function myVoteOn(
    dao: Pick<Dao, "type" | "name">,
    proposalId: string,
    power: DaoVotingPowerResponse | undefined,
    voted: DaoVoteOption | null | undefined,
): MyVoteOn {
    if (voted) return {kind: "voted", text: `Voted ${optionLabel(voted).toLowerCase()}`};
    const entry = power?.proposals.find((p) => p.proposal_id === proposalId);
    if (!power || !entry) return {kind: "unknown"};
    if (!isPositive(entry.eligible_weight)) return {kind: "cannot", text: noWeightView(dao.type, dao.name, power.current).pill};
    return voted === null ? {kind: "not-voted", text: "Not voted"} : {kind: "unknown"};
}

export const isPositive = (amount: string): boolean => /[1-9]/.test(amount);

/** The wallet's share of the voting power ("20%"); undefined without any voting power to share. */
export const powerShare = (current: string, total: string): string | undefined =>
    isPositive(total) ? oneDecimal(percentDown(current, total)) : undefined;

/** A treasury in one value: its USD total, the only token of an unpriced one ("2,000 ALPHA"), or "Empty". */
export function treasuryText({rows, total}: Pick<TreasuryView, "rows" | "total">): string {
    if (rows.length === 0) return "Empty";
    if (total) return total;
    return rows.length === 1 ? `${rows[0].amount} ${rows[0].ticker}` : `${rows.length} tokens`;
}

/** The ticker a reward program pays, once known. */
export type PrizeOf = (rewardId: string) => string | undefined;

/**
 * Reward programs named together, by what they pay: "Fixed-term program (BZE)". The number stands in for a prize
 * that isn't known, and tells programs with the same prize apart: "Fixed-term program (BZE) #12".
 */
export function programTitles(rewardIds: readonly string[], prizeOf?: PrizeOf, named = (prize: string) => `Fixed-term program (${prize})`): string[] {
    const prizes = rewardIds.map((id) => prizeOf?.(id));
    return rewardIds.map((id, i) => {
        const n = Number(id);
        const number = `#${Number.isSafeInteger(n) ? n : id}`;
        const prize = prizes[i];
        if (!prize) return `Fixed-term program ${number}`;
        const shared = prizes.filter((other) => other === prize).length > 1;
        return `${named(prize)}${shared ? ` ${number}` : ""}`;
    });
}

/** The voting sources of a DAO as the token site's Stake section names them. */
export function sourceTitles(sources: readonly ({ kind: "dr" } | { kind: "sr"; id: string })[], prizeOf?: PrizeOf, named?: (prize: string) => string): string[] {
    const programs = sources.flatMap((source) => (source.kind === "sr" ? [source.id] : []));
    const titles = programTitles(programs, prizeOf, named);
    return sources.map((source) => (source.kind === "dr" ? "Holders pool" : titles[programs.indexOf(source.id)]));
}

export const unlockText = ({lockDays}: Pick<StakeSource, "lockDays">): string => `${lockDays} ${plural(lockDays, "day", "days")} to unlock`;

/** An activity row's title and the account on the other side ("Received from", "bze1n6…r5nx5"). */
export function activityWords(row: Pick<ScanActivity, "category" | "counterparty">, nameOf: (address: string) => string | undefined): { title: string; who?: string } {
    const {category, counterparty} = row;
    if (!counterparty) return {title: categoryWord(category)};

    const title = category === "received" ? "Received from" : category === "sent" ? "Sent to" : categoryWord(category);
    return {title, who: counterparty.label?.name || counterparty.moniker || nameOf(counterparty.address) || truncateAddress(counterparty.address)};
}
