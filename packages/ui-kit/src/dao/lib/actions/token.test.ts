import BigNumber from "bignumber.js";
import {describe, expect, it} from "vitest";
import {bze} from "@bze/bzejs";
import {encodeMsgValue} from "../../../utils/signing_client_setup";
import {DEFAULT_DENOM_BRANDING} from "../../../constants/branding";
import {BRANDING_TEMPLATES} from "../../../constants/branding_templates";
import {ALPHA, ctxWith, DAO, DAO_ADDRESS, OTHER, SUB_ADDRESS, SUB_DAO, THIRD, tokenCtx, tokenWith} from "../../test/composer-fixtures";
import {describeBuilt} from "../propose/describe";
import {ACTION_ENTRIES, availableActions} from "./registry";
import {subContext} from "./sub-dao";
import {brandKitToFields, startingFields, TOKEN_ACTION_IDS, TOKEN_ENTRIES, tokenActionGroups, tokenFeeChanges, tokenMetadataIn} from "./token";
import {daoAdminSubtitle, renounceTokenText, supplyPreview, tokenFactsOf, tokenFormTitle} from "./token-text";
import type {ActionContext, ActionEntry} from "./types";

const entryOf = (id: string): ActionEntry => {
    const entry = TOKEN_ENTRIES.find((e) => e.id === id);
    if (!entry) throw new Error(`no token action ${id}`);
    return entry;
};
const [mintEntry, burnEntry, stopMintingEntry, metadataEntry, brandKitEntry, feesEntry, transferEntry, renounceEntry] = [
    "token-mint", "token-burn", "token-stop-minting", "token-metadata", "token-brand-kit", "token-fees", "token-transfer-admin", "token-renounce-admin",
].map(entryOf);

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
        expect(startingFields(metadataEntry, ctx)).toMatchObject({denom: ALPHA, name: "AlphaTeam"});
        expect(startingFields(metadataEntry, ctx, BETA)).toMatchObject({denom: BETA, name: "Beta"});
        // the first token has no minting left: the mint form starts from the one that has
        expect(startingFields(mintEntry, tokenCtx({tokens: [tokenWith({mintable: false}), beta()]}))).toMatchObject({denom: BETA});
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
        expect(mintEntry.build(fields, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgMint", value: {creator: DAO_ADDRESS, coins: `10000000000${ALPHA}`}});
    });

    it("refuses what cannot be minted", () => {
        for (const amount of ["", "0", "abc", "0.0000001"]) expect(mintEntry.validate({denom: ALPHA, amount}, tokenCtx())).toBeTruthy();
        expect(mintEntry.validate(fields, tokenCtx({tokens: [tokenWith({mintable: false})]}))).toBe("Minting ALPHA is off for good.");
    });

    /** A token whose display unit has this exponent; 0 is a single unit. */
    const withDecimals = (exponent: number) => {
        const token = tokenWith();
        const base = {denom: ALPHA, exponent: 0, aliases: []};
        return {...token, metadata: {...token.metadata, ...(exponent === 0 ? {display: ALPHA, denom_units: [base]} : {denom_units: [base, {denom: "alpha", exponent, aliases: []}]})}};
    };

    it.each([
        [0, "2500", `2500${ALPHA}`],
        [18, "2500.5", `2500500000000000000000${ALPHA}`],
    ])("%i decimals come from the token's metadata, whatever the asset list says", (exponent, amount, coins) => {
        for (const listed of [null, 0, 6]) {
            const ctx = tokenCtx({tokens: [withDecimals(exponent)], treasury: [{denom: ALPHA, amount: "2500500000000000000000"}], decimalsOf: () => listed});
            expect(mintEntry.build({denom: ALPHA, amount}, ctx).value).toMatchObject({coins});
            expect(burnEntry.build({denom: ALPHA, amount}, ctx).value).toMatchObject({coins});
            expect(tokenFactsOf(ALPHA, ctx)?.decimals).toBe(exponent);
        }
        expect(mintEntry.validate({denom: ALPHA, amount: "0.5"}, tokenCtx({tokens: [withDecimals(0)]}))).toBeTruthy();
    });

    it("decimals nobody knows block the amounts; the asset list is asked when the metadata has none", () => {
        const token = tokenWith();
        const noUnit = {...token, metadata: {...token.metadata, display: ""}};
        const unknown = tokenCtx({tokens: [noUnit], decimalsOf: () => null, ticker: () => "ALPHA"});
        for (const entry of [mintEntry, burnEntry]) {
            expect(entry.validate({denom: ALPHA, amount: "1"}, unknown)).toBe("The decimals of ALPHA are not known, so an amount can't be entered.");
            expect(() => entry.build({denom: ALPHA, amount: "1"}, unknown)).toThrow("decimals");
        }
        expect(supplyPreview("mint", {denom: ALPHA, amount: "1"}, unknown)).toBeNull();
        expect(mintEntry.build({denom: ALPHA, amount: "1"}, tokenCtx({tokens: [noUnit], decimalsOf: () => 8})).value).toMatchObject({coins: `100000000${ALPHA}`});
    });

    it("a token the app does not list uses its own ticker", () => {
        const ctx = tokenCtx({tokens: [beta()]});
        expect(mintEntry.build({denom: BETA, amount: "1.5"}, ctx).value).toMatchObject({coins: `1500000${BETA}`});
        expect(tokenFormTitle(mintEntry, beta(), ctx)).toBe("Mint BETA");
    });

    it("previews the supply while the amount is good", () => {
        expect(supplyPreview("mint", fields, tokenCtx())).toBe("210,322 → 220,322");
        expect(supplyPreview("mint", {denom: ALPHA, amount: ""}, tokenCtx())).toBe("210,322");
        expect(supplyPreview("mint", fields, tokenCtx({tokens: [tokenWith({supply: null})]}))).toBeNull();
    });
});

