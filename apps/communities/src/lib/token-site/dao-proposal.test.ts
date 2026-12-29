import {describe, expect, it} from "vitest";
import {BRANDING_FONTS, type MsgAction, type ProposalModel, type TallyBar} from "@bze/bze-ui-kit";

import {ROOT} from "@/test-support/dao";

import {
    type ActionContext, allActionWords, cancelText, changesToken, effectOf, hundredthsText, needText, nextStep, plainText, programIdsOf, resultText, textParts, voteButton, voteEffect,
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
const wordsOf = (action: MsgAction, context: ActionContext = ctx) => allActionWords([action], context, null)[0];
const words = (action: MsgAction) => {
    const {title, lines} = wordsOf(action);
    return [title, ...lines].map(plainText);
};

const model = (over: Partial<ProposalModel> = {}): ProposalModel => ({
    id: "20", status: "VOTING", votingEnded: false, expediteSettleable: false, retryDeadline: null, archived: false, expedited: true, daoType: "DAO_TYPE_STAKE",
    config: ROOT.config, tally: {denominator: "12500", yes: "5000", no: "1000", abstain: "0"}, deposit: null, outcome: null, msgs: [], ...over,
}) as ProposalModel;
const step = (over: Partial<ProposalModel>, closedAt: string | null = null) => nextStep(model(over), NOW, {closedAt});

describe("the words of an action", () => {
    it("cuts a text at the accounts it names", () => {
        const [line] = wordsOf(send(), ctx).lines;

        expect(textParts(line)).toEqual(["to ", {address: TO}]);
        expect(plainText(line)).toMatch(/^to bze1.*…/);
    });

    it("says what a payment, a change of the rules and one of the voters do", () => {
        expect(words(send())[0]).toBe("Pay 200 BZE");
        expect(words(send({fromDao: false, from: "bze1dao"}))[2]).toBe("From Council, which isn't the DAO's account: the DAO can't spend it");
        expect(words({type: "update_config", unchanged: false, changes: [
            {field: "min_quorum", label: "quorum", before: "33.4%", after: "40%"},
            {field: "voting_period", label: "voting period", before: "2 days", after: "3 days"},
            {field: "new_field", label: "new field", before: null, after: "1"},
        ]} as MsgAction)).toEqual(["Change the voting rules", "Turnout 33.4% → 40%", "Voting time 2 days → 3 days", "New field 1"]);
        const named = ["min_quorum", "threshold", "voting_period", "allow_expedite", "expedited_period", "expedite_quorum", "expedite_threshold", "open_submission",
            "proposal_cost", "proposal_deposit", "deposit_refund_policy", "cost_destination", "kept_deposit_destination"];
        const changes = named.map((field) => ({field, label: field, before: null, after: "x"}));
        expect(words({type: "update_config", unchanged: false, changes} as MsgAction).slice(1)).toEqual([
            "Turnout x", "Yes x", "Voting time x", "Expedited allowed x", "Expedited voting time x", "Expedited turnout x", "Expedited yes x", "Who can propose x",
            "Cost x", "Deposit x", "Deposit refund x", "Paid cost x", "Kept deposit x",
        ]);
        const voters: MsgAction = {type: "update_electorate", srIds: ["0012"], drDenom: ALPHA, drToken: "ALPHA"};
        expect(words(voters)).toEqual(["Change who votes", "Holders pool, Fixed-term program #12"]);
        expect(wordsOf(voters, {...ctx, prizeOf: (id) => (id === "0012" ? "BZE" : undefined)}).lines).toEqual(["Holders pool, Fixed-term program (BZE)"]);
        expect(wordsOf({...voters, srIds: ["0012", "0013"]}, {...ctx, prizeOf: () => "BZE"}).lines).toEqual(["Holders pool, Fixed-term program (BZE) #12, Fixed-term program (BZE) #13"]);
        expect(programIdsOf([send(), voters, {type: "admin_execute", daoId: "8", actions: [{...voters, srIds: ["0013"]}]} as MsgAction])).toEqual(["0012", "0013"]);
        expect(words({type: "update_electorate", srIds: [], drDenom: "", drToken: ""})).toEqual(["Change who votes", "Nobody"]);
    });

    it("says what a DAO does to another one", () => {
        expect(words({type: "accept_admin", daoId: "8", nominee: "bze1dao"})).toEqual(["Accept to run Alpha Dev Crew", "It becomes a SubDAO"]);
        expect(words({type: "accept_admin", daoId: "9", nominee: "bze1dao"})[0]).toBe("Accept to run DAO 9");
        expect(words({type: "admin_execute", daoId: "8", actions: [send({fromDao: false, subDao: "8"})]})[0]).toBe("As Alpha Dev Crew: pay 200 BZE");
        const several = wordsOf({type: "admin_execute", daoId: "8", actions: [send({subDao: "8"}), send({subDao: "8"})]});
        expect(several.title).toBe("As Alpha Dev Crew: 2 actions");
        expect(several.inner).toHaveLength(2);
    });

    it("says what happens to the token", () => {
        const facts = () => ({supply: "210322", decimals: 0, fees: null});
        const mint = {type: "token_mint", coin: {denom: ALPHA, amount: "10000"}, to: "bze1dao", subDao: null} as MsgAction;
        expect(wordsOf(mint, {...ctx, tokenFacts: facts})).toEqual({title: "Mint 10000 ALPHA to the DAO", lines: ["Supply 210,322 → 220,322"]});
        expect(words({type: "token_burn", coin: {denom: ALPHA, amount: "1000"}, from: "bze1dao", subDao: null} as MsgAction)).toEqual(["Burn 1000 ALPHA from the DAO"]);
        expect(words({type: "token_set_branding", denom: ALPHA, token: "ALPHA", branding: null} as MsgAction)).toEqual(["Remove ALPHA's brand kit"]);
        const [make, leaves] = words({type: "token_change_admin", denom: ALPHA, token: "ALPHA", newAdmin: TO} as MsgAction);
        expect(make).toMatch(/^Make bze1.* the admin of ALPHA$/);
        expect(leaves).toBe("The DAO leaves ALPHA's page");
        expect(words({type: "token_change_admin", denom: ALPHA, token: "ALPHA", newAdmin: ""} as MsgAction)).toEqual(["Give up the admin of ALPHA", "Ends minting for good, and every other change"]);
        expect(words({type: "token_disable_minting", denom: ALPHA, token: "ALPHA"})).toEqual(["Turn off minting of ALPHA for good", "Nobody can mint it again"]);
        const texts = wordsOf({type: "token_set_metadata", denom: ALPHA, token: "ALPHA", name: "AlphaTeam", symbol: "ALPHA", description: "New text", uri: "", textsOnly: true}, ctx);
        expect(texts).toEqual({title: "Change ALPHA's name and description", lines: ["Name: AlphaTeam"], more: [{label: "Description", text: "New text"}]});
        const colors = {background: "#ffffff", text: "#111111", primary: "#222222", secondary: "#333333"};
        const branding = {font: BRANDING_FONTS[0].slug, light: colors, dark: colors} as never;
        expect(wordsOf({type: "token_set_branding", denom: ALPHA, token: "ALPHA", branding}, ctx).kit).toBe(branding);
    });

    it("keeps an unknown message as it is, and counts the members after each change", () => {
        expect(wordsOf({type: "other", typeUrl: "/x.Msg", title: "Create order", json: "{}"}, ctx)).toEqual({title: "Create order", lines: [], raw: {typeUrl: "/x.Msg", json: "{}"}});
        const [, second] = allActionWords([
            {type: "update_members", add: ["bze1aaaa", "bze1bbbb"], remove: []},
            {type: "update_members", add: [], remove: ["bze1cccc"]},
        ], ctx, 3);
        expect(second.lines.at(-1)).toBe("Members after: 4");
    });

    it("leaves no mark of an account in a text, whatever a message calls an address", () => {
        const parts = (to: string) => textParts(wordsOf(send({to})).lines[0]);
        expect(parts("")).toEqual(["to nobody"]);
        expect(parts("\uE000\uE000")).toEqual(["to nobody"]);
        expect(parts("BZE1UPPER")).toEqual(["to ", "BZE1UPPER"]);
        expect(parts("bze1 a/b")).toEqual(["to ", "bze1 a/b"]);
        expect(parts("bze1\uE000x")).toEqual(["to ", {address: "bze1x"}]);
        expect(plainText("a\uE000b \uE000\uE000 c\uE000")).toBe("ab  c");
        expect(textParts("one \uE000 two")).toEqual(["one  two"]);
    });
});

describe("what passing it does right away", () => {
    const items = (...actions: MsgAction[]) => effectOf(actions, ctx).items.map(plainText);

    it("is a sentence for one payment, and nothing without actions", () => {
        const {payment, items: rest} = effectOf([send()], ctx);
        expect(payment?.amount).toBe("200 BZE");
        expect(textParts(payment!.to)).toEqual(["to ", {address: TO}]);
        expect(rest).toEqual([]);
        expect(effectOf([], ctx)).toEqual({items: []});
    });

    it("names who each payment goes to", () => {
        const other = send({to: "bze1otherotherotherother", amount: [{denom: "ubze", amount: "300"}]});
        expect(items(send(), other)).toEqual([expect.stringMatching(/^Pay 200 BZE to bze1.*ayee$/), expect.stringMatching(/^Pay 300 BZE to bze1.*ther$/)]);
        expect(items({type: "admin_execute", daoId: "8", actions: [send({fromDao: false, subDao: "8"})]})).toEqual([expect.stringMatching(/^As Alpha Dev Crew: pay 200 BZE to bze1.*ayee$/)]);
        expect(items({type: "admin_execute", daoId: "8", actions: [send({subDao: "8"}), send({subDao: "8"})]})).toHaveLength(2);
    });

    it("keeps the warning about an account that isn't the DAO's", () => {
        const foreign = send({fromDao: false, from: "bze1strangestrange"});
        expect(effectOf([foreign], ctx).payment).toBeUndefined();
        expect(items(foreign)).toEqual([expect.stringMatching(/^Pay 200 BZE to bze1.*\. From bze1.*, which isn't the DAO's account: the DAO can't spend it$/)]);
    });

    it("names who gets the token's fees, its admin or the votes", () => {
        const fees = (communityPool: string): MsgAction => ({type: "token_set_fees", denom: ALPHA, token: "ALPHA", fees: {communityPool, transferFeePct: "1", gasSurchargePct: "0"}} as MsgAction);
        expect(items(fees(TO))).toEqual([expect.stringMatching(/^Change ALPHA's fees\. Community pool: bze1.*ayee$/)]);
        expect(items(fees("bze1dao"))).toEqual(["Change ALPHA's fees. Community pool: Council"]);
        expect(items(fees(""))).toEqual(["Change ALPHA's fees"]);
        expect(items({type: "admin_execute", daoId: "8", actions: [fees(TO)]})).toEqual([expect.stringMatching(/^As Alpha Dev Crew: change ALPHA's fees\. Community pool: bze1.*ayee$/)]);
        expect(items({type: "token_change_admin", denom: ALPHA, token: "ALPHA", newAdmin: TO})).toEqual([expect.stringMatching(/^Make bze1.*ayee the admin of ALPHA$/)]);
        expect(items({type: "token_mint", coin: {denom: ALPHA, amount: "5"}, to: "bze1crew", subDao: "8"})).toEqual(["Mint 5 ALPHA to Alpha Dev Crew"]);
        expect(items({type: "nominate_admin", daoId: "8", nominee: TO, toVoters: false} as MsgAction)).toEqual([expect.stringMatching(/^Nominate bze1.*ayee as Alpha Dev Crew's admin$/)]);
        expect(items({type: "update_electorate", srIds: [], drDenom: ALPHA, drToken: "ALPHA"})).toEqual(["Change who votes: Holders pool"]);
    });

    it("names the members who join and leave, and the rest by its title", () => {
        const said = items({type: "update_members", add: ["bze1aaaa"], remove: ["bze1bbbb"]}, {type: "withdraw_nomination", daoId: "7"});
        expect(said).toEqual([expect.stringMatching(/^Add bze1/), expect.stringMatching(/^Remove bze1/), "Withdraw the admin nomination"]);
    });
});

describe("changesToken", () => {
    const message = (name: string, body: object) => ({"@type": `/bze.tokenfactory.${name}`, creator: "bze1dao", ...body});

    it("finds a message about the token, also one a SubDAO runs", () => {
        expect(changesToken([message("MsgSetDenomBranding", {denom: ALPHA})], ALPHA)).toBe(true);
        expect(changesToken([message("MsgMint", {coins: `1000${ALPHA}`})], ALPHA)).toBe(true);
        expect(changesToken([message("MsgBurn", {coins: [{denom: ALPHA, amount: "1"}]})], ALPHA)).toBe(true);
        expect(changesToken([message("MsgSetDenomMetadata", {metadata: {base: ALPHA}})], ALPHA)).toBe(true);
        expect(changesToken([{"@type": "/bze.dao.MsgAdminExecute", dao_id: "8", msgs: [message("MsgChangeAdmin", {denom: ALPHA})]}], ALPHA)).toBe(true);
    });

    it("leaves out other tokens and other messages", () => {
        expect(changesToken([message("MsgSetDenomBranding", {denom: `${ALPHA}2`})], ALPHA)).toBe(false);
        expect(changesToken([{"@type": "/cosmos.bank.v1beta1.MsgSend", amount: [{denom: ALPHA, amount: "1"}]}], ALPHA)).toBe(false);
        expect(changesToken([], ALPHA)).toBe(false);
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
