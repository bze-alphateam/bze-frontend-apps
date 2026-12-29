import BigNumber from "bignumber.js";
import {describe, expect, it} from "vitest";
import {DEFAULT_DENOM_BRANDING} from "../../../constants/branding";
import {BRANDING_TEMPLATES} from "../../../constants/branding_templates";
import {ALPHA, ctxWith, DAO, DAO_ADDRESS, OTHER, SUB_ADDRESS, SUB_DAO, THIRD, tokenCtx, tokenWith} from "../../test/composer-fixtures";
import {describeBuilt} from "../propose/describe";
import {ACTION_ENTRIES, availableActions} from "./registry";
import {subContext} from "./sub-dao";
import {
    brandKitToFields, startingFields, TOKEN_ACTION_IDS, tokenActionGroups, tokenBrandKitEntry, tokenBurnEntry, tokenFeeChanges, tokenFeesEntry, tokenMetadataEntry, tokenMintEntry,
    tokenRenounceEntry, tokenStopMintingEntry, tokenTransferEntry,
} from "./token";
import {daoAdminSubtitle, renounceTokenText, supplyPreview, tokenFactsOf, tokenFormTitle} from "./token-text";
import type {ActionContext} from "./types";

const BETA = `factory/${OTHER}/beta`;
const beta = (over = {}) => {
    const token = tokenWith({denom: BETA, ...over});
    return {...token, metadata: {...token.metadata, symbol: "BETA", name: "Beta"}};
};
const offered = (ctx: ActionContext) => availableActions(ctx.dao, ctx).map((e) => e.id).filter((id) => TOKEN_ACTION_IDS.includes(id));

describe("which token actions are offered", () => {
    it("every one to the admin of a token that can still be minted", () => {
        expect(offered(tokenCtx())).toEqual([...TOKEN_ACTION_IDS]);
    });

    it("no minting actions once minting is off", () => {
        expect(offered(tokenCtx({tokens: [tokenWith({mintable: false})]}))).toEqual(["token-burn", "token-metadata", "token-brand-kit", "token-fees", "token-transfer-admin", "token-renounce-admin"]);
    });

    it.each([
        ["the DAO is the admin of none", tokenCtx({tokens: []})],
        ["another account is the admin", tokenCtx({tokens: [tokenWith({admin: OTHER})]})],
        ["the tokens could not be read", tokenCtx({tokens: null})],
        ["the app does not read them", ctxWith()],
    ])("nothing when %s", (_name, ctx) => {
        expect(offered(ctx)).toEqual([]);
        expect(tokenActionGroups(ctx)).toEqual([]);
    });

    it("a sub-DAO gets its own tokens, not its parent's, and the parent not the sub-DAO's", () => {
        const ctx = tokenCtx({tokens: [tokenWith(), beta({admin: SUB_ADDRESS})], subDaos: [SUB_DAO]});
        expect(tokenActionGroups(ctx).map((g) => g.denom)).toEqual([ALPHA]);
        expect(tokenActionGroups(subContext(ctx, SUB_DAO)).map((g) => g.denom)).toEqual([BETA]);
        expect(offered(subContext(tokenCtx({subDaos: [SUB_DAO]}), SUB_DAO))).toEqual([]);
    });
});

