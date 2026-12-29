import {describe, expect, it} from "vitest";
import {ACCEPT_ID} from "../actions/admin";
import {composeActions} from "../actions/compose-action";
import {PAY_ID} from "../actions/pay";
import {findAction} from "../actions/registry";
import {RULES_ID} from "../actions/rules";
import {SUB_ADMIN_ID, SUB_EXECUTE_ID} from "../actions/sub-dao";
import {TOKEN_BURN_ID, TOKEN_MINT_ID, TOKEN_STOP_MINTING_ID} from "../actions/token";
import type {ActionContext, ActionDraft} from "../actions/types";
import {ALPHA, ctxWith, OTHER, SUB_DAO, tokenCtx} from "../../test/composer-fixtures";
import {
    composeInPlace, contextAt, daoNameIn, draftForWay, isDraftTouched, joinsAtOnce, manageSubDao, moveDraft, newDraftKey, nextInnerKey, openingDraft, ruleChangesOf,
    subWayOf, subWaysOf,
} from "./staged-actions";

const draft = (key: string, type: string, fields: Record<string, string> = {}): ActionDraft => ({key, type, fields});
const entriesOf = (ctx: ActionContext, ...ids: string[]) => ids.map((id) => findAction(id)!).filter((e) => e.available(ctx.dao, ctx));

describe("the keys of the rows", () => {
    it("a new action gets a key of its own", () => {
        expect(newDraftKey()).not.toBe(newDraftKey());
    });

    it("an inner action follows the highest one, whatever was removed before it", () => {
        expect(nextInnerKey([])).toBe("inner0");
        expect(nextInnerKey([draft("inner2", PAY_ID), draft("inner0", PAY_ID)])).toBe("inner3");
    });
});

describe("an action's place in the list", () => {
    const stop = draft("a", TOKEN_STOP_MINTING_ID, {denom: ALPHA});
    const mint = draft("b", TOKEN_MINT_ID, {denom: ALPHA, amount: "10"});

    it("the token state is carried through: a mint after minting is turned off is refused, before it is not", () => {
        const ctx = tokenCtx();
        expect(composeInPlace([stop], mint, 1, ctx).composed.error).toContain("turns off minting");
        expect(composeInPlace([mint], stop, 1, ctx).composed.error).toBeUndefined();
    });

    it("the context of a place counts only what runs before it", () => {
        const ctx = tokenCtx();
        const composed = composeActions([stop, mint], ctx, findAction);
        expect(contextAt(composed, 0, ctx).tokens?.[0].mintable).toBe(true);
        expect(contextAt(composed, 1, ctx).tokens?.[0].mintable).toBe(false);
    });

    it("moves an action by one place and leaves the given list alone", () => {
        const list = [stop, mint];
        expect(moveDraft(list, 1, -1).map((d) => d.key)).toEqual(["b", "a"]);
        expect(list.map((d) => d.key)).toEqual(["a", "b"]);
    });
});

describe("what a form starts from", () => {
    it("is untouched until a value differs from the start", () => {
        const ctx = tokenCtx();
        const entry = findAction(TOKEN_BURN_ID)!;
        expect(isDraftTouched(draft("a", TOKEN_BURN_ID, {denom: ALPHA}), entry, ctx)).toBe(false);
        expect(isDraftTouched(draft("a", TOKEN_BURN_ID, {denom: ALPHA, amount: "1"}), entry, ctx)).toBe(true);
    });

    it("only an accept with its nomination chosen joins the list without a form", () => {
        expect(joinsAtOnce({type: ACCEPT_ID, fields: {daoId: "9"}})).toBe(true);
        expect(joinsAtOnce({type: ACCEPT_ID})).toBe(false);
        expect(joinsAtOnce({type: PAY_ID})).toBe(false);
    });

    it("a link opens the form of an action that is offered, with its fields", () => {
        const ctx = ctxWith({subDaos: [SUB_DAO]});
        expect(openingDraft({type: PAY_ID}, ctx, () => "k")).toMatchObject({key: "k", type: PAY_ID});
        expect(openingDraft({type: SUB_ADMIN_ID, fields: {daoId: "7", mode: "voters"}}, ctx, () => "k")?.fields).toMatchObject({daoId: "7", mode: "voters"});
    });

    it("a link opens nothing for an unknown action, one not offered, or a SubDAO this DAO does not run", () => {
        const ctx = ctxWith({subDaos: [SUB_DAO]});
        expect(openingDraft({type: "no-such-action"}, ctx, () => "k")).toBeNull();
        expect(openingDraft({type: TOKEN_MINT_ID}, ctx, () => "k")).toBeNull();
        expect(openingDraft({type: SUB_EXECUTE_ID, fields: {daoId: "99"}}, ctx, () => "k")).toBeNull();
    });
});

describe("managing a SubDAO", () => {
    const ctx = ctxWith({subDaos: [SUB_DAO], incoming: [{id: "9", name: "Hive", address: OTHER}]});
    const entries = entriesOf(ctx, SUB_EXECUTE_ID, SUB_ADMIN_ID);

    it("offers withdraw only while a nomination is pending", () => {
        expect(subWaysOf(SUB_DAO, entries)).toEqual(["execute", "nominate", "voters"]);
        expect(subWaysOf({...SUB_DAO, dao: {...SUB_DAO.dao, pending_admin: OTHER}}, entries)).toEqual(["execute", "nominate", "withdraw", "voters"]);
    });

    it("another way keeps the SubDAO and the row, and drops what was filled in", () => {
        const first = draft("k", SUB_ADMIN_ID, {daoId: "7", mode: "nominate", nominee: OTHER});
        const run = draftForWay(first, SUB_DAO, "execute", ctx);
        expect(run).toMatchObject({key: "k", type: SUB_EXECUTE_ID, fields: {daoId: "7", inner: ""}});
        expect(subWayOf(run)).toBe("execute");
        const voters = draftForWay(run, SUB_DAO, "voters", ctx);
        expect(voters).toMatchObject({key: "k", type: SUB_ADMIN_ID, fields: {daoId: "7", mode: "voters"}});
        expect(subWayOf(voters)).toBe("voters");
    });

    it("its row opens the actions it runs, else its admin", () => {
        expect(manageSubDao(entries, "7")).toEqual({type: SUB_EXECUTE_ID, fields: {daoId: "7", inner: ""}});
        expect(manageSubDao(entries.filter((e) => e.id === SUB_ADMIN_ID), "7")).toEqual({type: SUB_ADMIN_ID, fields: {daoId: "7"}});
    });

    it("names the DAOs of the context, never by number", () => {
        const nameOf = daoNameIn(ctx);
        expect(["4", "7", "9", "12"].map(nameOf)).toEqual(["Founders", "Garden club", "Hive", "another DAO"]);
    });
});

describe("ruleChangesOf", () => {
    it("lists nothing for today's rules, and is null for an action that is not a rules change", () => {
        const ctx = ctxWith();
        const rules = composeInPlace([], draft("a", RULES_ID, findAction(RULES_ID)!.initialFields(ctx)), 0, ctx).composed;
        expect(rules.msg ? ruleChangesOf(rules, ctx, (c) => c.amount) : []).toEqual([]);
        const pay = composeInPlace([], draft("a", PAY_ID, {denom: "ubze", amount: "1", to: OTHER}), 0, ctx).composed;
        expect(ruleChangesOf(pay, ctx, (c) => c.amount)).toBeNull();
    });
});
