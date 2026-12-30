import {
    type DaoCoin,
    type DaoType,
    type DenomBranding,
    describeExecutionError,
    type DialogPurpose,
    formatDay,
    isTokenAction,
    membersAfter,
    type MsgAction,
    optionLabel,
    plural,
    type ProposalModel,
    ruleNameOf,
    settleKind,
    type SettleKind,
    stampOf,
    subDaoSummary,
    type TallyBar,
    tallyView,
    type TimelineItem,
    type TokenAction,
    tokenDenomOf,
    tokenDetail,
    type TokenFacts,
    tokenFactsAfter,
    tokenTitle,
    truncateAddress,
    type VoteChoice,
} from "@bze/bze-ui-kit";

import {oneDecimal, type PrizeOf, programTitles} from "./dao";

// The words of a proposal's page on the token site, on top of ui-kit's shared proposal logic.

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

export const actionsCount = (n: number): string => `${n} ${plural(n, "action", "actions")}`;

// ---- texts with accounts in them ----

// Private-use characters: they stand in a text for "an account starts / ends here", so it can be drawn as a link.
const MARK = "\uE000";
const MARKED = new RegExp(`${MARK}([^${MARK}]*)${MARK}`);
const LINKABLE = /^[0-9a-z]+$/;

const withoutMarks = (text: string): string => text.split(MARK).join("");

/** `address` comes from a message anyone can write: it may be empty or no address at all. */
function account(address: string): string {
    const clean = withoutMarks(address);
    return clean ? `${MARK}${clean}${MARK}` : "nobody";
}

export type TextPart = string | { address: string };

/** A text of this file, cut at the accounts it names; what can't be linked stays text. No mark is ever left in it. */
export const textParts = (text: string): TextPart[] =>
    text.split(MARKED).flatMap((part, i): TextPart[] => {
        if (i % 2 === 1 && LINKABLE.test(part)) return [{address: part}];
        const plain = withoutMarks(part);
        return plain ? [plain] : [];
    });

/** The same text for where no link can go (a title attribute): its accounts shortened. */
export const plainText = (text: string): string =>
    textParts(text).map((part) => (typeof part === "string" ? part : truncateAddress(part.address))).join("");

// ---- what the actions do ----

/** What is known of a DAO a message names by its number. */
export interface DaoRef {
    name?: string;
    address?: string;
}

export interface ActionContext {
    formatCoin: (coin: DaoCoin) => string;
    nameOf: (address: string) => string | undefined;
    daoOf: (daoId: string) => DaoRef | undefined;
    /** The DAO the proposal belongs to. */
    daoId: string | null;
    /** The token whose site this is. */
    siteDenom: string;
    /** A token as it is now, for a mint's supply before and after; only while the proposal votes. */
    tokenFacts?: (denom: string) => TokenFacts | undefined;
    prizeOf?: PrizeOf;
}

export interface ActionWords {
    /** With accounts in it, see `textParts`; so are the lines. */
    title: string;
    lines: string[];
    /** Longer texts, closed at first. */
    more?: { label: string; text: string }[];
    /** A brand kit, for its colours. */
    kit?: DenomBranding;
    /** A message the site has no words for, as the chain holds it. */
    raw?: { typeUrl: string; json: string };
    /** What a SubDAO is made to do, when it is more than one thing. */
    inner?: ActionWords[];
}

const daoLabel = (daoId: string, {daoOf, nameOf}: ActionContext): string => {
    const ref = daoOf(daoId);
    return ref?.name ?? (ref?.address ? nameOf(ref.address) ?? account(ref.address) : `DAO ${daoId}`);
};

/** The reward programs the actions name, also those inside a SubDAO's. */
export const programIdsOf = (actions: readonly MsgAction[]): string[] =>
    actions.flatMap((action) => (action.type === "update_electorate" ? action.srIds : action.type === "admin_execute" ? programIdsOf(action.actions) : []));

const TOKEN_MESSAGE = "/bze.tokenfactory.";

/** Every text in a message, however deep. */
const textsIn = (value: unknown): string[] =>
    typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(textsIn) : [];

