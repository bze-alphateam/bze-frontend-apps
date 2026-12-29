import { describe, it, expect } from "vitest";

import {
    MAX_SUBDENOM_LENGTH,
    MAX_SYMBOL_LENGTH,
    MIN_SUBDENOM_LENGTH,
    suggestSubdenom,
    validateAdminAddress,
    validateInitialSupply,
    validateSubdenom,
    validateSymbol,
} from "./validation";

describe("suggestSubdenom", () => {
    it("prefixes a sanitised, lowercased symbol with 'u'", () => {
        expect(suggestSubdenom("HONEY")).toBe("uhoney");
        expect(suggestSubdenom("MyToken")).toBe("umytoken");
    });

    it("strips characters outside [a-z0-9.-]", () => {
        expect(suggestSubdenom("A B$C")).toBe("uabc");
    });

    it("is empty when nothing survives sanitisation", () => {
        expect(suggestSubdenom("$$$")).toBe("");
        expect(suggestSubdenom("")).toBe("");
    });

    it("always yields a subdenom the chain accepts for any valid symbol", () => {
        for (const symbol of ["ABC", "abc", "Z99", "Bze2", "A".repeat(MAX_SYMBOL_LENGTH)]) {
            expect(validateSymbol(symbol)).toBe("");
            expect(validateSubdenom(suggestSubdenom(symbol))).toBe("");
        }
    });
});

describe("validateSymbol", () => {
    it("accepts a valid symbol", () => {
        expect(validateSymbol("HONEY")).toBe("");
        expect(validateSymbol("Bze2")).toBe("");
    });

    it("requires a symbol", () => {
        expect(validateSymbol("")).toBe("Ticker is required.");
    });

    it("enforces min and max length", () => {
        expect(validateSymbol("A")).toBe("Ticker must be at least 3 characters.");
        // The lowercased symbol becomes the metadata display denom, which the chain
        // validates with sdk.ValidateDenom (minimum 3 characters).
        expect(validateSymbol("AB")).toBe("Ticker must be at least 3 characters.");
        expect(validateSymbol("ABC")).toBe("");
        expect(validateSymbol("A".repeat(MAX_SYMBOL_LENGTH + 1))).toBe(
            `Ticker must be at most ${MAX_SYMBOL_LENGTH} characters.`,
        );
    });

    it("must start with a letter and be alphanumeric", () => {
        const err = "Ticker must start with a letter and contain only letters and digits.";
        expect(validateSymbol("1AB")).toBe(err);
        expect(validateSymbol("A-B")).toBe(err);
    });
});

describe("validateSubdenom", () => {
    it("accepts a valid subdenom", () => {
        expect(validateSubdenom("uhoney")).toBe("");
        expect(validateSubdenom("u.token-1")).toBe("");
        expect(validateSubdenom("abc")).toBe("");
    });

    it("requires a subdenom", () => {
        expect(validateSubdenom("")).toBe("Subdenom is required.");
    });

    it("enforces the maximum length", () => {
        expect(validateSubdenom("u".repeat(MAX_SUBDENOM_LENGTH + 1))).toBe(
            `Subdenom must be at most ${MAX_SUBDENOM_LENGTH} characters.`,
        );
    });

    it("rejects underscores and slashes with a specific message", () => {
        expect(validateSubdenom("u_token")).toBe('Subdenom cannot contain "_" or "/".');
        expect(validateSubdenom("u/token")).toBe('Subdenom cannot contain "_" or "/".');
    });

    it("rejects other disallowed characters", () => {
        expect(validateSubdenom("u token")).toBe(
            "Subdenom can only contain letters, digits, dots, and dashes.",
        );
    });

    // bze v8.3.0 (BZE-215) runs sdk.ValidateDenom on the subdenom in CheckTx.
    it("enforces the chain's minimum length", () => {
        expect(validateSubdenom("ab")).toBe(
            `Subdenom must be at least ${MIN_SUBDENOM_LENGTH} characters.`,
        );
    });

    it("must start with a letter", () => {
        for (const subdenom of ["2mars", "1000000000", ".abc", "-abc"]) {
            expect(validateSubdenom(subdenom)).toBe("Subdenom must start with a letter.");
        }
    });
});

describe("validateInitialSupply", () => {
    it("accepts a valid supply", () => {
        expect(validateInitialSupply("1000000", 6)).toBe("");
    });

    it("re-labels the amount error for the supply field", () => {
        expect(validateInitialSupply("", 6)).toBe("Initial supply is required.");
        expect(validateInitialSupply("0", 6)).toBe("Initial supply must be greater than zero.");
    });

    it("leaves messages without the word 'Amount' unchanged", () => {
        expect(validateInitialSupply("abc", 6)).toBe("Enter a valid positive number.");
    });
});

describe("validateAdminAddress", () => {
    const OWN = "bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l";
    const OTHER = "bze13gzq40che93tgfm9kzmkpjamah5nj0j73pyhqk";

    it("accepts another BZE address, trimmed", () => {
        expect(validateAdminAddress(OTHER, OWN)).toBe("");
        expect(validateAdminAddress(`  ${OTHER} `, OWN)).toBe("");
        expect(validateAdminAddress(OTHER, undefined)).toBe("");
    });

    it("requires an address", () => {
        expect(validateAdminAddress("  ", OWN)).toBe("Enter the address that becomes the admin.");
    });

    it("rejects malformed and foreign addresses", () => {
        expect(validateAdminAddress("bze1nope", OWN)).toBe("Invalid address");
        expect(validateAdminAddress("cosmos1z3mkcr2jz424w6m49frgjmy9uhlrx69ptcgwkr", OWN)).not.toBe("");
    });

    it("refuses the connected wallet", () => {
        expect(validateAdminAddress(OWN, OWN)).toBe("That's your own wallet. Pick My wallet instead.");
    });
});
