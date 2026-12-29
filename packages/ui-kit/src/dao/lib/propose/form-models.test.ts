import {describe, expect, it} from "vitest";
import {RULES_ID, rulesFromFields} from "../actions/rules";
import {availableActions, findAction} from "../actions/registry";
import {innerToField} from "../actions/sub-dao";
import {TOKEN_MINT_ID} from "../actions/token";
import {ALPHA, ctxWith, OTHER, STAKE_DAO, SUB_DAO, THIRD, tokenCtx, tokenWith, WALLET} from "../../test/composer-fixtures";
import {actionPickerGroups} from "./action-picker";
import {currentRulesFields, innerDraftsOf, lateDepositFields, membersAfterForm, payFormModel, rulesFormModel, tokenChoices} from "./form-models";

describe("payFormModel", () => {
    it("the held amount is a plain number for the field and a grouped one for people", () => {
        const ctx = ctxWith({treasury: [{denom: "ubze", amount: "5000000000"}]});
        expect(payFormModel({denom: "ubze"}, ctx)).toMatchObject({decimals: 6, heldAmount: "5000", heldText: "5,000 BZE"});
    });

    it("a token the app does not know is in its smallest unit", () => {
        const model = payFormModel({denom: "factory/bze1x/ulmn"}, ctxWith());
        expect(model).toMatchObject({decimals: null, heldAmount: "42", heldText: "42 ULMN"});
        expect(model.options.map((o) => o.denom)).toEqual(["ubze", "factory/bze1x/ulmn"]);
    });

    it("an unread treasury offers nothing", () => {
        expect(payFormModel({denom: "ubze"}, ctxWith({treasury: null}))).toMatchObject({heldAmount: null, heldText: null, options: []});
    });
});

describe("rulesFormModel", () => {
    const source = {kind: "sr" as const, id: "000000000017", lock: 7, stakingDenom: ALPHA};

    it("starts from today's rules, listed first", () => {
        const ctx = ctxWith();
        const model = rulesFormModel(currentRulesFields(ctx), ctx);
        expect(model.read.ok).toBe(true);
        expect(model.presets[0].name).toBe("Current rules");
        expect(model.depositDenom).toBe("ubze");
        expect(rulesFromFields(findAction(RULES_ID)!.initialFields(ctx)).ok).toBe(true);
    });

    it("a stakers' DAO deposits in the staked token, pinned after BZE", () => {
        const ctx = tokenCtx({dao: STAKE_DAO, sources: [{...source, own: "0"} as never]});
        const model = rulesFormModel(currentRulesFields(ctx), ctx);
        expect(model.stake).toBe(true);
        expect(model.depositDenom).toBe(ALPHA);
        expect(model.pins.map((p) => p.denom)).toEqual(["ubze", ALPHA]);
    });

    it("fills in no deposit for rules that are not the Token community preset", () => {
        const ctx = ctxWith();
        expect(lateDepositFields(rulesFormModel(currentRulesFields(ctx), ctx), ctx)).toBeNull();
        expect(lateDepositFields({read: rulesFromFields({}), depositDenom: "ubze"}, ctx)).toBeNull();
    });
});

describe("the lists of the forms", () => {
    it("counts only real addresses in the members after a change", () => {
        const ctx = ctxWith();
        expect(membersAfterForm({add: `${THIRD}\nnot-an-address`, remove: ""}, ctx)).toBe(3);
        expect(membersAfterForm({add: "", remove: OTHER}, ctx)).toBe(1);
        expect(membersAfterForm({add: WALLET, remove: ""}, ctx)).toBe(2);
    });

    it("reads the inner actions back, and shows unreadable text as an empty list", () => {
        const inner = innerToField([{key: "x", type: "pay", fields: {amount: "1"}}]);
        expect(innerDraftsOf({inner})).toMatchObject([{type: "pay", fields: {amount: "1"}}]);
        expect(innerDraftsOf({inner: "{"})).toEqual([]);
        expect(innerDraftsOf({})).toEqual([]);
    });

    it("offers a token action for the tokens it applies to, and tells two with the same ticker apart", () => {
        const twin = `factory/${OTHER}/alpha2`;
        const ctx = tokenCtx({tokens: [tokenWith(), tokenWith({denom: twin})]});
        const choices = tokenChoices(TOKEN_MINT_ID, ctx);
        expect(choices.map((c) => c.denom)).toEqual([ALPHA, twin]);
        expect(new Set(choices.map((c) => c.label)).size).toBe(2);
        expect(tokenChoices(TOKEN_MINT_ID, tokenCtx({tokens: [tokenWith({mintable: false}), tokenWith({denom: twin})]}))).toEqual([{denom: twin, label: "ALPHA"}]);
    });
});

describe("actionPickerGroups", () => {
    const groupsOf = (ctx: ReturnType<typeof ctxWith>) => actionPickerGroups(ctx, availableActions(ctx.dao, ctx));

    it("groups in the picker's order, with one group per token and the SubDAO actions per SubDAO", () => {
        const groups = groupsOf(tokenCtx({subDaos: [SUB_DAO]}));
        expect(groups.map((g) => g.title)).toEqual(["Basics", "Token · ALPHA", "This DAO", "SubDAOs"]);
        expect(groups[1].denom).toBe(ALPHA);
        const subs = groups[3];
        expect(subs.subDaos.map((s) => s.dao.name)).toEqual(["Garden club"]);
        expect(subs.subEntries).toHaveLength(2);
        expect(subs.entries.some((e) => subs.subEntries.includes(e))).toBe(false);
    });

    it("leaves out a group with nothing in it", () => {
        const titles = groupsOf(ctxWith()).map((g) => g.title);
        expect(titles).not.toContain("Other DAOs");
        expect(titles.some((t) => t.startsWith("Token"))).toBe(false);
    });

    it("a stale nomination is listed, with the note about nominations", () => {
        const ctx = ctxWith();
        const stale = {dao: {id: "9", name: "Hive", address: OTHER}} as never;
        const other = actionPickerGroups(ctx, availableActions(ctx.dao, ctx), [stale]).find((g) => g.title === "Other DAOs");
        expect(other).toMatchObject({nominations: true, entries: []});
        expect(other?.stale).toHaveLength(1);
    });
});
