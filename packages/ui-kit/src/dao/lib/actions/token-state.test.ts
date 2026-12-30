import {describe, expect, it} from "vitest";
import BigNumber from "bignumber.js";
import type {EncodeObject} from "@bze/bzejs/types";
import {DEFAULT_DENOM_BRANDING} from "../../../constants/branding";
import {ALPHA, DAO, DAO_ADDRESS, OTHER, SUB_ADDRESS, SUB_DAO, tokenCtx, tokenWith} from "../../test/composer-fixtures";
import {composeProposal} from "../propose/compose";
import {composeActions} from "./compose-action";
import {findAction} from "./registry";
import {composeAdminActions, innerToField} from "./sub-dao";
import {brandKitToFields, formFields, newDraftFields, TOKEN_ACTION_IDS, tokenActionGroups} from "./token";
import {supplyPreview, tokenFactsOf} from "./token-text";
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
            "token-mint": {amount: "5"}, "token-burn": {amount: "5"}, "token-metadata": {name: "Alpha Crew"}, "token-fees": {transferFeePct: "1"}, "token-brand-kit": {}, "token-transfer-admin": {newAdmin: OTHER},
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

describe("what an earlier action hands to the DAO", () => {
    it("is offered by the picker and accepted by the list, in a proposal and in the admin's run", () => {
        const ctx = tokenCtx({subDaos: [SUB_DAO], tokens: [tokenWith({admin: SUB_ADDRESS})]});
        const take = draft("sub-dao-execute", {daoId: SUB_DAO.dao.id, inner: innerToField([draft("token-transfer-admin", {newAdmin: DAO_ADDRESS})])});
        const [first] = run([take], ctx);
        expect(tokenActionGroups(ctx)).toEqual([]);
        expect(tokenActionGroups(contextAfter([first.msg!], ctx))[0].entries.map((e) => e.id)).toContain("token-mint");
        expect(errors([take, mint], ctx)).toEqual([undefined, undefined]);
        expect(composeAdminActions([take, mint], {...ctx, runsNow: true}, findAction, 0)).toMatchObject({ready: true});
        // not before it is handed over
        expect(composeAdminActions([mint, take], {...ctx, runsNow: true}, findAction, 0).error).toContain("Action 1: This action is not available");
    });
});

