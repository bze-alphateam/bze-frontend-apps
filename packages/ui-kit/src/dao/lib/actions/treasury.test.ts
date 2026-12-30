import {describe, expect, it} from "vitest";
import {ALPHA, ctxWith, DAO, OTHER, PARAMS, SUB_ADDRESS, SUB_DAO, tokenCtx, tokenWith} from "../../test/composer-fixtures";
import {composeProposal} from "../propose/compose";
import {composeActions} from "./compose-action";
import {findAction} from "./registry";
import {composeAdminActions, innerToField, subContext} from "./sub-dao";
import {contextAfter, treasurySpend, treasuryUse} from "./treasury";
import type {ActionContext, ActionDraft} from "./types";

let keys = 0;
const draft = (type: string, fields: Record<string, string>): ActionDraft => ({key: `k${keys++}`, type, fields});
const mint = (amount: string) => draft("token-mint", {denom: ALPHA, amount});
const burn = (amount: string) => draft("token-burn", {denom: ALPHA, amount});
const pay = (amount: string, denom = ALPHA) => draft("pay", {denom, amount, to: OTHER});
/** The DAO holds 1,000 ALPHA and 250 BZE. */
const holding = (over: Partial<ActionContext> = {}) => tokenCtx({treasury: [{denom: "ubze", amount: "250000000"}, {denom: ALPHA, amount: "1000000000"}], ...over});
const OVER = "Together with the actions before it, this takes more ALPHA than the treasury holds.";
const errors = (drafts: ActionDraft[], ctx = holding()) => composeActions(drafts, ctx, findAction).map((c) => c.error);

describe("treasurySpend", () => {
    const msg = (type: string, amount: string, creator = DAO.address) => ({typeUrl: `/bze.tokenfactory.${type}`, value: {creator, coins: `${amount}${ALPHA}`}});
    const spend = (...msgs: Parameters<typeof treasurySpend>[0]) => treasurySpend(msgs, {dao: DAO, params: PARAMS});

    it("counts the DAO's own burns", () => {
        expect(spend(msg("MsgBurn", "600"), msg("MsgBurn", "600"), msg("MsgBurn", "9", OTHER))).toEqual([{denom: ALPHA, amount: "1200"}]);
    });

    it("is what must be there before the first action: an earlier mint covers a later burn, not the other way round", () => {
        expect(spend(msg("MsgMint", "1000"), msg("MsgBurn", "600"))).toEqual([]);
        expect(spend(msg("MsgMint", "1000"), msg("MsgBurn", "1600"))).toEqual([{denom: ALPHA, amount: "600"}]);
        expect(spend(msg("MsgBurn", "600"), msg("MsgMint", "1000"))).toEqual([{denom: ALPHA, amount: "600"}]);
    });
});

describe("treasuryUse", () => {
    const mint = (amount: string) => ({typeUrl: "/bze.tokenfactory.MsgMint", value: {creator: DAO.address, coins: `${amount}${ALPHA}`}});
    const send = (amount: string) => ({typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: {fromAddress: DAO.address, amount: [{denom: ALPHA, amount}]}});
    const use = (...msgs: Parameters<typeof treasuryUse>[0]) => treasuryUse(msgs, {dao: DAO, params: PARAMS});

    it("splits what is needed into what is paid and what an earlier mint covers", () => {
        expect(use(mint("1000"), send("20000"))).toEqual([{denom: ALPHA, paid: "20000", minted: "1000", covered: "1000", needed: "19000"}]);
    });

    it("covers only what is spent after a mint", () => {
        expect(use(send("20000"), mint("1000"), send("500"))).toEqual([{denom: ALPHA, paid: "20500", minted: "1000", covered: "500", needed: "20000"}]);
    });

    it("counts no mint that comes after the payment", () => {
        expect(use(send("20000"), mint("1000"))).toEqual([{denom: ALPHA, paid: "20000", minted: "1000", covered: "0", needed: "20000"}]);
    });
});

describe("a list that burns more than its other actions leave", () => {
    it("two burns that fit alone are refused together, at the second", () => {
        expect(errors([burn("600"), burn("400")])).toEqual([undefined, undefined]);
        expect(errors([burn("600"), burn("600")])).toEqual([undefined, OVER]);
    });

    it("a payment and a burn too, in either order", () => {
        expect(errors([pay("600"), burn("600")])).toEqual([undefined, OVER]);
        expect(errors([burn("600"), pay("600")])).toEqual([undefined, OVER]);
        expect(errors([pay("1200"), burn("100")])).toEqual(["This takes more ALPHA than the treasury holds.", undefined]);
    });

    it("keeps the proposal and the admin's run from being ready", () => {
        const proposal = composeProposal({title: "Burn", summary: "", expedited: false, actions: [pay("600"), burn("600")]}, holding());
        expect(proposal).toMatchObject({ready: false, msgs: []});
        expect(proposal.actions[1].error).toBe(OVER);
        expect(composeAdminActions([burn("600"), burn("600")], holding({runsNow: true}), findAction, 0)).toMatchObject({ready: false, msgs: [], error: `Action 2: ${OVER}`});
    });

    it("is refused among a SubDAO's own actions as well", () => {
        const sub = {...SUB_DAO, treasury: [{denom: ALPHA, amount: "1000000000"}]};
        const ctx = holding({subDaos: [sub], tokens: [tokenWith({admin: SUB_ADDRESS})]});
        const run = (...inner: ActionDraft[]) => errors([draft("sub-dao-execute", {daoId: sub.dao.id, inner: innerToField(inner)})], ctx);
        expect(run(burn("600"))).toEqual([undefined]);
        expect(run(burn("600"), burn("600"))[0]).toContain(OVER);
    });

    it("payments alone above the treasury stay a warning in a proposal: it may fill up", () => {
        expect(errors([pay("600"), pay("600")])).toEqual([undefined, undefined]);
        expect(errors([burn("600"), pay("300", "ubze")])).toEqual([undefined, undefined]);
    });
});

describe("what an earlier action mints", () => {
    it("can be burned or paid by a later one", () => {
        expect(errors([mint("500"), burn("1500")])).toEqual([undefined, undefined]);
        expect(errors([burn("1500"), mint("500")])).toEqual(["The treasury holds less than this.", undefined]);
        expect(errors([mint("500"), pay("500")], holding({treasury: []}))).toEqual([undefined, undefined]);
        expect(composeAdminActions([mint("500"), pay("1500")], holding({runsNow: true}), findAction, 0).ready).toBe(true);
    });

    it("is in the context of what runs after it, but not in a SubDAO's treasury", () => {
        const ctx = contextAfter([{typeUrl: "/bze.tokenfactory.MsgMint", value: {creator: DAO.address, coins: `5${ALPHA}`}}], ctxWith({treasury: []}));
        expect(ctx.treasury).toEqual([{denom: ALPHA, amount: "5"}]);
        expect(ctx.minted).toEqual([{denom: ALPHA, amount: "5"}]);
        expect(subContext(ctx, SUB_DAO)).toMatchObject({treasury: SUB_DAO.treasury, minted: undefined});
    });
});