/** Whether running the messages changes the token `denom`, also through a SubDAO: a token message that names it, or an amount of it. */
export function changesToken(msgs: unknown, denom: string): boolean {
    if (!msgs || typeof msgs !== "object") return false;
    const type = (msgs as Record<string, unknown>)["@type"];
    if (typeof type === "string" && type.startsWith(TOKEN_MESSAGE)) return textsIn(msgs).some((text) => text.replace(/^\d+/, "") === denom);
    return Object.values(msgs).some((inner) => changesToken(inner, denom));
}

const description = (text: string): Pick<ActionWords, "more"> => (text ? {more: [{label: "Description", text}]} : {});

function tokenWords(action: TokenAction, ctx: ActionContext, who: (address: string) => string): ActionWords {
    const detail = tokenDetail(action, ctx.tokenFacts?.(tokenDenomOf(action)));
    const words: ActionWords = {
        title: tokenTitle(action, ctx.formatCoin, who, (id) => daoLabel(id, ctx)),
        lines: detail ? [detail] : [],
    };
    if (action.type === "token_set_branding" && action.branding) return {...words, kit: action.branding};
    // The line above shortens the account.
    if (action.type === "token_set_fees" && action.fees.communityPool) words.lines.push(`Community pool: ${who(action.fees.communityPool)}`);
    if (action.type === "token_set_metadata") {
        // It may change more than the two texts: everything it sets is said.
        if (!action.textsOnly) {
            if (action.name) words.lines.push(`Name: ${action.name}`);
            if (action.symbol) words.lines.push(`Symbol: ${action.symbol}`);
            if (action.uri) words.lines.push(`Link: ${action.uri}`);
        }
        if (!action.description) words.lines.push("No description");
        return {...words, ...description(action.description)};
    }
    return words;
}

/** One action in words. `before` are the actions that run ahead of it, `members` the members it leaves (when known). */
function actionWords(action: MsgAction, ctx: ActionContext, before: readonly MsgAction[] = [], members: number | null = null): ActionWords {
    const who = (address: string) => ctx.nameOf(address) ?? account(address);
    const at: ActionContext = {...ctx, tokenFacts: tokenFactsAfter(before, ctx.tokenFacts)};
    // The DAO of the proposal, or the one named.
    const whose = (daoId: string) => (!daoId || daoId === ctx.daoId ? "the DAO" : daoLabel(daoId, ctx));

    if (isTokenAction(action)) return tokenWords(action, at, who);
    switch (action.type) {
        case "send": {
            const foreign = !action.fromDao && !action.subDao;
            return {
                title: `Pay ${action.amount.map(ctx.formatCoin).join(", ") || "nothing"}`,
                lines: [
                    `to ${who(action.to)}`,
                    ...(foreign && action.from ? [`From ${who(action.from)}, which isn't the DAO's account: the DAO can't spend it`] : []),
                ],
            };
        }
        case "update_config":
            return {
                title: "Change the voting rules",
                lines: [
                    ...(action.unchanged ? ["The same rules the DAO had when it started"] : []),
                    ...action.changes.map(({field, label, before: from, after}) => {
                        const name = ruleNameOf(field) ?? capital(label);
                        return from === null ? `${name} ${after}` : `${name} ${from} → ${after}`;
                    }),
                ],
            };
        case "update_metadata":
            return {
                title: "Change the DAO's name and description",
                lines: [`Name: ${action.name}`, ...(action.description ? [] : ["No description"])],
                ...description(action.description),
            };
        case "update_members":
            return {
                title: "Change the members",
                lines: [
                    ...action.add.map((address) => `Add ${who(address)}`),
                    ...action.remove.map((address) => `Remove ${who(address)}`),
                    ...(members === null ? [] : [`Members after: ${members}`]),
                ],
            };
        case "update_electorate": {
            const pool = action.drDenom === ctx.siteDenom ? "Holders pool" : `Holders pool of ${action.drToken}`;
            const sources = [...(action.drDenom ? [pool] : []), ...programTitles(action.srIds, ctx.prizeOf)];
            return {title: "Change who votes", lines: [sources.join(", ") || "Nobody"]};
        }
        case "nominate_admin":
            if (action.toVoters) return {title: `Give ${whose(action.daoId)} to its own voters`, lines: ["No outside account controls it then"]};
            return {title: `Nominate ${action.nominee ? who(action.nominee) : "nobody"} as admin of ${whose(action.daoId)}`, lines: ["They have to accept"]};
        case "withdraw_nomination":
            return {title: `Withdraw the admin nomination${action.daoId && action.daoId !== ctx.daoId ? ` of ${daoLabel(action.daoId, ctx)}` : ""}`, lines: []};
        case "accept_admin":
            return {title: `Accept to run ${daoLabel(action.daoId, ctx)}`, lines: ["It becomes a SubDAO"]};
        case "create_sub_dao":
            return {title: `Create the SubDAO ${action.name}`, lines: [subDaoSummary(action)]};
        case "admin_execute": {
            const inner = action.actions.map((item, i) => actionWords(item, {...at, daoId: action.daoId}, action.actions.slice(0, i)));
            const as = `As ${daoLabel(action.daoId, ctx)}`;
            return inner.length === 1
                ? {...inner[0], title: `${as}: ${lower(inner[0].title)}`}
                : {title: `${as}: ${actionsCount(inner.length)}`, lines: [], inner};
        }
        case "other":
            return {title: action.title, lines: [], raw: {typeUrl: action.typeUrl, json: action.json}};
    }
}