describe("the supply after earlier actions", () => {
    it("is what a later mint, burn or \"Supply, fixed\" starts from", () => {
        const ctx = tokenCtx();
        const after = (...drafts: ActionDraft[]) => contextAfter(run(drafts).map((c) => c.msg!), ctx);
        expect(tokenFactsOf(ALPHA, after(mint))?.supply).toBe("210327000000");
        expect(tokenFactsOf(ALPHA, after(mint, draft("token-burn", {amount: "7"})))?.supply).toBe("210320000000");
        expect(supplyPreview("mint", mint.fields, after(mint))).toBe("210,327 → 210,332");
        const unread = tokenCtx({tokens: [tokenWith({supply: null})]});
        expect(tokenFactsOf(ALPHA, contextAfter([run([mint])[0].msg!], unread))?.supply).toBeNull();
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

describe("a brand kit an earlier action changed", () => {
    const branded = tokenCtx({tokens: [tokenWith({brandKit: {kit: DEFAULT_DENOM_BRANDING}})]});
    const font = draft("token-brand-kit", {font: "roboto"});
    const color = draft("token-brand-kit", {"dark.primary": "#123456"});
    const remove = draft("token-brand-kit", {mode: "remove"});
    const kitsOf = (drafts: ActionDraft[]) => run(drafts, branded).map((c) => valueOf(c.msg).branding);
    const dark = {...DEFAULT_DENOM_BRANDING.dark, primary: "#123456"};

    it("a later one keeps it, in either order", () => {
        expect(kitsOf([font, color])).toEqual([{...DEFAULT_DENOM_BRANDING, font: "roboto"}, {...DEFAULT_DENOM_BRANDING, font: "roboto", dark}]);
        expect(kitsOf([color, font])).toEqual([{...DEFAULT_DENOM_BRANDING, dark}, {...DEFAULT_DENOM_BRANDING, font: "roboto", dark}]);
        expect(kitsOf([color])).toEqual([{...DEFAULT_DENOM_BRANDING, dark}]);
    });

    it("a removed one is gone for the next: it cannot be removed twice", () => {
        expect(errors([remove, remove], branded)).toEqual([undefined, "ALPHA has no brand kit."]);
        expect(errors([font, remove])).toEqual([undefined, undefined]);
    });

    it("a font or colour the user set stays set, also when the token had it already", () => {
        const whole = draft("token-brand-kit", brandKitToFields(DEFAULT_DENOM_BRANDING));
        expect(kitsOf([font, whole])[1]).toEqual(DEFAULT_DENOM_BRANDING);
        const primary = draft("token-brand-kit", {"dark.primary": DEFAULT_DENOM_BRANDING.dark.primary, "dark.text": "#ABCDEF"});
        expect(kitsOf([color, primary])[1]).toEqual({...DEFAULT_DENOM_BRANDING, dark: {...DEFAULT_DENOM_BRANDING.dark, text: "#ABCDEF"}});
    });
});

describe("a draft of a token form", () => {
    const ctx = tokenCtx();

    it("starts with the token alone, and is shown over what the token has", () => {
        const entry = findAction("token-fees")!;
        expect(newDraftFields(entry, ctx)).toEqual({denom: ALPHA});
        const [first] = run([draft("token-fees", {transferFeePct: "1"})]);
        expect(formFields("token-fees", {denom: ALPHA, gasSurchargePct: "50"}, contextAfter([first.msg!], ctx))).toEqual({denom: ALPHA, communityPool: "", transferFeePct: "1", gasSurchargePct: "50"});
    });

    it("any other action starts with all its fields", () => {
        const entry = findAction("pay")!;
        expect(newDraftFields(entry, ctx, {to: OTHER})).toEqual({...entry.initialFields(ctx), to: OTHER});
        expect(formFields("pay", {denom: "ubze", amount: "", to: ""}, ctx)).toEqual({denom: "ubze", amount: "", to: ""});
    });

    it("a field the user set is sent as set, also when it was the token's own value at the time", () => {
        // "Reset to defaults" while the transfer fee is 0 already; then it becomes 5 %, by an earlier action or on the chain
        const reset = draft("token-fees", {communityPool: "", transferFeePct: "0", gasSurchargePct: "0"});
        const raise = draft("token-fees", {transferFeePct: "5"});
        expect(valueOf(run([raise, reset])[1].msg)).toMatchObject({communityPool: "", transferFee: "0", gasSurcharge: "0"});
        const raised = tokenCtx({tokens: [tokenWith({fees: {communityPool: OTHER, transferFee: new BigNumber("0.05"), gasSurcharge: new BigNumber("0.1")}})]});
        expect(valueOf(run([reset], raised)[0].msg)).toMatchObject({communityPool: "", transferFee: "0", gasSurcharge: "0"});
        // the same for a text: both were set, one to what it was
        const {name} = tokenWith().metadata;
        const both = draft("token-metadata", {name, description: "New words"});
        expect(valueOf(run([draft("token-metadata", {name: "Alpha Crew"}), both])[1].msg).metadata).toMatchObject({name, description: "New words"});
    });

    it("only the token's own admin changes it", () => {
        const stranger = {typeUrl: "/bze.tokenfactory.MsgDisableMinting", value: {creator: OTHER, denom: ALPHA}};
        expect(contextAfter([stranger], ctx)).toBe(ctx);
        expect(contextAfter([{...stranger, value: {creator: DAO.address, denom: ALPHA}}], ctx).tokens?.[0].mintable).toBe(false);
    });
});
