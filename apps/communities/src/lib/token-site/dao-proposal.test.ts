import {describe, expect, it} from "vitest";
import {BRANDING_FONTS, type MsgAction, type ProposalModel, type TallyBar} from "@bze/bze-ui-kit";

import {ROOT} from "@/test-support/dao";

import {
    type ActionContext, actionWords, allActionWords, cancelText, effectLine, hundredthsText, needText, nextStep, plainText, resultText, textParts, voteButton, voteEffect,
    weightText,
} from "./dao-proposal";

const NOW = Date.parse("2026-12-29T10:00:00Z");
const ALPHA = "factory/bze1a/ualpha";
const TO = "bze1payeepayeepayeepayee";
const ctx: ActionContext = {
    formatCoin: ({denom, amount}) => `${amount} ${denom === ALPHA ? "ALPHA" : "BZE"}`,
    nameOf: (address) => (address === "bze1dao" ? "Council" : undefined),
    daoOf: (id) => (id === "8" ? {name: "Alpha Dev Crew"} : undefined),
    daoId: "7",
    siteDenom: ALPHA,
};
const send = (over: object = {}): MsgAction => ({type: "send", from: "bze1dao", to: TO, amount: [{denom: "ubze", amount: "200"}], fromDao: true, subDao: null, ...over}) as MsgAction;
const words = (action: MsgAction) => {
    const {title, lines} = actionWords(action, ctx);
    return [title, ...lines].map(plainText);
};

const model = (over: Partial<ProposalModel> = {}): ProposalModel => ({
    id: "20", status: "VOTING", votingEnded: false, expediteSettleable: false, retryDeadline: null, archived: false, expedited: true, daoType: "DAO_TYPE_STAKE",
    config: ROOT.config, tally: {denominator: "12500", yes: "5000", no: "1000", abstain: "0"}, deposit: null, outcome: null, msgs: [], ...over,
}) as ProposalModel;
const step = (over: Partial<ProposalModel>, closedAt: string | null = null) => nextStep(model(over), NOW, {closedAt});

describe("the words of an action", () => {
    it("cuts a text at the accounts it names", () => {
        const [line] = actionWords(send(), ctx).lines;

        expect(textParts(line)).toEqual(["to ", {address: TO}]);
        expect(plainText(line)).toMatch(/^to bze1.*…/);
    });

    it("says what a payment, a change of the rules and one of the voters do", () => {
        expect(words(send())[0]).toBe("Pay 200 BZE");
        expect(words(send({fromDao: false, from: "bze1dao"}))[2]).toBe("From Council, which isn't the DAO's account: the DAO can't spend it");
        expect(words({type: "update_config", unchanged: false, changes: [{field: "min_quorum", label: "Turnout", before: "33.4%", after: "40%"}]} as MsgAction))
            .toEqual(["Change the voting rules", "Turnout 33.4% → 40%"]);
        expect(words({type: "update_electorate", srIds: ["0012"], drDenom: ALPHA, drToken: "ALPHA"})).toEqual(["Change who votes", "Holders pool, Reward program #12"]);
        expect(words({type: "update_electorate", srIds: [], drDenom: "", drToken: ""})).toEqual(["Change who votes", "Nobody"]);
    });

    it("says what a DAO does to another one", () => {
        expect(words({type: "accept_admin", daoId: "8", nominee: "bze1dao"})).toEqual(["Accept to run Alpha Dev Crew", "It becomes a SubDAO"]);
        expect(words({type: "accept_admin", daoId: "9", nominee: "bze1dao"})[0]).toBe("Accept to run DAO 9");
        expect(words({type: "admin_execute", daoId: "8", actions: [send({fromDao: false, subDao: "8"})]})[0]).toBe("As Alpha Dev Crew: pay 200 BZE");
        const several = actionWords({type: "admin_execute", daoId: "8", actions: [send({subDao: "8"}), send({subDao: "8"})]}, ctx);
        expect(several.title).toBe("As Alpha Dev Crew: 2 actions");
        expect(several.inner).toHaveLength(2);
    });

    it("says what happens to the token", () => {
        expect(words({type: "token_disable_minting", denom: ALPHA, token: "ALPHA"})).toEqual(["Turn off minting of ALPHA for good", "Nobody can mint it again"]);
        const texts = actionWords({type: "token_set_metadata", denom: ALPHA, token: "ALPHA", name: "AlphaTeam", symbol: "ALPHA", description: "New text", uri: "", textsOnly: true}, ctx);
        expect(texts).toEqual({title: "Change ALPHA's name and description", lines: ["Name: AlphaTeam"], more: [{label: "Description", text: "New text"}]});
        const colors = {background: "#ffffff", text: "#111111", primary: "#222222", secondary: "#333333"};
        const branding = {font: BRANDING_FONTS[0].slug, light: colors, dark: colors} as never;
        expect(actionWords({type: "token_set_branding", denom: ALPHA, token: "ALPHA", branding}, ctx).kit).toBe(branding);
    });

    it("keeps an unknown message as it is, and counts the members after each change", () => {
        expect(actionWords({type: "other", typeUrl: "/x.Msg", title: "Create order", json: "{}"}, ctx)).toEqual({title: "Create order", lines: [], raw: {typeUrl: "/x.Msg", json: "{}"}});
        const [, second] = allActionWords([
            {type: "update_members", add: ["bze1aaaa", "bze1bbbb"], remove: []},
            {type: "update_members", add: [], remove: ["bze1cccc"]},
        ], ctx, 3);
        expect(second.lines.at(-1)).toBe("Members after: 4");
    });

    it("sums up what passing it does", () => {
        expect(plainText(effectLine([send()], ctx))).toMatch(/^Pays 200 BZE to bze1.* right away\.$/);
        expect(effectLine([], ctx)).toBe("It has no actions to run.");
        expect(plainText(effectLine([send(), {type: "withdraw_nomination", daoId: "7"}], ctx))).toBe("Runs these right away: pay 200 BZE; withdraw the admin nomination.");
    });
});