/** Every action in words, in the order they run. `memberCount`: the members now, when that still tells the members after. */
export function allActionWords(actions: readonly MsgAction[], ctx: ActionContext, memberCount: number | null): ActionWords[] {
    const after = membersAfter(actions, memberCount);
    return actions.map((action, i) => actionWords(action, ctx, actions.slice(0, i), after[i]));
}

/** What passing a proposal does right away, for the dialog that signs it. The texts have accounts in them, see `textParts`. */
export interface Effect {
    /** One payment, as a sentence: "Pays 200 BZE to bze1q7… right away." */
    payment?: { amount: string; to: string };
    /** Anything else, one line per thing it does; empty when it does nothing. */
    items: string[];
}

/** What an action does, naming everyone it pays, adds, removes or gives power to. */
function effectItems(action: MsgAction, ctx: ActionContext, before: readonly MsgAction[]): string[] {
    if (action.type === "admin_execute") {
        const as = `As ${daoLabel(action.daoId, ctx)}`;
        const at: ActionContext = {...ctx, daoId: action.daoId};
        return action.actions.flatMap((item, i) => effectItems(item, at, action.actions.slice(0, i))).map((item) => `${as}: ${lower(item)}`);
    }
    const {title, lines} = actionWords(action, ctx, before);
    if (action.type === "send") {
        const [to, ...warnings] = lines;
        return [[`${title} ${to}`, ...warnings].join(". ")];
    }
    switch (action.type) {
        case "update_members":
            return lines.length > 0 ? lines : [title];
        case "update_electorate":
            return [`${title}: ${lines.join(", ")}`];
        case "token_set_fees": {
            const {communityPool} = action.fees;
            return [communityPool ? `${title}. Community pool: ${ctx.nameOf(communityPool) ?? account(communityPool)}` : title];
        }
        // The titles of the others name the account or the DAO they are about.
        default:
            return [title];
    }
}

export function effectOf(actions: readonly MsgAction[], ctx: ActionContext): Effect {
    const [only] = actions;
    if (actions.length === 1 && only.type === "send") {
        const {title, lines} = actionWords(only, ctx);
        // More lines are warnings: they need the list.
        if (lines.length === 1) return {payment: {amount: title.replace(/^Pay /, ""), to: lines[0]}, items: []};
    }
    return {items: actions.flatMap((action, i) => effectItems(action, ctx, actions.slice(0, i)))};
}

// ---- votes and the tally ----

