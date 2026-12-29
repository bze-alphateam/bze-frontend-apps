import { describe, it, expect } from "vitest";
import type { MetadataSDKType } from "@bze/bzejs/cosmos/bank/v1beta1/bank";
import type { Asset } from "../../types/asset";
import { bankMetadataProblem, buildUpdatedMetadata, onlyTextsChange, tokenMetadataChanges } from "./metadata";

const asset = { denom: "factory/bze1owner/utok", ticker: "TOK", name: "Tok", decimals: 6 } as unknown as Asset;

const onChain: MetadataSDKType = {
    description: "old",
    denom_units: [
        { denom: "factory/bze1owner/utok", exponent: 0, aliases: ["utok"] },
        { denom: "tok", exponent: 6, aliases: ["TOKEN"] },
    ],
    base: "factory/bze1owner/utok",
    display: "tok",
    name: "Tok",
    symbol: "TOK",
    uri: "https://example.com/tok.png",
    uri_hash: "abc",
};

describe("buildUpdatedMetadata", () => {
    it("copies everything from the chain and swaps in the trimmed name and description", () => {
        expect(buildUpdatedMetadata(onChain, asset, { name: "  Tok Coin ", description: " new " })).toEqual({
            name: "Tok Coin",
            description: "new",
            denomUnits: [
                { denom: "factory/bze1owner/utok", exponent: 0, aliases: ["utok"] },
                { denom: "tok", exponent: 6, aliases: ["TOKEN"] },
            ],
            base: "factory/bze1owner/utok",
            display: "tok",
            symbol: "TOK",
            uri: "https://example.com/tok.png",
            uriHash: "abc",
        });
    });

    it("falls back to the wizard's layout when the chain has no metadata", () => {
        expect(buildUpdatedMetadata(undefined, asset, { name: "Tok", description: "" })).toEqual({
            name: "Tok",
            description: "",
            denomUnits: [
                { denom: "factory/bze1owner/utok", exponent: 0, aliases: ["utok"] },
                { denom: "tok", exponent: 6, aliases: [] },
            ],
            base: "factory/bze1owner/utok",
            display: "tok",
            symbol: "TOK",
            uri: "",
            uriHash: "",
        });
    });
});

describe("tokenMetadataChanges", () => {
    it("lists only the changed fields, comparing trimmed values", () => {
        const current = { name: "Tok", description: "old" };
        expect(tokenMetadataChanges(current, { name: " Tok ", description: "old" })).toEqual([]);
        expect(tokenMetadataChanges(current, { name: "Tok Coin", description: "" })).toEqual([
            { label: "Name", oldValue: "Tok", newValue: "Tok Coin" },
            { label: "Description", oldValue: "old", newValue: "" },
        ]);
    });
});

describe("bankMetadataProblem", () => {
    const valid = buildUpdatedMetadata(onChain, asset, { name: "Tok", description: "" });
    const base = valid.denomUnits[0];
    const unit = (denom: string, exponent: number, aliases: string[] = []) => ({ denom, exponent, aliases });

    it("takes what the chain takes, a token without decimals included", () => {
        expect(bankMetadataProblem(valid)).toBe("");
        expect(bankMetadataProblem({ ...valid, display: valid.base, denomUnits: [base] })).toBe("");
    });

    it.each([
        ["no name", { name: " " }],
        ["no ticker", { symbol: "" }],
        ["no valid display unit", { display: "" }],
        ["its first unit is not the base denom", { denomUnits: [unit("tok", 6)] }],
        ["its units are out of order", { denomUnits: [base, unit("tok", 0)] }],
        ["a unit has no valid denom", { denomUnits: [base, unit("t", 3), unit("tok", 6)] }],
        ["a unit has no valid denom", { denomUnits: [base, unit("tok", 3), unit("tok", 6)] }],
        ["a unit has invalid aliases", { denomUnits: [base, unit("tok", 6, ["a", "a"])] }],
        ["its display unit is not listed", { denomUnits: [base] }],
        ["its display unit is not listed", { denomUnits: [] }],
    ])("says %s", (problem, over) => {
        expect(bankMetadataProblem({ ...valid, ...over })).toBe(problem);
    });
});

describe("onlyTextsChange", () => {
    it("is true for a new name and description, false for anything else", () => {
        expect(onlyTextsChange(onChain, { ...onChain, name: "New", description: "" })).toBe(true);
        for (const over of [{ symbol: "NEW" }, { display: "utok" }, { uri: "" }, { uri_hash: "" }, { denom_units: [onChain.denom_units[0], { denom: "tok", exponent: 9, aliases: ["TOKEN"] }] }]) {
            expect(onlyTextsChange(onChain, { ...onChain, ...over })).toBe(false);
        }
    });
});
