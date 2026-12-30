import { describe, it, expect } from "vitest";

import {
    MAX_TOKEN_DESCRIPTION_LENGTH,
    MAX_TOKEN_NAME_LENGTH,
    checkTokenIdentity,
    validateTokenAmount,
    validateTokenDescription,
    validateTokenName,
} from "./identity";

describe("validateTokenName", () => {
    it("accepts a normal name", () => {
        expect(validateTokenName("Honey Token")).toBe("");
    });

    it("requires a non-blank name", () => {
        expect(validateTokenName("")).toBe("Name is required.");
        expect(validateTokenName("   ")).toBe("Name is required.");
    });

    it("enforces the minimum length after trimming", () => {
        expect(validateTokenName("A")).toBe("Name must be at least 2 characters.");
    });

    it("enforces the maximum length", () => {
        expect(validateTokenName("x".repeat(MAX_TOKEN_NAME_LENGTH + 1))).toBe(
            `Name must be at most ${MAX_TOKEN_NAME_LENGTH} characters.`,
        );
    });
});

describe("validateTokenDescription", () => {
    it("accepts an empty or normal description", () => {
        expect(validateTokenDescription("")).toBe("");
        expect(validateTokenDescription("A community token.")).toBe("");
    });

    it("enforces the maximum length", () => {
        expect(validateTokenDescription("x".repeat(MAX_TOKEN_DESCRIPTION_LENGTH + 1))).toBe(
            `Description must be at most ${MAX_TOKEN_DESCRIPTION_LENGTH} characters.`,
        );
    });
});

describe("validateTokenAmount", () => {
    it("accepts a positive integer or decimal within the decimals budget", () => {
        expect(validateTokenAmount("100", 6)).toBe("");
        expect(validateTokenAmount("1.5", 6)).toBe("");
        expect(validateTokenAmount("0.000001", 6)).toBe("");
    });

    it("requires an amount", () => {
        expect(validateTokenAmount("", 6)).toBe("Amount is required.");
        expect(validateTokenAmount("   ", 6)).toBe("Amount is required.");
    });

    it("rejects non-numeric or signed input", () => {
        expect(validateTokenAmount("abc", 6)).toBe("Enter a valid positive number.");
        expect(validateTokenAmount("1.2.3", 6)).toBe("Enter a valid positive number.");
        expect(validateTokenAmount("-5", 6)).toBe("Enter a valid positive number.");
    });

    it("rejects zero", () => {
        expect(validateTokenAmount("0", 6)).toBe("Amount must be greater than zero.");
        expect(validateTokenAmount("0.000", 6)).toBe("Amount must be greater than zero.");
    });

    it("rejects more fractional digits than the token's decimals", () => {
        expect(validateTokenAmount("1.1234567", 6)).toBe(
            "At most 6 decimal places (the token's decimals).",
        );
        expect(validateTokenAmount("1.12", 2)).toBe("");
        expect(validateTokenAmount("1.123", 2)).toBe(
            "At most 2 decimal places (the token's decimals).",
        );
    });
});

describe("checkTokenIdentity", () => {
    const known = [
        { ticker: "BZE", name: "BeeZee", verified: true },
        { ticker: "ATOM", name: "Cosmos Hub", verified: true },
        { ticker: "VDL", name: "Vidulum", verified: true },
        { ticker: "HONEY", name: "Honey", verified: false },
    ];

    it("blocks the native ticker and name, case-insensitively", () => {
        const result = checkTokenIdentity("  beeZEE ", "bze", known);
        expect(result.nameError).toBe("BeeZee is the name of the chain's native token. Pick another one.");
        expect(result.symbolError).toBe("BZE is the ticker of BeeZee, the chain's native token. Pick another one.");
        expect(result.warnings).toEqual([]);
    });

    it("blocks the native ticker and name even before the asset list loads", () => {
        const result = checkTokenIdentity("BeeZee", "BZE", []);
        expect(result.nameError).not.toBe("");
        expect(result.symbolError).not.toBe("");
    });

    it("warns, without an error, when the ticker or name is a verified token's", () => {
        const result = checkTokenIdentity("vidulum", "atom", known);
        expect(result.nameError).toBe("");
        expect(result.symbolError).toBe("");
        expect(result.warnings).toEqual([
            "ATOM is already the ticker of Cosmos Hub (verified). Holders may confuse the two.",
            "Vidulum is already the name of VDL (verified). Holders may confuse the two.",
        ]);
    });

    it("ignores unverified tokens, unrelated names and empty values", () => {
        expect(checkTokenIdentity("Honey", "HONEY", known)).toEqual({ nameError: "", symbolError: "", warnings: [] });
        expect(checkTokenIdentity("Bumblebee", "BUMBLE", known)).toEqual({ nameError: "", symbolError: "", warnings: [] });
        expect(checkTokenIdentity("", "", known)).toEqual({ nameError: "", symbolError: "", warnings: [] });
    });

    it("names an LP share match as a pool share, not as a verified token", () => {
        const withLp = [...known, { ticker: "ATOM/BZE LP", name: "ATOM/BZE LP Shares", verified: true, type: "LP" }];
        const result = checkTokenIdentity("atom/bze lp shares", "HONEY", withLp);
        expect(result.nameError).toBe("");
        expect(result.warnings).toEqual([
            "ATOM/BZE LP Shares is already the name of a BZE pool share. Holders may confuse the two.",
        ]);
        expect(checkTokenIdentity("Honey", "atom/bze lp", withLp).warnings).toEqual([
            "ATOM/BZE LP is already the ticker of a BZE pool share. Holders may confuse the two.",
        ]);
    });

    it("keeps the verified wording for a verified token next to an LP share", () => {
        const withLp = [...known, { ticker: "ATOM/BZE LP", name: "ATOM/BZE LP Shares", verified: true, type: "LP" }];
        expect(checkTokenIdentity("Vidulum", "ATOM", withLp).warnings).toEqual([
            "ATOM is already the ticker of Cosmos Hub (verified). Holders may confuse the two.",
            "Vidulum is already the name of VDL (verified). Holders may confuse the two.",
        ]);
    });

    it("never compares the edited token with itself, but still with the others", () => {
        const listed = [...known, { denom: "factory/bze1x/uvdl", ticker: "VDL", name: "Vidulum", verified: true }];
        expect(checkTokenIdentity("Vidulum", "", listed.slice(3), "factory/bze1x/uvdl").warnings).toEqual([]);
        expect(checkTokenIdentity("Cosmos Hub", "", listed, "factory/bze1x/uvdl").warnings).toEqual([
            "Cosmos Hub is already the name of ATOM (verified). Holders may confuse the two.",
        ]);
        expect(checkTokenIdentity("BeeZee", "", listed, "factory/bze1x/uvdl").nameError).not.toBe("");
    });

    it("tolerates listed tokens without a ticker or name", () => {
        expect(checkTokenIdentity("Honey", "HONEY", [{ verified: true }]).warnings).toEqual([]);
    });
});