/** Voting weights in words: an amount of the staked token, or votes on a member list. */
export function weightText(amount: string, {daoType, format}: { daoType: string | null; format: (amount: string) => string }): string {
    return daoType === ("DAO_TYPE_STATIC_LIST" satisfies DaoType) ? `${amount} ${amount === "1" ? "vote" : "votes"}` : format(amount);
}

/** Hundredths of a percent as the site writes shares: 8333 is "83.3%". */
export const hundredthsText = (hundredths: number): string => oneDecimal(`${(hundredths / 100).toFixed(2).replace(/0$/, "").replace(/\.0$/, "")}%`);

/** What a rule asks for: "At least 33.4%", "More than 50% of yes + no", "More than 50% of all members". */
export function needText(bar: TallyBar, memberList: boolean, allStake: string): string {
    const need = `${capital(bar.comparison)} ${bar.required}`;
    if (bar.id === "threshold") return `${need} of yes + no`;
    if (bar.id === "expedite-yes") return `${need} of all ${memberList ? "members" : allStake}`;
    return need;
}

/** "48% turnout, 83.3% yes"; empty when the rules or the votes aren't known. */
export function resultText(model: Pick<ProposalModel, "config" | "tally" | "expedited">): string {
    const bars = tallyView(model.config, model.tally, model.expedited)?.bars ?? [];
    const turnout = bars.find((bar) => bar.id === "quorum");
    const yes = bars.find((bar) => bar.id === "threshold");
    return turnout && yes ? `${oneDecimal(turnout.achieved)} turnout, ${oneDecimal(yes.achieved)} yes` : "";
}

/** Stake the wallet added too late for this proposal. */
export const lateStakeText = (amount: string): string => `${amount} was staked after it started, so it doesn't count here.`;

export const voteButton = (choice: VoteChoice, current: VoteChoice | null): string =>
    current ? `Change to ${optionLabel(choice)}` : `Vote ${optionLabel(choice).toLowerCase()}`;

/** What a vote does, under its option. */
export function voteEffect(choice: VoteChoice, actions: number): string {
    if (choice === "ABSTAIN") return "Count my vote for the turnout only.";
    if (actions === 0) return choice === "YES" ? "Pass it." : "Don't pass it.";
    if (choice === "YES") return actions === 1 ? "Run the action." : "Run the actions.";
    return actions === 1 ? "Don't run it." : "Don't run them.";
}

// ---- what comes next ----

export interface NextStep {
    title: string;
    text: string;
    /** The button that settles it; undefined when there is nothing to settle. */
    settle?: { kind: SettleKind; label: string };
}

/**
 * The card on top of a proposal that isn't just voting: what anyone can do now, or how it ended. `closedAt` is when
 * it was settled or cancelled (once known), `staleText` why a retry can't help.
 */
