import {describe, expect, it} from "vitest";
import type {MsgAction} from "./proposal-describe";
import {actionsHeading, membersAfter, tokenFactsAfter} from "./proposal-effects";

const HONEY = "factory/bze1maker/honey";
const mint = (amount: string, denom = HONEY): MsgAction => ({type: "token_mint", coin: {denom, amount}, to: "bze1dao", subDao: null});
const burn = (amount: string): MsgAction => ({type: "token_burn", coin: {denom: HONEY, amount}, from: "bze1dao", subDao: null});
const members = (add: string[], remove: string[]): MsgAction => ({type: "update_members", add, remove});

describe("actionsHeading", () => {
    it("follows what became of the proposal", () => {
        expect(actionsHeading("VOTING")).toBe("What it does if it passes");
        expect(actionsHeading("EXECUTED")).toBe("What it did");
        expect(actionsHeading("EXECUTION_FAILED")).toBe("What it tried to do");
        expect(actionsHeading("REJECTED")).toBe("What it would have done");
    });
});

describe("membersAfter", () => {
    it("counts every members change from the one before it", () => {
        expect(membersAfter([members(["a", "b"], []), mint("1"), members([], ["c"])], 3)).toEqual([5, null, 4]);
        expect(membersAfter([members(["a"], [])], null)).toEqual([null]);
    });
});

describe("tokenFactsAfter", () => {
    const factsOf = () => ({supply: "100", decimals: 6, fees: null});

    it("starts from the supply the actions before leave, also through a SubDAO's run", () => {
        const before = [mint("50"), {type: "admin_execute", daoId: "7", actions: [burn("20")]} as MsgAction, mint("9", "ubze")];

        expect(tokenFactsAfter(before, factsOf)(HONEY)?.supply).toBe("130");
        expect(tokenFactsAfter([], factsOf)(HONEY)?.supply).toBe("100");
    });

    it("knows nothing about a token without facts", () => {
        expect(tokenFactsAfter([mint("50")], undefined)(HONEY)).toBeUndefined();
        expect(tokenFactsAfter([mint("50")], () => ({supply: null, decimals: null, fees: null}))(HONEY)?.supply).toBeNull();
    });
});
