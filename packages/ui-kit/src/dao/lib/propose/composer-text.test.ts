import {describe, expect, it} from "vitest";
import {DAO, DAO_ADDRESS, OTHER, STAKE_DAO, WALLET} from "../../test/composer-fixtures";
import type {MsgAction} from "../proposal-describe";
import {truncateAddress} from "../../../utils/address";
import {cardDetail, pickerSubtitle, sizeLine, tokenDetail, tokenTitle, type CardTextContext, type Segment, type TokenAction} from "./composer-text";

const ctx: CardTextContext = {
    formatCoin: (c) => `${c.amount} ${c.denom}`,
    wallet: WALLET,
    nameOf: (a) => (a === DAO_ADDRESS ? "Founders" : undefined),
    daoName: (id) => (id === "9" ? "Pollen Fund" : `DAO ${id}`),
};
const plain = (segments: Segment[]) => segments.map((s) => (s.strong ? `*${s.text}*` : s.text)).join("");

describe("sizeLine", () => {
    it("says nothing below 80% of the byte limit", () => {
        expect(sizeLine(0, 20000, 0, 16)).toEqual({level: "ok", text: null});
        expect(sizeLine(3620, 20000, 2, 16)).toEqual({level: "ok", text: null});
        expect(sizeLine(15999, 20000, 16, 16)).toEqual({level: "ok", text: null});
    });
    it("warns from 80 % up to the limit itself", () => {
        expect(sizeLine(16000, 20000, 2, 16)).toEqual({level: "near", text: "Actions are near the size limit (16,000 of 20,000 bytes)."});
        expect(sizeLine(16400, 20000, 2, 16)).toEqual({level: "near", text: "Actions are near the size limit (16,400 of 20,000 bytes)."});
        expect(sizeLine(20000, 20000, 2, 16).level).toBe("near");
    });
    it("over the bytes: what to do", () => {
        expect(sizeLine(21400, 20000, 3, 16)).toEqual({level: "over", text: "21,400 of 20,000 bytes: remove an action or make one smaller"});
    });
    it("over the action count", () => {
        expect(sizeLine(10, 20000, 17, 16)).toEqual({level: "over", text: "17 of 16 actions: remove an action"});
    });
});

describe("pickerSubtitle", () => {
    it("names the DAO, its type and who governs it", () => {
        expect(pickerSubtitle({...DAO, admin: DAO.address})).toBe(`${DAO.name} · Member list · governs itself`);
        expect(pickerSubtitle({...STAKE_DAO, admin: OTHER})).toBe(`${STAKE_DAO.name} · Stakers · has an admin`);
    });
});

describe("cardDetail", () => {
    it("a payment: the amount in bold, then who gets it", () => {
        const send: MsgAction = {type: "send", from: DAO_ADDRESS, to: OTHER, amount: [{denom: "ubze", amount: "5"}], fromDao: true, subDao: null};
        expect(plain(cardDetail(send, ctx))).toBe(`*5 ubze* to *${truncateAddress(OTHER)}*`);
    });
    it("a members change that adds the wallet says (you)", () => {
        expect(plain(cardDetail({type: "update_members", add: [WALLET], remove: []}, ctx))).toBe(`Add *${truncateAddress(WALLET)}* (you)`);
        expect(plain(cardDetail({type: "update_members", add: [WALLET, OTHER], remove: [DAO_ADDRESS]}, ctx))).toBe("Add *2 addresses*, remove *Founders*");
    });
    it("a voters change counts its sources by the names the DAO page uses", () => {
        expect(plain(cardDetail({type: "update_electorate", srIds: ["1", "2"], drDenom: "uhoney", drToken: "HONEY"}, ctx))).toBe("Votes with *2 Simple rewards and the Compounded reward*");
        expect(plain(cardDetail({type: "update_electorate", srIds: ["1"], drDenom: "", drToken: ""}, ctx))).toBe("Votes with *1 Simple reward*");
    });
    it("names DAOs, never numbers them", () => {
        expect(plain(cardDetail({type: "accept_admin", daoId: "9", nominee: DAO_ADDRESS}, ctx))).toBe("Proposals of Founders will act for Pollen Fund, its treasury included.");
        expect(plain(cardDetail({type: "admin_execute", daoId: "9", actions: [{type: "withdraw_nomination", daoId: "9"}]}, ctx))).toBe("*1 action* as Pollen Fund");
    });
    it("a rules change lists what changes", () => {
        const action: MsgAction = {type: "update_config", unchanged: false, changes: [{field: "threshold", label: "Threshold", before: "50%", after: "60%"}]};
        expect(plain(cardDetail(action, ctx))).toBe("1 setting change: *Threshold*");
    });
    it("a handover to the voters and a nomination", () => {
        expect(plain(cardDetail({type: "nominate_admin", daoId: "4", nominee: "", toVoters: true}, ctx))).toBe("Hand it to its own voters");
        expect(plain(cardDetail({type: "nominate_admin", daoId: "4", nominee: OTHER, toVoters: false}, ctx))).toBe(`Nominate *${truncateAddress(OTHER)}*`);
    });
});