export function nextStep(model: ProposalModel, nowMs: number, {closedAt, staleText}: { closedAt: string | null; staleText?: string }): NextStep | null {
    const view = tallyView(model.config, model.tally, model.expedited);
    const bar = (id: TallyBar["id"]) => view?.bars.find((item) => item.id === id);
    const kind = settleKind(model, nowMs);
    const result = resultText(model);

    switch (kind) {
        case "settle": {
            const title = !view ? "Voting ended" : view.passesRegular ? "It will pass" : "It will be rejected";
            return {title, text: `${result ? `${result}. ` : ""}Anyone can settle it.`, settle: {kind, label: "Settle"}};
        }
        case "early": {
            const yes = bar("expedite-yes");
            const said = !yes ? "Anyone can settle it."
                : model.daoType === "DAO_TYPE_STATIC_LIST" ? `${yes.part} of ${yes.whole} members said yes.`
                    : `${oneDecimal(yes.achieved)} of all voting power said yes.`;
            return {title: "It passes now", text: said, settle: {kind, label: "Settle now"}};
        }
        case "retry": {
            const why = describeExecutionError(model.outcome?.executionError).replace(/\.$/, "");
            const until = formatDay(model.retryDeadline);
            return {
                title: "The actions didn't run",
                text: staleText || [...(why ? [`${capital(why)}.`] : []), until ? `Retry until ${until}.` : "Anyone can retry."].join(" "),
                settle: {kind, label: "Retry"},
            };
        }
        case "expire":
            return {title: "Too late to retry", text: `Closed on ${formatDay(model.retryDeadline)}.`, settle: {kind, label: "Mark expired"}};
    }

    if (model.archived) return {title: "Cleaned up", text: "The chain no longer stores it: this page shows BZE Scan's record."};
    const on = formatDay(closedAt);
    switch (model.status) {
        case "EXECUTED":
            return {title: "Done", text: on ? `Settled on ${on}.` : "It passed."};
        case "REJECTED": {
            const turnout = bar("quorum");
            const yes = bar("threshold");
            const missed = turnout && !turnout.met ? `${oneDecimal(turnout.achieved)} turnout, ${turnout.comparison} ${turnout.required} needed.`
                : yes && !yes.met ? `${oneDecimal(yes.achieved)} yes, ${yes.comparison} ${yes.required} needed.` : "It didn't pass.";
            return {title: "Nothing ran", text: missed};
        }
        case "EXPIRED":
            return {title: "Nothing ran", text: "It passed, but its actions kept failing until it was too late to retry."};
        case "CANCELLED":
            return {title: "Nothing ran", text: `Cancelled by its proposer${on ? ` on ${on}` : ""}.`};
        default:
            return null;
    }
}

/** The titles of the dialogs. */
export const DIALOG_TITLES: Record<DialogPurpose, string> = {
    vote: "Vote on this proposal",
    revote: "Change your vote",
    "vote-settle": "Vote yes and settle",
    settle: "Settle this proposal",
    retry: "Retry the actions",
    expire: "Mark as expired",
    cancel: "Cancel your proposal",
    cleanup: "Clean up this proposal",
};

// ---- the timeline and the money ----

const TIMELINE_LABELS: Partial<Record<TimelineItem["kind"], string>> = {
    "retry-until": "If the actions fail, retry until",
};

/** The timeline's steps; settling isn't one of its own while it is still to come (the card on top says it). */
export const timelineSteps = (items: readonly TimelineItem[]): TimelineItem[] => items.filter((item) => item.kind !== "settle-next");

export const stepLabel = (item: TimelineItem): string => TIMELINE_LABELS[item.kind] ?? item.label;

/** The line under a step: "29 Dec, 23:19 UTC · in 14 hours". `left` is the time until it, for the voting end. */
export function stepLine(item: TimelineItem, nowMs: number, left: string): string {
    const when = stampOf(item.time, new Date(nowMs));
    const parts = [when, ...(item.upcoming && item.kind === "voting-end" ? [left] : [])].filter(Boolean);
    return parts.join(" · ") || (item.height ? `Block ${item.height.toLocaleString("en-US")}` : "");
}

type Money = Pick<ProposalModel, "config" | "deposit">;

/** What cancelling costs its proposer; undefined when the rules aren't known. */
export function cancelText({config, deposit}: Money, formatCoin: (coin: DaoCoin) => string): string | undefined {
    if (!config?.deposit_refund_policy) return undefined;
    const has = (coin: DaoCoin | null | undefined): coin is DaoCoin => Boolean(coin && /[1-9]/.test(coin.amount));
    const cost = has(config.proposal_cost) ? formatCoin(config.proposal_cost) : null;
    if (!has(deposit)) return cost ? `The ${cost} cost doesn't come back.` : "It cost nothing and nothing was deposited.";

    const amount = formatCoin(deposit);
    if (config.deposit_refund_policy === "ALWAYS") return `Your ${amount} deposit comes back.${cost ? ` The ${cost} cost doesn't.` : ""}`;
    const where = config.kept_deposit_destination === "BURN" ? " It is burned."
        : config.kept_deposit_destination === "TREASURY" ? " It goes to the DAO's treasury." : "";
    return `Your ${amount} deposit doesn't come back.${where}${cost ? ` Neither does the ${cost} cost.` : ""}`;
}
