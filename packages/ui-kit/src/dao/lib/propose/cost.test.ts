import BigNumber from "bignumber.js";
import {describe, expect, it} from "vitest";
import type {DaoConfig} from "../../../types/dao";
import {CONFIG} from "../../test/composer-fixtures";
import {costRows, summarizeCost} from "./cost";

const fmt = (c: {denom: string; amount: string}) => `${new BigNumber(c.amount).shiftedBy(-6).toFormat()} ${c.denom === "ubze" ? "BZE" : c.denom}`;
const balance = (n: string) => () => new BigNumber(n);
const config = (over: Partial<DaoConfig>): DaoConfig => ({...CONFIG, ...over});

describe("summarizeCost", () => {
    it("a DAO that charges nothing needs nothing", () => {
        expect(summarizeCost(config({proposal_cost: null, proposal_deposit: null}), balance("0"))).toEqual({requirements: [], short: false});
        const zero = config({proposal_cost: {denom: "ubze", amount: "0"}, proposal_deposit: {denom: "ubze", amount: "000"}});
        expect(summarizeCost(zero, balance("0"))).toEqual({requirements: [], short: false});
    });

    it("cost and deposit in the same token add up exactly; the balance decides", () => {
        const enough = summarizeCost(CONFIG, balance("14000000"));
        expect(enough.requirements).toEqual([{denom: "ubze", needed: "14000000", balance: "14000000", short: false, missing: null}]);
        expect(enough.short).toBe(false);
        const short = summarizeCost(CONFIG, balance("13999999"));
        expect(short.requirements[0]).toMatchObject({short: true, missing: "1"});
        expect(short.short).toBe(true);
    });

    it("keeps different tokens apart: nothing is swapped", () => {
        const s = summarizeCost(config({proposal_deposit: {denom: "ulmn", amount: "1000"}}), (d) => new BigNumber(d === "ubze" ? "5000000" : "999"));
        expect(s.requirements).toEqual([
            {denom: "ubze", needed: "5000000", balance: "5000000", short: false, missing: null},
            {denom: "ulmn", needed: "1000", balance: "999", short: true, missing: "1"},
        ]);
        expect(s.short).toBe(true);
    });

    it("amounts past float precision stay exact", () => {
        const s = summarizeCost(config({proposal_cost: {denom: "ubze", amount: "9007199254740993"}, proposal_deposit: {denom: "ubze", amount: "1"}}), balance("9007199254740994"));
        expect(s.requirements[0]).toMatchObject({needed: "9007199254740994", short: false});
        const none = summarizeCost(config({proposal_cost: {denom: "ubze", amount: "9007199254740993"}, proposal_deposit: null}), balance("0"));
        expect(none.requirements[0].missing).toBe("9007199254740993");
    });

    it("unknown balances do not count as short", () => {
        const s = summarizeCost(CONFIG, () => null);
        expect(s.requirements[0]).toMatchObject({balance: null, short: false, missing: null});
        expect(s.short).toBe(false);
    });
});

describe("costRows", () => {
    it("a free DAO: no deposit and no cost, with nothing beneath", () => {
        expect(costRows(config({proposal_cost: null, proposal_deposit: null}), fmt)).toEqual([
            {label: "Deposit", value: "None"},
            {label: "Cost", value: "None"},
        ]);
    });

    it.each([
        ["ALWAYS", "BURN", "Always refunded"],
        ["ALWAYS", "TREASURY", "Always refunded"],
        ["ONLY_PASSED", "BURN", "Refunded only if it passes · else burned"],
        ["ONLY_PASSED", "TREASURY", "Refunded only if it passes · else to the treasury"],
        ["NEVER", "BURN", "Never refunded · burned"],
        ["NEVER", "TREASURY", "Never refunded · to the treasury"],
        // a destination this app does not know is not named
        ["ONLY_PASSED", "ELSEWHERE", "Refunded only if it passes"],
        ["NEVER", "ELSEWHERE", "Never refunded"],
    ])("the deposit is its amount; %s with a kept deposit to %s reads %j", (policy, kept, detail) => {
        const over = {deposit_refund_policy: policy, kept_deposit_destination: kept} as Partial<DaoConfig>;
        expect(costRows(config(over), fmt)[0]).toEqual({label: "Deposit", value: "9 BZE", detail});
    });

    it.each([
        ["TREASURY", "To the DAO's treasury"],
        ["BURN", "Burned"],
        ["ELSEWHERE", undefined],
    ])("the cost is its amount; %s puts %j beneath it", (destination, detail) => {
        expect(costRows(config({cost_destination: destination} as Partial<DaoConfig>), fmt)[1]).toEqual({label: "Cost", value: "5 BZE", detail});
    });
});
