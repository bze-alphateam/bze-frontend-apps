// @vitest-environment jsdom
import {useState} from "react";
import {describe, expect, it, vi} from "vitest";
import {act, renderHook} from "@testing-library/react";
import {ACCEPT_ID} from "../lib/actions/admin";
import {CREATE_SUB_DAO_ID} from "../lib/actions/create-sub-dao";
import {PAY_ID} from "../lib/actions/pay";
import {TOKEN_MINT_ID, TOKEN_STOP_MINTING_ID} from "../lib/actions/token";
import type {ActionContext, ActionDraft} from "../lib/actions/types";
import {ALPHA, ctxWith, OTHER, tokenCtx} from "../test/composer-fixtures";
import {useStagedActions, type StagedActionsInput} from "./useStagedActions";

const pay = (key: string, amount = "1"): ActionDraft => ({key, type: PAY_ID, fields: {denom: "ubze", amount, to: OTHER}});

/** The hook over a list the page keeps, as the composer does. */
const setup = (first: ActionDraft[] = [], ctx: ActionContext = ctxWith(), over: Partial<StagedActionsInput> = {}) => {
    const onEditing = vi.fn();
    const {result} = renderHook(() => {
        const [drafts, setDrafts] = useState(first);
        return {drafts, list: useStagedActions({drafts, ctx, maxActions: 3, onChange: setDrafts, onEditing, ...over})};
    });
    return {result, onEditing, run: (f: (list: (typeof result.current)["list"]) => void) => act(() => f(result.current.list))};
};

describe("useStagedActions", () => {
    it("an action joins the list only when its form is added", () => {
        const {result, onEditing, run} = setup();
        run((l) => l.setPicking(true));
        run((l) => l.pick(PAY_ID));
        expect(result.current.list.picking).toBe(false);
        expect(result.current.drafts).toEqual([]);
        expect(onEditing).toHaveBeenLastCalledWith(true);
        run((l) => l.changeDraft({...l.editor!.draft, fields: {denom: "ubze", amount: "2", to: OTHER}}));
        expect(result.current.list.place?.composed.error).toBeUndefined();
        run((l) => l.commit());
        expect(result.current.drafts).toMatchObject([{type: PAY_ID, fields: {amount: "2"}}]);
        expect(onEditing).toHaveBeenLastCalledWith(false);
        // told when it opened and when it closed, not on every change
        expect(onEditing).toHaveBeenCalledTimes(2);
    });

    it("cancel leaves the list as it was, and an edit replaces its own action", () => {
        const {result, run} = setup([pay("a"), pay("b", "5")]);
        run((l) => l.edit(1));
        run((l) => l.changeDraft(pay("b", "9")));
        run((l) => l.cancel());
        expect(result.current.drafts[1].fields.amount).toBe("5");
        run((l) => l.edit(1));
        run((l) => l.changeDraft(pay("b", "9")));
        run((l) => l.commit());
        expect(result.current.drafts.map((d) => d.fields.amount)).toEqual(["1", "9"]);
    });

    it("moving an action checks the list again in its new order", () => {
        const mint: ActionDraft = {key: "m", type: TOKEN_MINT_ID, fields: {denom: ALPHA, amount: "10"}};
        const stop: ActionDraft = {key: "s", type: TOKEN_STOP_MINTING_ID, fields: {denom: ALPHA}};
        const {result, run} = setup([mint, stop], tokenCtx());
        expect(result.current.list.composed.map((c) => !!c.error)).toEqual([false, false]);
        // minting is off at the end of the list, so it is not offered again
        expect(result.current.list.entries.some((e) => e.id === TOKEN_MINT_ID)).toBe(false);
        run((l) => l.moveUp(1));
        expect(result.current.drafts.map((d) => d.key)).toEqual(["s", "m"]);
        expect(result.current.list.composed.find((c) => c.key === "m")?.error).toContain("turns off minting");
        run((l) => l.remove("s"));
        expect(result.current.list.composed.map((c) => c.error)).toEqual([undefined]);
    });

    it("clears one action at once and asks for two or more", () => {
        const one = setup([pay("a")]);
        one.run((l) => l.clearAll());
        expect(one.result.current.drafts).toEqual([]);
        const two = setup([pay("a"), pay("b")]);
        two.run((l) => l.clearAll());
        expect(two.result.current.list.clearing).toBe(2);
        two.run((l) => l.keepAll());
        expect(two.result.current.drafts).toHaveLength(2);
        two.run((l) => l.clearAll());
        two.run((l) => l.confirmClear());
        expect(two.result.current.drafts).toEqual([]);
    });

    it("an accept picked for a nomination joins at once", () => {
        const {result, run} = setup([], ctxWith({incoming: [{id: "9", name: "Hive", address: OTHER}]}));
        run((l) => l.pick(ACCEPT_ID, {daoId: "9"}));
        expect(result.current.drafts).toMatchObject([{type: ACCEPT_ID, fields: {daoId: "9"}}]);
        expect(result.current.list.editor).toBeNull();
    });

    it("a new SubDAO opens the wizard with what the rest of the list spends", () => {
        const {result, run} = setup([pay("a", "3")]);
        run((l) => l.pick(CREATE_SUB_DAO_ID));
        expect(result.current.list.place).toBeNull();
        expect(result.current.list.wizard?.otherSpend).toEqual([{denom: "ubze", amount: "3000000"}]);
    });

    it("opens with a form when it is given one, and says when the list is full", () => {
        const {result} = setup([pay("a"), pay("b"), pay("c")], ctxWith(), {initialDraft: pay("d")});
        expect(result.current.list.editor).toEqual({draft: pay("d"), index: null});
        expect(result.current.list.full).toBe(true);
    });

    it("a nested list keeps positional keys", () => {
        const {result, run} = setup([pay("inner0")], ctxWith(), {nested: true});
        run((l) => l.pick(PAY_ID));
        expect(result.current.list.editor?.draft.key).toBe("inner1");
    });
});