describe("the picker's token groups", () => {
    it("one per token, named by its ticker, with what that token allows", () => {
        const ctx = tokenCtx({tokens: [tokenWith({mintable: false}), beta()]});
        const groups = tokenActionGroups(ctx);
        expect(groups.map((g) => g.title)).toEqual(["Token · ALPHA", "Token · BETA"]);
        expect(groups[0].entries.map((e) => e.id)).not.toContain("token-mint");
        expect(groups[1].entries.map((e) => e.label)).toEqual([
            "Mint", "Burn", "Turn off minting for good", "Edit name and description", "Edit brand kit", "Fees and community pool", "Transfer token admin", "Renounce token admin",
        ]);
    });

    it("two tokens with one ticker are told apart by their denoms", () => {
        const twin = {...beta(), metadata: tokenWith({denom: BETA}).metadata};
        const titles = tokenActionGroups(tokenCtx({tokens: [tokenWith(), twin]})).map((g) => g.title);
        expect(new Set(titles).size).toBe(2);
        expect(titles[0]).toMatch(/^Token · ALPHA \(/);
    });

    it("a form starts from the token it is opened for", () => {
        const ctx = tokenCtx({tokens: [tokenWith(), beta()]});
        expect(startingFields(tokenMetadataEntry, ctx)).toMatchObject({denom: ALPHA, name: "AlphaTeam"});
        expect(startingFields(tokenMetadataEntry, ctx, BETA)).toMatchObject({denom: BETA, name: "Beta"});
        // the first token has no minting left: the mint form starts from the one that has
        expect(startingFields(tokenMintEntry, tokenCtx({tokens: [tokenWith({mintable: false}), beta()]}))).toMatchObject({denom: BETA});
    });
});

describe("the token a form names", () => {
    it("must be one the DAO is the admin of", () => {
        for (const entry of ACTION_ENTRIES.filter((e) => TOKEN_ACTION_IDS.includes(e.id))) {
            expect(entry.validate({denom: BETA}, tokenCtx())).toBe("Choose a token this DAO is the admin of.");
            expect(entry.validate({denom: ALPHA}, tokenCtx({tokens: null}))).toBe("The tokens of this DAO could not be read. Try again in a moment.");
            expect(() => entry.build({denom: BETA}, tokenCtx())).toThrow();
        }
    });
});

describe("mint", () => {
    const fields = {denom: ALPHA, amount: "10000"};

    it("mints to the DAO: the chain mints to the signer", () => {
        expect(tokenMintEntry.build(fields, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgMint", value: {creator: DAO_ADDRESS, coins: `10000000000${ALPHA}`}});
    });

    it("refuses what cannot be minted", () => {
        for (const amount of ["", "0", "abc", "0.0000001"]) expect(tokenMintEntry.validate({denom: ALPHA, amount}, tokenCtx())).toBeTruthy();
        expect(tokenMintEntry.validate(fields, tokenCtx({tokens: [tokenWith({mintable: false})]}))).toBe("Minting ALPHA is off for good.");
    });

    it("a token the app does not list uses its own ticker and decimals", () => {
        const ctx = tokenCtx({tokens: [beta()]});
        expect(tokenMintEntry.build({denom: BETA, amount: "1.5"}, ctx).value).toMatchObject({coins: `1500000${BETA}`});
        expect(tokenFormTitle(tokenMintEntry, beta(), ctx)).toBe("Mint BETA");
    });

    it("previews the supply while the amount is good", () => {
        expect(supplyPreview("mint", fields, tokenCtx())).toBe("210,322 → 220,322");
        expect(supplyPreview("mint", {denom: ALPHA, amount: ""}, tokenCtx())).toBe("210,322");
        expect(supplyPreview("mint", fields, tokenCtx({tokens: [tokenWith({supply: null})]}))).toBeNull();
    });
});

describe("burn", () => {
    it("burns from the DAO's own account, up to all it holds", () => {
        expect(tokenBurnEntry.build({denom: ALPHA, amount: "15000"}, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgBurn", value: {creator: DAO_ADDRESS, coins: `15000000000${ALPHA}`}});
        expect(supplyPreview("burn", {denom: ALPHA, amount: "1000"}, tokenCtx())).toBe("210,322 → 209,322");
    });

    it("refuses more than the treasury holds, or an unknown treasury", () => {
        expect(tokenBurnEntry.validate({denom: ALPHA, amount: "15000.000001"}, tokenCtx())).toBe("The treasury holds less than this.");
        expect(tokenBurnEntry.validate({denom: ALPHA, amount: "1"}, tokenCtx({treasury: []}))).toBe("The treasury holds less than this.");
        expect(tokenBurnEntry.validate({denom: ALPHA, amount: "1"}, tokenCtx({treasury: null}))).toMatch(/could not be read/);
    });
});

describe("turn off minting", () => {
    it("names only the token, and is refused once it is off", () => {
        expect(tokenStopMintingEntry.build({denom: ALPHA}, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgDisableMinting", value: {creator: DAO_ADDRESS, denom: ALPHA}});
        expect(tokenStopMintingEntry.validate({denom: ALPHA}, tokenCtx({tokens: [tokenWith({mintable: false})]}))).toBe("Minting ALPHA is off for good.");
    });
});

describe("name and description", () => {
    const fields = {denom: ALPHA, name: "Alpha Crew", description: "The token of the Alpha team."};

    it("sends the whole metadata back with only the edited texts changed", () => {
        expect(tokenMetadataEntry.build(fields, tokenCtx())).toEqual({
            typeUrl: "/bze.tokenfactory.MsgSetDenomMetadata",
            value: {
                creator: DAO_ADDRESS,
                metadata: {
                    name: "Alpha Crew", description: "The token of the Alpha team.", symbol: "ALPHA", base: ALPHA, display: "alpha", uri: "ipfs://logo", uriHash: "abc",
                    denomUnits: [{denom: ALPHA, exponent: 0, aliases: ["ualpha"]}, {denom: "alpha", exponent: 6, aliases: []}],
                },
            },
        });
    });

    it("needs a change, a good name and a description that fits", () => {
        expect(tokenMetadataEntry.validate(tokenMetadataEntry.initialFields(tokenCtx()), tokenCtx())).toMatch(/same as today/);
        expect(tokenMetadataEntry.validate({...fields, name: "A"}, tokenCtx())).toBe("Name must be at least 2 characters.");
        expect(tokenMetadataEntry.validate({...fields, description: "x".repeat(513)}, tokenCtx())).toBe("Description must be at most 512 characters.");
        expect(tokenMetadataEntry.validate({...fields, name: "beezee"}, tokenCtx())).toMatch(/native token/);
    });

    it("warns about a verified token's name, only when the name changes", () => {
        const listedTokens = [{denom: "ibc/x", name: "Alpha Crew", ticker: "CREW", verified: true}];
        expect(tokenMetadataEntry.warnings?.(fields, tokenCtx({listedTokens}))).toHaveLength(1);
        expect(tokenMetadataEntry.warnings?.(fields, tokenCtx())).toEqual([]);
        expect(tokenMetadataEntry.warnings?.({...fields, name: "AlphaTeam"}, tokenCtx({listedTokens}))).toEqual([]);
    });
});

describe("brand kit", () => {
    const kit = DEFAULT_DENOM_BRANDING;
    const branded = tokenCtx({tokens: [tokenWith({brandKit: {kit}})]});
    const honey = BRANDING_TEMPLATES.find((t) => t.id === "honey")!.branding;

    it("starts from the token's kit, or from Honey when it has none", () => {
        expect(tokenBrandKitEntry.initialFields(branded)).toEqual({denom: ALPHA, mode: "edit", ...brandKitToFields(kit)});
        expect(tokenBrandKitEntry.initialFields(tokenCtx())).toMatchObject(brandKitToFields(honey));
        expect(tokenBrandKitEntry.validate(tokenBrandKitEntry.initialFields(tokenCtx()), tokenCtx())).toBeUndefined();
    });

    it("sends the whole kit with the edited colour", () => {
        const fields = {...tokenBrandKitEntry.initialFields(branded), "dark.primary": "#38BDF8"};
        expect(tokenBrandKitEntry.build(fields, branded)).toEqual({
            typeUrl: "/bze.tokenfactory.MsgSetDenomBranding",
            value: {creator: DAO_ADDRESS, denom: ALPHA, branding: {...kit, dark: {...kit.dark, primary: "#38BDF8"}}},
        });
    });

    it("needs a change, a listed font and full hex colours", () => {
        const fields = tokenBrandKitEntry.initialFields(branded);
        expect(tokenBrandKitEntry.validate(fields, branded)).toMatch(/same as today/);
        expect(tokenBrandKitEntry.validate({...fields, "light.background": "#FFF"}, branded)).toBe("Light background: Use a 6-digit hex colour like #1A2B3C.");
        expect(tokenBrandKitEntry.validate({...fields, font: "comic-sans"}, branded)).toBe("Pick one of the listed fonts.");
    });

    it("removes a kit only when there is one", () => {
        const fields = {denom: ALPHA, mode: "remove"};
        expect(tokenBrandKitEntry.build(fields, branded).value).toEqual({creator: DAO_ADDRESS, denom: ALPHA, branding: undefined});
        expect(tokenBrandKitEntry.validate(fields, tokenCtx())).toBe("ALPHA has no brand kit.");
        expect(tokenFormTitle(tokenBrandKitEntry, tokenWith(), branded, fields)).toBe("Remove brand kit");
        expect(tokenFormTitle(tokenBrandKitEntry, tokenWith(), branded)).toBe("Edit brand kit");
    });

    it("an unread kit blocks both", () => {
        const ctx = tokenCtx({tokens: [tokenWith({brandKit: null})]});
        for (const mode of ["edit", "remove"]) {
            expect(tokenBrandKitEntry.validate({denom: ALPHA, mode, ...brandKitToFields(kit)}, ctx)).toBe("The brand kit of ALPHA could not be read. Try again in a moment.");
        }
    });
});

describe("fees and community pool", () => {
    // finer than the form takes: 1.2345 %
    const odd = tokenWith({fees: {communityPool: THIRD, transferFee: new BigNumber("0.012345"), gasSurcharge: new BigNumber("0.5")}});

    it("starts from the token's fees and sends the untouched ones exactly as they are", () => {
        const ctx = tokenCtx({tokens: [odd]});
        const fields = tokenFeesEntry.initialFields(ctx);
        expect(fields).toEqual({denom: ALPHA, communityPool: THIRD, transferFeePct: "1.2345", gasSurchargePct: "50"});
        expect(tokenFeesEntry.build({...fields, gasSurchargePct: "10"}, ctx).value).toEqual({creator: DAO_ADDRESS, denom: ALPHA, communityPool: THIRD, transferFee: "0.012345", gasSurcharge: "0.1"});
        expect(tokenFeeChanges({...fields, gasSurchargePct: "10"}, ctx).map((c) => `${c.label} ${c.from} → ${c.to}`)).toEqual(["Gas surcharge 50% → 10%"]);
    });

    it("checks what was touched against the chain's limits, and needs a change", () => {
        const fields = tokenFeesEntry.initialFields(tokenCtx());
        expect(tokenFeesEntry.validate(fields, tokenCtx())).toMatch(/same as today/);
        expect(tokenFeesEntry.validate({...fields, transferFeePct: "5.01"}, tokenCtx())).toBe("Transfer fee can be at most 5%.");
        expect(tokenFeesEntry.validate({...fields, gasSurchargePct: "201"}, tokenCtx())).toBe("Gas surcharge can be at most 200%.");
        expect(tokenFeesEntry.validate({...fields, communityPool: "nope"}, tokenCtx())).toBeTruthy();
        expect(tokenFeeChanges({...fields, transferFeePct: "9"}, tokenCtx())).toEqual([]);
    });

    it("unread fees are never sent as zero", () => {
        const ctx = tokenCtx({tokens: [tokenWith({fees: null})]});
        expect(tokenFeesEntry.validate({...tokenFeesEntry.initialFields(ctx), transferFeePct: "1"}, ctx)).toBe("The fees of ALPHA could not be read. Try again in a moment.");
    });
});

describe("the token's admin", () => {
    it("goes to another account at once", () => {
        expect(tokenTransferEntry.build({denom: ALPHA, newAdmin: ` ${OTHER} `}, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgChangeAdmin", value: {creator: DAO_ADDRESS, denom: ALPHA, newAdmin: OTHER}});
        expect(tokenTransferEntry.validate({denom: ALPHA, newAdmin: ""}, tokenCtx())).toBe("Enter the address of the new admin.");
        expect(tokenTransferEntry.validate({denom: ALPHA, newAdmin: "cosmos1x"}, tokenCtx())).toMatch(/not a valid BeeZee address/);
        expect(tokenTransferEntry.validate({denom: ALPHA, newAdmin: DAO_ADDRESS}, tokenCtx())).toBe("This DAO is already the admin of ALPHA.");
    });

    it("is given up with an empty account", () => {
        expect(tokenRenounceEntry.build({denom: ALPHA}, tokenCtx()).value).toEqual({creator: DAO_ADDRESS, denom: ALPHA, newAdmin: ""});
        expect(renounceTokenText("ALPHA", true).ends[0]).toBe("Minting ALPHA, for good");
        expect(renounceTokenText("ALPHA", false).ends).not.toContain("Minting ALPHA, for good");
    });

    it("is told apart from the DAO's own admin", () => {
        expect(daoAdminSubtitle("AlphaTeam Council", ["ALPHA"])).toBe("Of AlphaTeam Council, not of ALPHA");
        expect(daoAdminSubtitle("AlphaTeam Council", [])).toBeNull();
    });
});

describe("what is built reads back as the action it is", () => {
    const fmt = (c: {denom: string; amount: string}) => `${c.amount} ${c.denom}`;
    const read = (msg: Parameters<typeof describeBuilt>[0]) => describeBuilt(msg, DAO, fmt, null, () => "ALPHA");
    const ctx = tokenCtx();

    it("through the codec, as the proposal page will show it", () => {
        expect(read(tokenMintEntry.build({denom: ALPHA, amount: "2"}, ctx))).toMatchObject({type: "token_mint", coin: {denom: ALPHA, amount: "2000000"}});
        expect(read(tokenBurnEntry.build({denom: ALPHA, amount: "2"}, ctx))).toMatchObject({type: "token_burn", coin: {denom: ALPHA, amount: "2000000"}});
        expect(read(tokenStopMintingEntry.build({denom: ALPHA}, ctx))).toEqual({type: "token_disable_minting", denom: ALPHA, token: "ALPHA"});
        expect(read(tokenMetadataEntry.build({denom: ALPHA, name: "Alpha Crew", description: ""}, ctx))).toMatchObject({type: "token_set_metadata", denom: ALPHA, name: "Alpha Crew", symbol: "ALPHA", description: ""});
        expect(read(tokenFeesEntry.build({...tokenFeesEntry.initialFields(ctx), transferFeePct: "1.25"}, ctx)))
            .toEqual({type: "token_set_fees", denom: ALPHA, token: "ALPHA", fees: {communityPool: "", transferFeePct: "1.25", gasSurchargePct: "0"}});
        const branded = tokenCtx({tokens: [tokenWith({brandKit: {kit: DEFAULT_DENOM_BRANDING}})]});
        const kitFields = {...tokenBrandKitEntry.initialFields(branded), font: "roboto"};
        expect(read(tokenBrandKitEntry.build(kitFields, branded))).toEqual({type: "token_set_branding", denom: ALPHA, token: "ALPHA", branding: {...DEFAULT_DENOM_BRANDING, font: "roboto"}});
        expect(read(tokenBrandKitEntry.build({denom: ALPHA, mode: "remove"}, branded))).toEqual({type: "token_set_branding", denom: ALPHA, token: "ALPHA", branding: null});
        expect(read(tokenRenounceEntry.build({denom: ALPHA}, ctx))).toMatchObject({type: "token_change_admin", newAdmin: ""});
    });

    it("the facts a card compares with are only those of the DAO's own tokens", () => {
        expect(tokenFactsOf(ALPHA, ctx)).toEqual({supply: "210322000000", decimals: 6, fees: {communityPool: "", transferFeePct: "0", gasSurchargePct: "0"}});
        expect(tokenFactsOf(BETA, ctx)).toBeUndefined();
    });
});
