// BZE Scan's Hall of Fame (`GET /api/v1/validators/hall-of-fame`), read as is:
// the staking app never decides who qualifies, it shows the members Scan
// returns, in Scan's order, and words the rule from the `rules` object Scan
// sends with them. Explorers on different versions may send more or fewer
// fields, so every field is optional here and a clause is only worded when
// its value is there.

export interface HallOfFameRules {
    /** How many of the last proposals whose voting ended a member voted on. */
    proposals?: number;
    /** The most blocks a member missed of the signing window. */
    max_missed_blocks?: number;
    /** The slashing signing window, in blocks. */
    signed_blocks_window?: number;
    /** How soon after the upgrade halt a member came back, in seconds. */
    max_seconds_back?: number;
    /** The upgrade members came back from in time; absent while Scan has decided none. */
    upgrade?: {name: string};
}

export interface HallOfFameMember {
    operator_address: string;
    missed_blocks: number | null;
    signed_blocks_window: number | null;
    recent_votes: {voted: number; of: number} | null;
}

export interface HallOfFame {
    /** The members, in the order Scan returned them. */
    items: HallOfFameMember[];
    rules: HallOfFameRules;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const finite = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function parseRules(raw: unknown): HallOfFameRules {
    if (!isRecord(raw)) return {};
    const rules: HallOfFameRules = {};
    const proposals = finite(raw.proposals);
    const maxMissed = finite(raw.max_missed_blocks);
    const window = finite(raw.signed_blocks_window);
    const secondsBack = finite(raw.max_seconds_back);
    if (proposals !== undefined) rules.proposals = proposals;
    if (maxMissed !== undefined) rules.max_missed_blocks = maxMissed;
    if (window !== undefined) rules.signed_blocks_window = window;
    if (secondsBack !== undefined) rules.max_seconds_back = secondsBack;
    if (isRecord(raw.upgrade) && typeof raw.upgrade.name === "string" && raw.upgrade.name !== "") {
        rules.upgrade = {name: raw.upgrade.name};
    }
    return rules;
}

function parseMember(raw: unknown): HallOfFameMember | null {
    if (!isRecord(raw) || typeof raw.operator_address !== "string" || raw.operator_address === "") return null;
    const votes = raw.recent_votes;
    const voted = isRecord(votes) ? finite(votes.voted) : undefined;
    const of = isRecord(votes) ? finite(votes.of) : undefined;
    return {
        operator_address: raw.operator_address,
        missed_blocks: finite(raw.missed_blocks) ?? null,
        signed_blocks_window: finite(raw.signed_blocks_window) ?? null,
        recent_votes: voted !== undefined && of !== undefined ? {voted, of} : null,
    };
}

/** Scan's answer as the app reads it, each validator once (its first item). Throws when it holds no list of members. */
export function parseHallOfFame(body: unknown): HallOfFame {
    if (!isRecord(body) || !Array.isArray(body.items)) throw new Error("BZE Scan sent no Hall of Fame list");
    const seen = new Set<string>();
    const items: HallOfFameMember[] = [];
    for (const member of body.items.map(parseMember)) {
        if (!member || seen.has(member.operator_address)) continue;
        seen.add(member.operator_address);
        items.push(member);
    }
    return {items, rules: parseRules(body.rules)};
}

/** `10000` → `10,000`, as BZE Scan's `formatCount` (ui/src/lib/format.ts) writes counts. */
const count = (n: number) => new Intl.NumberFormat("en-US").format(n);

/** `1, "block"` → `1 block`; `3, "block"` → `3 blocks`. */
const countOf = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? "" : "s"}`;

/** `1, "proposal"` → `the last proposal`; `4, "proposal"` → `the last 4 proposals`. */
const theLast = (n: number, noun: string) => (n === 1 ? `the last ${noun}` : `the last ${countOf(n, noun)}`);

/** `600` → `10 minutes`, `60` → `1 minute`, `90` → `90 seconds`. */
const duration = (seconds: number) =>
    seconds >= 60 && seconds % 60 === 0 ? countOf(seconds / 60, "minute") : countOf(seconds, "second");

// The sentences below are worded as BZE Scan's UI words them; keep them in step by hand:
// - the rule: ui/src/components/validators/validators-page.tsx (`HallOfFameList`, the intro);
// - the fallback and the badge's lines: ui/src/components/validators/hall-of-fame.tsx (`CrownMark`)
//   and ui/src/render/validators.ts (`fameMissedText`, `recentVotesText`).
// "Active" is hand-copied: Scan only lists bonded, unjailed validators, which `rules` doesn't state.

/** What the section says when `rules` holds nothing to word (the explorer's crown card). */
const HALL_OF_FAME_FALLBACK = "Active validators that vote on the latest proposals and almost never miss a block.";

/**
 * The rule in one sentence, built only from the values `rules` holds: "Active validators that voted on
 * every one of the last 4 proposals, whatever their vote, missed no more than 10 of the last 10,000 blocks
 * and came back within 10 minutes of the v8.3.0 upgrade halt."
 */
export function hallOfFameRuleText(fame: HallOfFame): string {
    const {rules, items} = fame;
    const clauses: string[] = [];
    if (rules.proposals !== undefined) {
        // While fewer proposals have closed than the rule counts, the members voted on all of those.
        const of = items[0]?.recent_votes?.of;
        const proposals = of !== undefined ? Math.min(rules.proposals, of) : rules.proposals;
        // While no proposal has closed there is no vote to ask for (and Scan lists nobody).
        if (proposals >= 1) {
            clauses.push(
                proposals === 1
                    ? "voted on the last proposal, whatever their vote"
                    : `voted on every one of ${theLast(proposals, "proposal")}, whatever their vote`,
            );
        }
    }
    const conditions: string[] = [];
    if (rules.max_missed_blocks !== undefined) {
        const window = rules.signed_blocks_window;
        const max = rules.max_missed_blocks;
        if (window !== undefined && window >= 1) {
            conditions.push(max <= 0 ? `missed none of ${theLast(window, "block")}` : `missed no more than ${count(max)} of ${theLast(window, "block")}`);
        } else {
            conditions.push(max <= 0 ? "missed no blocks" : `missed no more than ${countOf(max, "block")}`);
        }
    }
    if (rules.upgrade && rules.max_seconds_back !== undefined && rules.max_seconds_back > 0) {
        conditions.push(`came back within ${duration(rules.max_seconds_back)} of the ${rules.upgrade.name} upgrade halt`);
    }
    if (conditions.length > 0) {
        clauses.push(conditions.length === 1 ? conditions[0] : `${conditions.slice(0, -1).join(", ")} and ${conditions[conditions.length - 1]}`);
    }
    return clauses.length === 0 ? HALL_OF_FAME_FALLBACK : `Active validators that ${clauses.join(", ")}.`;
}

/** "Voted on all of the last 4 proposals", or on how many of them; null when Scan didn't say. */
function hallOfFameVotesText(member: HallOfFameMember): string | null {
    if (!member.recent_votes) return null;
    const {voted, of} = member.recent_votes;
    if (of <= 0) return "No proposal has closed yet";
    if (voted >= of) return of === 1 ? "Voted on the last proposal" : `Voted on all of ${theLast(of, "proposal")}`;
    return `Voted on ${count(voted)} of ${theLast(of, "proposal")}`;
}

/** The member's signing line with the rule's allowance: "Missed 4 of the last 10,000 blocks (10 allowed)". */
export function hallOfFameMissedText(member: HallOfFameMember, rules: HallOfFameRules): string {
    const allowed = rules.max_missed_blocks !== undefined ? ` (${count(rules.max_missed_blocks)} allowed)` : "";
    const window = rules.signed_blocks_window ?? member.signed_blocks_window;
    const known = window != null && window >= 1;
    if (member.missed_blocks == null) return `Signing record not known yet${allowed}`;
    if (member.missed_blocks === 0) return `Missed no blocks in ${known ? theLast(window, "block") : "the window"}${allowed}`;
    return `Missed ${count(member.missed_blocks)} of ${known ? theLast(window, "block") : "the window's blocks"}${allowed}`;
}

/** The badge's explanation, one line each: the votes (when Scan counted them), then the signing line. */
export function hallOfFameMemberLines(member: HallOfFameMember, rules: HallOfFameRules): string[] {
    return [hallOfFameVotesText(member), hallOfFameMissedText(member, rules)].filter((l): l is string => l !== null);
}
