import {describe, expect, it} from "vitest";
import type {DaoConfig} from "../../types/dao";
import {DAO_RULE_SENTENCE_NAMES} from "../../utils/dao/rule-names";
import {describeRules, ruleNameOf, SETTLES_EARLY_WHEN} from "./dao-rules";

const config = (over: Partial<DaoConfig> = {}): DaoConfig => ({
    min_quorum: "0.400000000000000000", threshold: "0.500000000000000000", voting_period: "259200s", allow_expedite: false,
    expedited_period: "0s", expedite_quorum: "0.000000000000000000", expedite_threshold: "0.000000000000000000",
    open_submission: false, proposal_cost: null, proposal_deposit: null, deposit_refund_policy: "ALWAYS",
    cost_destination: "BURN", kept_deposit_destination: "BURN", ...over,
});
const PARAMS = {min_expedite_delay: "86400s"};
const fmt = (c: {denom: string; amount: string}) => `${c.amount} ${c.denom}`;
type Rules = ReturnType<typeof describeRules>;
/** A section's rows as [label, value]. */
const rowsOf = (rules: Rules, id: string) => rules.sections.find((s) => s.id === id)?.rows.map((r) => [r.label, r.value]);

describe("ruleNameOf", () => {
    it("calls every rule what its row is called, and no two the same", () => {
        const names = Object.keys(config()).map((field) => [field, ruleNameOf(field)]);

        expect(new Set(names.map(([, name]) => name)).size).toBe(names.length);
        expect(Object.fromEntries(names)).toMatchObject({
            min_quorum: "Turnout", expedite_quorum: "Expedited turnout", proposal_cost: "Cost", cost_destination: "Paid cost",
            proposal_deposit: "Deposit", deposit_refund_policy: "Deposit refund", kept_deposit_destination: "Kept deposit",
        });
        expect(ruleNameOf("new_field")).toBeUndefined();
    });

    it("is the name the errors use", () => {
        for (const [field, name] of Object.entries(DAO_RULE_SENTENCE_NAMES)) expect(ruleNameOf(field)).toBe(name);
    });
});

