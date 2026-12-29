import {describe, expect, it} from "vitest";
import type {EncodeObject} from "@bze/bzejs/types";
import {ALPHA, DAO, DAO_ADDRESS, OTHER, SUB_ADDRESS, SUB_DAO, tokenCtx, tokenWith} from "../../test/composer-fixtures";
import {composeProposal} from "../propose/compose";
import {composeActions} from "./compose-action";
import {findAction} from "./registry";
import {composeAdminActions, innerToField} from "./sub-dao";
import {formFields, ownFields, TOKEN_ACTION_IDS} from "./token";
import {contextAfter} from "./treasury";
import type {ActionContext, ActionDraft} from "./types";

let keys = 0;
const draft = (type: string, fields: Record<string, string> = {}): ActionDraft => ({key: `k${keys++}`, type, fields: type.startsWith("token-") ? {denom: ALPHA, ...fields} : fields});
const custom = (json: Record<string, unknown>) => draft("custom", {json: JSON.stringify({creator: DAO_ADDRESS, ...json})});
const stop = draft("token-stop-minting");
const renounce = draft("token-renounce-admin");
const transfer = draft("token-transfer-admin", {newAdmin: OTHER});
const mint = draft("token-mint", {amount: "5"});
const run = (drafts: ActionDraft[], ctx: ActionContext = tokenCtx()) => composeActions(drafts, ctx, findAction);
const errors = (drafts: ActionDraft[], ctx?: ActionContext) => run(drafts, ctx).map((c) => c.error);
const valueOf = (msg: EncodeObject | undefined) => msg?.value as Record<string, unknown>;

const NO_MINT = "An earlier action turns off minting ALPHA for good.";
const GONE = "An earlier action gives up the admin of ALPHA.";

describe("what an earlier action ends", () => {
    it("no mint after minting is turned off, whichever way it was written; before it is fine", () => {
        expect(errors([stop, mint])).toEqual([undefined, NO_MINT]);
        expect(errors([stop, draft("token-stop-minting")])).toEqual([undefined, NO_MINT]);
        expect(errors([custom({"@type": "/bze.tokenfactory.MsgDisableMinting", denom: ALPHA}), mint])).toEqual([undefined, NO_MINT]);
        expect(errors([mint, stop])).toEqual([undefined, undefined]);
    });

    it.each([["renounced", renounce], ["transferred", transfer]])("no token action once the admin is %s", (_name, end) => {
        const later: Record<string, Record<string, string>> = {
            "token-mint": {amount: "5"}, "token-burn": {amount: "5"}, "token-metadata": {name: "Alpha Crew"}, "token-fees": {transferFeePct: "1"}, "token-transfer-admin": {newAdmin: OTHER},
        };
        for (const type of TOKEN_ACTION_IDS) {
            expect(errors([end, draft(type, later[type])]), type).toEqual([undefined, GONE]);
        }
        expect(errors([mint, end])).toEqual([undefined, undefined]);
    });

    it("is refused in a proposal, in the admin's run and among a SubDAO's own actions", () => {
        const proposal = composeProposal({title: "Mint", summary: "", expedited: false, actions: [stop, mint]}, tokenCtx());
        expect(proposal).toMatchObject({ready: false, msgs: []});
        expect(proposal.actions[1].error).toBe(NO_MINT);
        expect(composeAdminActions([renounce, mint], tokenCtx({runsNow: true}), findAction, 0)).toMatchObject({ready: false, error: `Action 2: ${GONE}`});

        const ctx = tokenCtx({subDaos: [SUB_DAO], tokens: [tokenWith({admin: SUB_ADDRESS})]});
        const asSub = (...inner: ActionDraft[]) => draft("sub-dao-execute", {daoId: SUB_DAO.dao.id, inner: innerToField(inner)});
        expect(errors([asSub(stop, mint)], ctx)[0]).toContain(NO_MINT);
        // two runs of the same SubDAO follow each other too
        const [first, second] = errors([asSub(stop), asSub(mint)], ctx);
        expect(first).toBeUndefined();
        expect(second).toContain(NO_MINT);
    });

    it("a token handed to a SubDAO is the SubDAO's from there on", () => {
        const ctx = tokenCtx({subDaos: [SUB_DAO]});
        const hand = draft("token-transfer-admin", {newAdmin: SUB_ADDRESS});
        const asSub = draft("sub-dao-execute", {daoId: SUB_DAO.dao.id, inner: innerToField([mint])});
        expect(errors([hand, asSub], ctx)).toEqual([undefined, undefined]);
        expect(errors([asSub, hand], ctx)[0]).toContain("This action is not available for Garden club.");
    });
});