describe("the votes", () => {
    it("counts votes on a member list and amounts elsewhere", () => {
        const format = (amount: string) => `${amount} ALPHA`;
        expect(weightText("1", {daoType: "DAO_TYPE_STATIC_LIST", format})).toBe("1 vote");
        expect(weightText("3", {daoType: "DAO_TYPE_STATIC_LIST", format})).toBe("3 votes");
        expect(weightText("5", {daoType: "DAO_TYPE_STAKE", format})).toBe("5 ALPHA");
    });

    it.each([[8333, "83.3%"], [5000, "50%"], [8330, "83.3%"], [5, "0.05%"], [10000, "100%"], [0, "0%"]])("writes %s hundredths as %s", (value, text) => {
        expect(hundredthsText(value)).toBe(text);
    });

    it("says what a rule asks for", () => {
        const bar = (id: TallyBar["id"], comparison: string, required: string) => ({id, comparison, required}) as TallyBar;
        expect(needText(bar("quorum", "at least", "33.4%"), false, "")).toBe("At least 33.4%");
        expect(needText(bar("threshold", "more than", "50%"), false, "")).toBe("More than 50% of yes + no");
        expect(needText(bar("expedite-yes", "more than", "50%"), true, "")).toBe("More than 50% of all members");
        expect(needText(bar("expedite-yes", "more than", "50%"), false, "12,500 ALPHA")).toBe("More than 50% of all 12,500 ALPHA");
    });

    it("says what a vote does and what its button sends", () => {
        expect(voteEffect("YES", 1)).toBe("Run the action.");
        expect(voteEffect("NO", 2)).toBe("Don't run them.");
        expect(voteEffect("ABSTAIN", 0)).toBe("Count my vote for the turnout only.");
        expect(voteButton("YES", null)).toBe("Vote yes");
        expect(voteButton("NO", "YES")).toBe("Change to No");
        expect(resultText(model())).toBe("48% turnout, 83.3% yes");
        expect(resultText(model({config: null}))).toBe("");
    });
});

describe("what comes next", () => {
    it("has nothing to add while it votes", () => {
        expect(step({})).toBeNull();
    });

    it("tells what a settle does", () => {
        expect(step({votingEnded: true})).toEqual({title: "It will pass", text: "48% turnout, 83.3% yes. Anyone can settle it.", settle: {kind: "settle", label: "Settle"}});
        expect(step({votingEnded: true, tally: {denominator: "12500", yes: "10", no: "0", abstain: "0"}})?.title).toBe("It will be rejected");
        expect(step({votingEnded: true, tally: null})?.title).toBe("Voting ended");
        expect(step({expediteSettleable: true, tally: {denominator: "100", yes: "71", no: "0", abstain: "0"}}))
            .toMatchObject({title: "It passes now", text: "71% of all voting power said yes.", settle: {kind: "early"}});
    });

    it("tells a failed run that can be retried from one that can't", () => {
        const failed = {status: "EXECUTION_FAILED", outcome: {executionError: "insufficient funds"}} as unknown as Partial<ProposalModel>;
        expect(step({...failed, retryDeadline: "2027-01-12T10:00:00Z"})).toMatchObject({title: "The actions didn't run", text: "Insufficient funds. Retry until 12 Jan 2027."});
        expect(step({...failed, retryDeadline: "2026-12-01T10:00:00Z"})).toMatchObject({title: "Too late to retry", text: "Closed on 1 Dec 2026.", settle: {kind: "expire"}});
    });

    it("tells how a finished one ended", () => {
        expect(step({status: "EXECUTED"}, "2026-12-29T09:00:00Z")).toEqual({title: "Done", text: "Settled on 29 Dec 2026."});
        expect(step({status: "REJECTED", tally: {denominator: "12500", yes: "100", no: "0", abstain: "0"}})?.text).toMatch(/turnout, at least 33\.4% needed\.$/);
        expect(step({status: "CANCELLED"})).toEqual({title: "Nothing ran", text: "Cancelled by its proposer."});
        expect(step({status: "EXECUTED", archived: true})?.title).toBe("Cleaned up");
    });
});

describe("cancelText", () => {
    const config = {...ROOT.config, proposal_cost: {denom: "ubze", amount: "50"}};
    const deposit = {denom: ALPHA, amount: "500"};

    it("says what comes back", () => {
        expect(cancelText({config, deposit}, ctx.formatCoin)).toBe("Your 500 ALPHA deposit comes back. The 50 BZE cost doesn't.");
        expect(cancelText({config: {...config, deposit_refund_policy: "ONLY_PASSED", kept_deposit_destination: "BURN"}, deposit}, ctx.formatCoin))
            .toBe("Your 500 ALPHA deposit doesn't come back. It is burned. Neither does the 50 BZE cost.");
        expect(cancelText({config, deposit: null}, ctx.formatCoin)).toBe("The 50 BZE cost doesn't come back.");
    });

    it("says nothing when the rules aren't known", () => {
        expect(cancelText({config: null, deposit}, ctx.formatCoin)).toBeUndefined();
    });
});