describe("the token messages, read back in words (not as raw JSON)", () => {
    const HONEY = "factory/bze1x/honey";
    const admin: TokenAction = {type: "token_change_admin", denom: HONEY, token: "HONEY", newAdmin: OTHER};
    const renounce: TokenAction = {type: "token_change_admin", denom: HONEY, token: "HONEY", newAdmin: ""};
    const mint: TokenAction = {type: "token_mint", coin: {denom: HONEY, amount: "5000"}, to: DAO_ADDRESS, subDao: null};
    const burn: TokenAction = {type: "token_burn", coin: {denom: HONEY, amount: "20"}, from: DAO_ADDRESS, subDao: null};
    const stop: TokenAction = {type: "token_disable_minting", denom: HONEY, token: "HONEY"};
    const fees: TokenAction = {type: "token_set_fees", denom: HONEY, token: "HONEY", fees: {communityPool: "", transferFeePct: "1", gasSurchargePct: "0"}};
    const metadata: TokenAction = {type: "token_set_metadata", denom: HONEY, token: "HONEY", name: "Honey", symbol: "HONEY", description: "", uri: "", textsOnly: true};
    const replaced: TokenAction = {...metadata, textsOnly: undefined};

    it("cardDetail names the account, the amount and the token", () => {
        expect(plain(cardDetail(admin, ctx))).toBe(`Make ${truncateAddress(OTHER)} the admin of HONEY`);
        expect(plain(cardDetail(renounce, ctx))).toBe("Give up the admin of HONEY");
        expect(plain(cardDetail(mint, ctx))).toBe(`Mint 5000 ${HONEY} to the DAO`);
        expect(plain(cardDetail(burn, ctx))).toBe(`Burn 20 ${HONEY} from the DAO`);
        expect(plain(cardDetail(metadata, ctx))).toBe("Change HONEY's name and description");
    });

    it("tokenTitle is the same sentence in one string, for the proposal page", () => {
        const who = (a: string) => (a === DAO_ADDRESS ? "Founders" : "Bob");
        const fmt = (c: {denom: string; amount: string}) => `${c.amount} HONEY`;
        expect(tokenTitle(admin, fmt, who)).toBe("Make Bob the admin of HONEY");
        expect(tokenTitle(renounce, fmt, who)).toBe("Give up the admin of HONEY");
        expect(tokenTitle(mint, fmt, who)).toBe("Mint 5000 HONEY to the DAO");
        expect(tokenTitle(burn, fmt, who)).toBe("Burn 20 HONEY from the DAO");
        expect(tokenTitle(stop, fmt, who)).toBe("Turn off minting of HONEY for good");
        expect(tokenTitle(fees, fmt, who)).toBe("Change HONEY's fees");
        expect(tokenTitle(metadata, fmt, who)).toBe("Change HONEY's name and description");
        expect(tokenTitle(replaced, fmt, who)).toBe("Change HONEY's name / logo / description");
    });

    it("what a SubDAO runs names the SubDAO, by its account when its name is not known", () => {
        const fmt = (c: {denom: string; amount: string}) => `${c.amount} HONEY`;
        expect(tokenTitle({...mint, subDao: "9"}, fmt, () => "bze1acc", ctx.daoName)).toBe("Mint 5000 HONEY to Pollen Fund");
        expect(tokenTitle({...burn, subDao: "9"}, fmt, () => "bze1acc")).toBe("Burn 20 HONEY from bze1acc");
    });

    it("the brand kit's title and detail", () => {
        const fmt = (c: {denom: string; amount: string}) => `${c.amount} HONEY`;
        const colors = {background: "#FFFFFF", text: "#111827", primary: "#D97706", secondary: "#6B7280"};
        const set: TokenAction = {type: "token_set_branding", denom: HONEY, token: "HONEY", branding: {font: "inter", light: colors, dark: colors}};
        const remove: TokenAction = {...set, branding: null};
        expect([tokenTitle(set, fmt, String), tokenDetail(set)]).toEqual(["Change HONEY's brand kit", "Inter · light and dark colours"]);
        expect([tokenTitle(remove, fmt, String), tokenDetail(remove)]).toEqual(["Remove HONEY's brand kit", null]);
    });

    it("tokenDetail says what follows, and what changes once the token's state is known", () => {
        expect(tokenDetail(admin)).toBe("The DAO leaves HONEY's page");
        expect(tokenDetail(renounce)).toBe("Ends minting for good, and every other change");
        expect(tokenDetail(stop)).toBe("Nobody can mint it again");
        expect(tokenDetail(burn)).toBeNull();
        expect(tokenDetail(metadata)).toBe("Name: Honey");
        expect(tokenDetail(replaced)).toBe("It replaces the token's whole metadata");
        expect(tokenDetail(mint, {supply: "210322", decimals: null, fees: null})).toBeNull();
        expect(tokenDetail(mint)).toBeNull();
        expect(tokenDetail(mint, {supply: null, decimals: 0, fees: null})).toBeNull();
        expect(tokenDetail(mint, {supply: "210322", decimals: 0, fees: null})).toBe("Supply 210,322 → 215,322");
        expect(tokenDetail(fees)).toBe("Transfer fee 1% · Gas surcharge 0% · No community pool");
        expect(tokenDetail(fees, {supply: null, decimals: 0, fees: {communityPool: "", transferFeePct: "0", gasSurchargePct: "0"}})).toBe("Transfer fee 0% → 1%");
        const pool: TokenAction = {...fees, fees: {communityPool: OTHER, transferFeePct: "1", gasSurchargePct: "2.5"}};
        expect(tokenDetail(pool)).toBe(`Transfer fee 1% · Gas surcharge 2.5% · Community pool ${truncateAddress(OTHER)}`);
    });
});