describe("settings an earlier action changed", () => {
    const transferFee = draft("token-fees", {transferFeePct: "1"});
    const surcharge = draft("token-fees", {gasSurchargePct: "50"});
    const feesOf = (drafts: ActionDraft[]) => run(drafts).map((c) => valueOf(c.msg));

    it("a later fees action keeps them, and is worked out again when the order changes or one is removed", () => {
        expect(feesOf([transferFee, surcharge])).toMatchObject([{transferFee: "0.01", gasSurcharge: "0"}, {transferFee: "0.01", gasSurcharge: "0.5"}]);
        expect(feesOf([surcharge, transferFee])).toMatchObject([{transferFee: "0", gasSurcharge: "0.5"}, {transferFee: "0.01", gasSurcharge: "0.5"}]);
        expect(feesOf([surcharge])).toMatchObject([{transferFee: "0", gasSurcharge: "0.5"}]);
        // a custom message before it counts the same
        const typed = custom({"@type": "/bze.tokenfactory.MsgSetDenomConfig", denom: ALPHA, community_pool: OTHER, transfer_fee: "0.02", gas_surcharge: "0"});
        expect(feesOf([typed, surcharge])[1]).toMatchObject({communityPool: OTHER, transferFee: "0.02", gasSurcharge: "0.5"});
    });

    it("the same change twice is refused at the second", () => {
        expect(errors([transferFee, draft("token-fees", {transferFeePct: "1"})])[1]).toMatch(/same as today/);
    });

    it("a later name or description keeps the other text and everything else", () => {
        const name = draft("token-metadata", {name: "Alpha Crew"});
        const description = draft("token-metadata", {description: "New words"});
        const metadataOf = (drafts: ActionDraft[]) => run(drafts).map((c) => valueOf(c.msg).metadata);
        const {description: old, name: oldName} = tokenWith().metadata;
        const [, second] = metadataOf([name, description]);
        expect(second).toMatchObject({name: "Alpha Crew", description: "New words", symbol: "ALPHA", uri: "ipfs://logo", uriHash: "abc"});
        expect(second).toMatchObject({denomUnits: [{denom: ALPHA, exponent: 0, aliases: ["ualpha"]}, {denom: "alpha", exponent: 6, aliases: []}]});
        expect(metadataOf([description, name])).toMatchObject([{name: oldName, description: "New words"}, {name: "Alpha Crew", description: "New words"}]);
        expect(metadataOf([name])).toMatchObject([{name: "Alpha Crew", description: old}]);
    });
});

describe("a draft of a token form", () => {
    const ctx = tokenCtx();

    it("keeps only what was typed, and is shown over what the token has", () => {
        const own = ownFields("token-fees", {...formFields("token-fees", {denom: ALPHA}, ctx), gasSurchargePct: "50"}, ctx);
        expect(own).toEqual({denom: ALPHA, gasSurchargePct: "50"});
        const [first] = run([draft("token-fees", {transferFeePct: "1"})]);
        expect(formFields("token-fees", own, contextAfter([first.msg!], ctx))).toEqual({denom: ALPHA, communityPool: "", transferFeePct: "1", gasSurchargePct: "50"});
    });

    it("any other action is left as it is", () => {
        const fields = {denom: "ubze", amount: "", to: ""};
        expect(ownFields("pay", fields, ctx)).toBe(fields);
        expect(formFields("pay", fields, ctx)).toEqual(fields);
    });

    it("only the token's own admin changes it", () => {
        const stranger = {typeUrl: "/bze.tokenfactory.MsgDisableMinting", value: {creator: OTHER, denom: ALPHA}};
        expect(contextAfter([stranger], ctx)).toBe(ctx);
        expect(contextAfter([{...stranger, value: {creator: DAO.address, denom: ALPHA}}], ctx).tokens?.[0].mintable).toBe(false);
    });
});