describe("describeRules", () => {
    it("three sections: the voting rules without a title, Expedited and Proposals", () => {
        const rules = describeRules("DAO_TYPE_STAKE", config(), PARAMS, fmt);
        expect(rules.sections.map((s) => [s.id, s.title])).toEqual([["voting", null], ["expedited", "Expedited"], ["proposals", "Proposals"]]);
    });

    it.each(["DAO_TYPE_STAKE", "DAO_TYPE_STATIC_LIST"] as const)("voting, %s: turnout as the bare percentage, yes, voting time", (type) => {
        expect(rowsOf(describeRules(type, config({min_quorum: "0.334"}), PARAMS, fmt), "voting")).toEqual([
            ["Turnout", "33.4%"], ["Yes", "More than 50% of voters"], ["Voting time", "3 days"],
        ]);
    });

    it("expedited not allowed: that is the section's only row", () => {
        expect(rowsOf(describeRules("DAO_TYPE_STAKE", config(), PARAMS, fmt), "expedited")).toEqual([["Allowed", "No"]]);
    });

    it("expedited in a stake DAO: its time, its bars and the earliest settle", () => {
        const c = config({allow_expedite: true, expedited_period: "108000s", expedite_quorum: "0.5", expedite_threshold: "0.667"});
        const rows = [["Allowed", "Yes"], ["Voting time", "1 day 6 hours"], ["Turnout", "50%"], ["Yes", "More than 66.7% of all voting power"]];
        expect(rowsOf(describeRules("DAO_TYPE_STAKE", c, PARAMS, fmt), "expedited")).toEqual([...rows, ["Earliest settle", "1 day after submission"]]);
        // a zero or unknown delay leaves the last row out
        expect(rowsOf(describeRules("DAO_TYPE_STAKE", c, {min_expedite_delay: "0s"}, fmt), "expedited")).toEqual(rows);
        expect(rowsOf(describeRules("DAO_TYPE_STAKE", c, null, fmt), "expedited")).toEqual(rows);
    });

    it("expedited in a member list: both bars, also when the yes bar alone meets the turnout, and no earliest settle", () => {
        const c = config({allow_expedite: true, expedited_period: "86400s", expedite_quorum: "0.5", expedite_threshold: "0.5"});
        expect(rowsOf(describeRules("DAO_TYPE_STATIC_LIST", c, PARAMS, fmt), "expedited")).toEqual([
            ["Allowed", "Yes"], ["Voting time", "1 day"], ["Turnout", "50%"], ["Yes", "More than 50% of all members"],
        ]);
    });

    describe("the expedited bars only gate an early settle", () => {
        const c = config({allow_expedite: true, expedited_period: "21600s", expedite_quorum: "0.5", expedite_threshold: "0.667"});
        const captions = (rules: Rules) => rules.sections.flatMap((s) => s.rows.filter((r) => r.caption).map((r) => [r.id, r.caption]));

        it("says so once, above the turnout", () => {
            expect(SETTLES_EARLY_WHEN).toBe("Settles early when");
            expect(captions(describeRules("DAO_TYPE_STATIC_LIST", c, PARAMS, fmt))).toEqual([["expedite-quorum", "Settles early when"]]);
            // exactly the delay can settle early, and so may one whose delay is not known
            expect(captions(describeRules("DAO_TYPE_STAKE", c, {min_expedite_delay: "21600s"}, fmt))).toEqual([["expedite-quorum", "Settles early when"]]);
            expect(captions(describeRules("DAO_TYPE_STAKE", c, null, fmt))).toEqual([["expedite-quorum", "Settles early when"]]);
        });

        const notes = (rules: Rules) => rules.sections.flatMap((s) => (s.note ? [[s.id, s.note]] : []));

        it("a stake DAO's vote that ends before it may settle early: one line in place of the bars and the earliest settle", () => {
            const never = describeRules("DAO_TYPE_STAKE", c, PARAMS, fmt);
            expect(rowsOf(never, "expedited")).toEqual([["Allowed", "Yes"], ["Voting time", "6 hours"]]);
            expect(captions(never)).toEqual([]);
            expect(notes(never)).toEqual([["expedited", "Can't settle early: the normal turnout and yes apply"]]);
        });

        it("no such line when it can settle early, or when expedited is not allowed", () => {
            expect(notes(describeRules("DAO_TYPE_STATIC_LIST", c, PARAMS, fmt))).toEqual([]);
            expect(notes(describeRules("DAO_TYPE_STAKE", c, {min_expedite_delay: "21600s"}, fmt))).toEqual([]);
            const off = describeRules("DAO_TYPE_STAKE", config(), PARAMS, fmt);
            expect(captions(off)).toEqual([]);
            expect(notes(off)).toEqual([]);
        });
    });

    it.each([
        ["DAO_TYPE_STAKE", true, "Anyone"],
        ["DAO_TYPE_STATIC_LIST", true, "Anyone"],
        ["DAO_TYPE_STAKE", false, "Only stakers"],
        ["DAO_TYPE_STATIC_LIST", false, "Only members"],
    ] as const)("who can propose, %s with open submission %s: %s", (type, open, text) => {
        expect(rowsOf(describeRules(type, config({open_submission: open}), null, fmt), "proposals")?.[0]).toEqual(["Who can propose", text]);
    });

    it("the cost is only its amount, wherever it goes", () => {
        for (const destination of ["BURN", "TREASURY"] as const) {
            const rules = describeRules("DAO_TYPE_STAKE", config({proposal_cost: {denom: "ubze", amount: "5"}, cost_destination: destination}), null, fmt);
            expect(rowsOf(rules, "proposals")).toContainEqual(["Cost", "5 ubze"]);
        }
    });

    it.each([
        ["ALWAYS", "BURN", [["Deposit refund", "Always"]]],
        ["ALWAYS", "TREASURY", [["Deposit refund", "Always"]]],
        ["ONLY_PASSED", "BURN", [["Deposit refund", "Only if it passes"], ["Kept deposit", "Burned"]]],
        ["ONLY_PASSED", "TREASURY", [["Deposit refund", "Only if it passes"], ["Kept deposit", "To the treasury"]]],
        ["NEVER", "BURN", [["Deposit refund", "Never"], ["Kept deposit", "Burned"]]],
        ["NEVER", "TREASURY", [["Deposit refund", "Never"], ["Kept deposit", "To the treasury"]]],
    ] as const)("deposit with the %s refund policy, kept deposits %s", (policy, kept, rows) => {
        const rules = describeRules("DAO_TYPE_STAKE", config({proposal_deposit: {denom: "ubze", amount: "9"}, deposit_refund_policy: policy, kept_deposit_destination: kept}), null, fmt);
        expect(rowsOf(rules, "proposals")?.slice(2)).toEqual([["Deposit", "9 ubze"], ...rows]);
    });

    it("no cost and no deposit (missing or zero) say None, without the refund rows", () => {
        const zero = {denom: "ubze", amount: "0"};
        for (const c of [config({deposit_refund_policy: "NEVER"}), config({deposit_refund_policy: "NEVER", proposal_cost: zero, proposal_deposit: zero})]) {
            expect(rowsOf(describeRules("DAO_TYPE_STAKE", c, PARAMS, fmt), "proposals")).toEqual([["Who can propose", "Only stakers"], ["Cost", "None"], ["Deposit", "None"]]);
        }
    });
});