describe("burn", () => {
    it("burns from the DAO's own account, up to all it holds", () => {
        expect(burnEntry.build({denom: ALPHA, amount: "15000"}, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgBurn", value: {creator: DAO_ADDRESS, coins: `15000000000${ALPHA}`}});
        expect(supplyPreview("burn", {denom: ALPHA, amount: "1000"}, tokenCtx())).toBe("210,322 → 209,322");
    });

    it("refuses more than the treasury holds, or an unknown treasury", () => {
        expect(burnEntry.validate({denom: ALPHA, amount: "15000.000001"}, tokenCtx())).toBe("The treasury holds less than this.");
        expect(burnEntry.validate({denom: ALPHA, amount: "1"}, tokenCtx({treasury: []}))).toBe("The treasury holds less than this.");
        expect(burnEntry.validate({denom: ALPHA, amount: "1"}, tokenCtx({treasury: null}))).toMatch(/could not be read/);
    });
});

describe("turn off minting", () => {
    it("names only the token, and is refused once it is off", () => {
        expect(stopMintingEntry.build({denom: ALPHA}, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgDisableMinting", value: {creator: DAO_ADDRESS, denom: ALPHA}});
        expect(stopMintingEntry.validate({denom: ALPHA}, tokenCtx({tokens: [tokenWith({mintable: false})]}))).toBe("Minting ALPHA is off for good.");
    });
});

describe("name and description", () => {
    const fields = {denom: ALPHA, name: "Alpha Crew", description: "The token of the Alpha team."};

    it("sends the whole metadata back with only the edited texts changed", () => {
        expect(metadataEntry.build(fields, tokenCtx())).toEqual({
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
        expect(metadataEntry.validate(metadataEntry.initialFields(tokenCtx()), tokenCtx())).toMatch(/same as today/);
        expect(metadataEntry.validate({...fields, name: "A"}, tokenCtx())).toBe("Name must be at least 2 characters.");
        expect(metadataEntry.validate({...fields, description: "x".repeat(513)}, tokenCtx())).toBe("Description must be at most 512 characters.");
        expect(metadataEntry.validate({...fields, name: "beezee"}, tokenCtx())).toMatch(/native token/);
    });

    it("is blocked when the chain would refuse the metadata that goes back with it", () => {
        const token = tokenWith();
        const old = (over: Partial<typeof token.metadata>) => tokenCtx({tokens: [{...token, metadata: {...token.metadata, ...over}}]});
        expect(metadataEntry.validate(fields, old({symbol: ""}))).toBe("This can't be changed: the token's metadata on the chain is not valid (no ticker).");
        expect(metadataEntry.validate(fields, old({display: ""}))).toBe("This can't be changed: the token's metadata on the chain is not valid (no valid display unit).");
        expect(() => metadataEntry.build(fields, old({symbol: ""}))).toThrow("no ticker");
        // a missing name is what the edit repairs
        expect(metadataEntry.validate(fields, old({name: ""}))).toBeUndefined();
    });

    it("warns about a verified token's name, only when the name changes", () => {
        const listedTokens = [{denom: "ibc/x", name: "Alpha Crew", ticker: "CREW", verified: true}];
        expect(metadataEntry.warnings?.(fields, tokenCtx({listedTokens}))).toEqual(["Alpha Crew is already the name of CREW (verified). Holders may confuse the two."]);
        expect(metadataEntry.warnings?.(fields, tokenCtx())).toEqual([]);
        expect(metadataEntry.warnings?.({...fields, name: "AlphaTeam"}, tokenCtx({listedTokens}))).toEqual([]);
    });
});

describe("brand kit", () => {
    const kit = DEFAULT_DENOM_BRANDING;
    const branded = tokenCtx({tokens: [tokenWith({brandKit: {kit}})]});
    const honey = BRANDING_TEMPLATES.find((t) => t.id === "honey")!.branding;

    it("starts from the token's kit, or from Honey when it has none", () => {
        expect(brandKitEntry.initialFields(branded)).toEqual({denom: ALPHA, mode: "edit", ...brandKitToFields(kit)});
        expect(brandKitEntry.initialFields(tokenCtx())).toMatchObject(brandKitToFields(honey));
        expect(brandKitEntry.validate(brandKitEntry.initialFields(tokenCtx()), tokenCtx())).toBeUndefined();
    });

    it("sends the whole kit with the edited colour", () => {
        const fields = {...brandKitEntry.initialFields(branded), "dark.primary": "#38BDF8"};
        expect(brandKitEntry.build(fields, branded)).toEqual({
            typeUrl: "/bze.tokenfactory.MsgSetDenomBranding",
            value: {creator: DAO_ADDRESS, denom: ALPHA, branding: {...kit, dark: {...kit.dark, primary: "#38BDF8"}}},
        });
    });

    it("needs a change, a listed font and full hex colours", () => {
        const fields = brandKitEntry.initialFields(branded);
        expect(brandKitEntry.validate(fields, branded)).toMatch(/same as today/);
        expect(brandKitEntry.validate({...fields, "light.background": "#FFF"}, branded)).toBe("Light background: Use a 6-digit hex colour like #1A2B3C.");
        expect(brandKitEntry.validate({...fields, font: "comic-sans"}, branded)).toBe("Pick one of the listed fonts.");
    });

    it("removes a kit only when there is one", () => {
        const fields = {denom: ALPHA, mode: "remove"};
        expect(brandKitEntry.build(fields, branded).value).toEqual({creator: DAO_ADDRESS, denom: ALPHA, branding: undefined});
        expect(brandKitEntry.validate(fields, tokenCtx())).toBe("ALPHA has no brand kit.");
        expect(tokenFormTitle(brandKitEntry, tokenWith(), branded, fields)).toBe("Remove brand kit");
        expect(tokenFormTitle(brandKitEntry, tokenWith(), branded)).toBe("Edit brand kit");
    });

    it("an unread kit blocks both", () => {
        const ctx = tokenCtx({tokens: [tokenWith({brandKit: null})]});
        for (const mode of ["edit", "remove"]) {
            expect(brandKitEntry.validate({denom: ALPHA, mode, ...brandKitToFields(kit)}, ctx)).toBe("The brand kit of ALPHA could not be read. Try again in a moment.");
        }
    });
});

describe("fees and community pool", () => {
    // finer than the form takes: 1.2345 %
    const odd = tokenWith({fees: {communityPool: THIRD, transferFee: new BigNumber("0.012345"), gasSurcharge: new BigNumber("0.5")}});

    it("starts from the token's fees and sends the untouched ones exactly as they are", () => {
        const ctx = tokenCtx({tokens: [odd]});
        const fields = feesEntry.initialFields(ctx);
        expect(fields).toEqual({denom: ALPHA, communityPool: THIRD, transferFeePct: "1.2345", gasSurchargePct: "50"});
        expect(feesEntry.build({...fields, gasSurchargePct: "10"}, ctx).value).toEqual({creator: DAO_ADDRESS, denom: ALPHA, communityPool: THIRD, transferFee: "0.012345", gasSurcharge: "0.1"});
        expect(tokenFeeChanges({...fields, gasSurchargePct: "10"}, ctx).map((c) => `${c.label} ${c.from} → ${c.to}`)).toEqual(["Gas surcharge 50% → 10%"]);
    });

    it("checks what was touched against the chain's limits, and needs a change", () => {
        const fields = feesEntry.initialFields(tokenCtx());
        expect(feesEntry.validate(fields, tokenCtx())).toMatch(/same as today/);
        expect(feesEntry.validate({...fields, transferFeePct: "5.01"}, tokenCtx())).toBe("Transfer fee can be at most 5%.");
        expect(feesEntry.validate({...fields, gasSurchargePct: "201"}, tokenCtx())).toBe("Gas surcharge can be at most 200%.");
        expect(feesEntry.validate({...fields, communityPool: "nope"}, tokenCtx())).toBeTruthy();
        expect(tokenFeeChanges({...fields, transferFeePct: "9"}, tokenCtx())).toEqual([]);
    });

    it("unread fees are never sent as zero", () => {
        const ctx = tokenCtx({tokens: [tokenWith({fees: null})]});
        expect(feesEntry.validate({...feesEntry.initialFields(ctx), transferFeePct: "1"}, ctx)).toBe("The fees of ALPHA could not be read. Try again in a moment.");
    });
});

describe("the token's admin", () => {
    it("goes to another account at once", () => {
        expect(transferEntry.build({denom: ALPHA, newAdmin: ` ${OTHER} `}, tokenCtx())).toEqual({typeUrl: "/bze.tokenfactory.MsgChangeAdmin", value: {creator: DAO_ADDRESS, denom: ALPHA, newAdmin: OTHER}});
        expect(transferEntry.validate({denom: ALPHA, newAdmin: ""}, tokenCtx())).toBe("Enter the address of the new admin.");
        expect(transferEntry.validate({denom: ALPHA, newAdmin: "cosmos1x"}, tokenCtx())).toMatch(/not a valid BeeZee address/);
        expect(transferEntry.validate({denom: ALPHA, newAdmin: DAO_ADDRESS}, tokenCtx())).toBe("This DAO is already the admin of ALPHA.");
    });

    it("is given up with an empty account", () => {
        expect(renounceEntry.build({denom: ALPHA}, tokenCtx()).value).toEqual({creator: DAO_ADDRESS, denom: ALPHA, newAdmin: ""});
        expect(renounceTokenText("ALPHA", true).ends[0]).toBe("Minting ALPHA, for good");
        expect(renounceTokenText("ALPHA", false).ends).not.toContain("Minting ALPHA, for good");
    });

    it("is told apart from the DAO's own admin", () => {
        expect(daoAdminSubtitle("AlphaTeam Council", ["ALPHA"])).toBe("Of AlphaTeam Council, not of ALPHA");
        expect(daoAdminSubtitle("AlphaTeam Council", [])).toBeNull();
    });
});

describe("what is built, once encoded", () => {
    const fmt = (c: {denom: string; amount: string}) => `${c.amount} ${c.denom}`;
    const ctx = tokenCtx();
    const fees = tokenWith({fees: {communityPool: THIRD, transferFee: new BigNumber("0.01"), gasSurcharge: new BigNumber("0.5")}});
    const {MsgMint, MsgBurn, MsgDisableMinting, MsgSetDenomMetadata, MsgSetDenomBranding, MsgSetDenomConfig, MsgChangeAdmin} = bze.tokenfactory;
    const branded = tokenCtx({tokens: [tokenWith({brandKit: {kit: DEFAULT_DENOM_BRANDING}})]});
    const built = {
        mint: mintEntry.build({denom: ALPHA, amount: "2"}, ctx),
        burn: burnEntry.build({denom: ALPHA, amount: "3"}, ctx),
        stopMinting: stopMintingEntry.build({denom: ALPHA}, ctx),
        metadata: metadataEntry.build({denom: ALPHA, name: "Alpha Crew", description: "New words"}, ctx),
        brandKit: brandKitEntry.build({...brandKitEntry.initialFields(branded), font: "roboto"}, branded),
        noBrandKit: brandKitEntry.build({denom: ALPHA, mode: "remove"}, branded),
        fees: feesEntry.build({...feesEntry.initialFields(tokenCtx({tokens: [fees]})), transferFeePct: "1.25"}, tokenCtx({tokens: [fees]})),
        transfer: transferEntry.build({denom: ALPHA, newAdmin: OTHER}, ctx),
        renounce: renounceEntry.build({denom: ALPHA}, ctx),
    };

    // the encoder drops a field it does not know, so every field that was built has to be there after decoding
    it.each([
        ["mint", built.mint, MsgMint],
        ["burn", built.burn, MsgBurn],
        ["turn off minting", built.stopMinting, MsgDisableMinting],
        ["name and description", built.metadata, MsgSetDenomMetadata],
        ["brand kit", built.brandKit, MsgSetDenomBranding],
        ["brand kit removed", built.noBrandKit, MsgSetDenomBranding],
        ["fees", built.fees, MsgSetDenomConfig],
        ["transfer", built.transfer, MsgChangeAdmin],
        ["renounce", built.renounce, MsgChangeAdmin],
    ])("%s: the registered codec keeps every field", (_name, msg, codec) => {
        expect(msg.typeUrl).toBe(codec.typeUrl);
        expect(codec.decode(encodeMsgValue(msg.typeUrl, msg.value))).toEqual(msg.value);
    });

    it("reads back as the action it is, in the words of the proposal page", () => {
        const read = (msg: Parameters<typeof describeBuilt>[0]) => describeBuilt(msg, DAO, fmt, null, () => "ALPHA", tokenMetadataIn(ctx));
        expect(read(built.mint)).toMatchObject({type: "token_mint", coin: {denom: ALPHA, amount: "2000000"}});
        expect(read(built.burn)).toMatchObject({type: "token_burn", coin: {denom: ALPHA, amount: "3000000"}});
        expect(read(built.stopMinting)).toEqual({type: "token_disable_minting", denom: ALPHA, token: "ALPHA"});
        expect(read(built.metadata)).toEqual({type: "token_set_metadata", denom: ALPHA, token: "ALPHA", name: "Alpha Crew", symbol: "ALPHA", description: "New words", uri: "ipfs://logo", textsOnly: true});
        expect(read(built.brandKit)).toEqual({type: "token_set_branding", denom: ALPHA, token: "ALPHA", branding: {...DEFAULT_DENOM_BRANDING, font: "roboto"}});
        expect(read(built.noBrandKit)).toEqual({type: "token_set_branding", denom: ALPHA, token: "ALPHA", branding: null});
        expect(read(built.fees)).toEqual({type: "token_set_fees", denom: ALPHA, token: "ALPHA", fees: {communityPool: THIRD, transferFeePct: "1.25", gasSurchargePct: "50"}});
        expect(read(built.transfer)).toEqual({type: "token_change_admin", denom: ALPHA, token: "ALPHA", newAdmin: OTHER});
        expect(read(built.renounce)).toEqual({type: "token_change_admin", denom: ALPHA, token: "ALPHA", newAdmin: ""});
    });

    it("the facts a card compares with are only those of the DAO's own tokens", () => {
        expect(tokenFactsOf(ALPHA, ctx)).toEqual({supply: "210322000000", decimals: 6, fees: {communityPool: "", transferFeePct: "0", gasSurchargePct: "0"}});
        expect(tokenFactsOf(BETA, ctx)).toBeUndefined();
    });
});
