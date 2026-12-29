import BigNumber from "bignumber.js";
import {describe, expect, it, vi} from "vitest";
import {ALPHA, DAO_ADDRESS, OTHER, THIRD, tokenWith} from "../test/composer-fixtures";
import {loadAdminTokens, loadTokenAuthorities, rememberAuthorities, type TokenAdminChain, type TokenAuthority} from "./dao-tokens";

const FEES = {communityPool: "", transferFee: new BigNumber("0.01"), gasSurcharge: new BigNumber(0)};
const BETA = `factory/${OTHER}/beta`;
const metadataOf = (denom: string) => tokenWith({denom}).metadata;

const chain = (over: Partial<TokenAdminChain> = {}): TokenAdminChain => ({
    allMetadata: vi.fn(async () => [metadataOf("ibc/AA"), metadataOf(ALPHA), metadataOf(BETA), metadataOf("ulp_x")]),
    authority: vi.fn(async (denom: string) => ({admin: denom === ALPHA ? DAO_ADDRESS : "", mintable: denom === ALPHA})),
    supply: vi.fn(async () => "210322000000"),
    fees: vi.fn(async () => FEES),
    brandKit: vi.fn(async () => null),
    ...over,
});

describe("loadTokenAuthorities", () => {
    it("asks who the admin is of every factory token, and of nothing else", async () => {
        const c = chain();
        const tokens = await loadTokenAuthorities(c);
        expect(tokens.map((t) => [t.denom, t.admin, t.mintable])).toEqual([[ALPHA, DAO_ADDRESS, true], [BETA, "", false]]);
        expect(c.authority).toHaveBeenCalledTimes(2);
    });

    it("tries a failed read once more", async () => {
        const authority = vi.fn<TokenAdminChain["authority"]>().mockRejectedValueOnce(new Error("blip")).mockResolvedValue({admin: DAO_ADDRESS, mintable: true});
        await expect(loadTokenAuthorities(chain({authority}))).resolves.toHaveLength(2);
    });

    it("fails as a whole when the list or one admin cannot be read", async () => {
        const down = async () => { throw new Error("HTTP 500"); };
        await expect(loadTokenAuthorities(chain({allMetadata: down}))).rejects.toThrow("HTTP 500");
        await expect(loadTokenAuthorities(chain({authority: down}))).rejects.toThrow("HTTP 500");
    });

    it("reads past one batch, in the order of the list", async () => {
        const denoms = Array.from({length: 23}, (_, i) => `factory/${OTHER}/t${i}`);
        const tokens = await loadTokenAuthorities(chain({allMetadata: async () => denoms.map(metadataOf)}));
        expect(tokens.map((t) => t.denom)).toEqual(denoms);
    });
});

describe("loadAdminTokens", () => {
    it("reads the supply, the fees and the brand kit only of the tokens one of the accounts controls", async () => {
        const c = chain();
        const tokens = await loadAdminTokens(c, await loadTokenAuthorities(c), [DAO_ADDRESS, THIRD]);
        expect(tokens).toEqual([{denom: ALPHA, admin: DAO_ADDRESS, mintable: true, metadata: metadataOf(ALPHA), supply: "210322000000", fees: FEES, brandKit: {kit: null}}]);
        expect(c.supply).toHaveBeenCalledTimes(1);
    });

    it("a detail that cannot be read is null, never 0 or \"no brand kit\"", async () => {
        const down = async () => { throw new Error("HTTP 501"); };
        const c = chain({supply: down, fees: down, brandKit: down});
        const [token] = await loadAdminTokens(c, await loadTokenAuthorities(c), [DAO_ADDRESS]);
        expect(token).toMatchObject({denom: ALPHA, supply: null, fees: null, brandKit: null});
    });

    it("a renounced token is nobody's, not even an empty account's", async () => {
        const c = chain();
        await expect(loadAdminTokens(c, await loadTokenAuthorities(c), [""])).resolves.toEqual([]);
    });
});

describe("rememberAuthorities", () => {
    const list = (admin: string): TokenAuthority[] => [{denom: ALPHA, admin, mintable: true, metadata: metadataOf(ALPHA)}];

    it("reads once a minute, and shares a read under way", async () => {
        let now = 0;
        const read = vi.fn(async () => list(DAO_ADDRESS));
        const kept = rememberAuthorities(read, () => now);
        await Promise.all([kept.load(), kept.load()]);
        now = 59_999;
        await expect(kept.load()).resolves.toEqual(list(DAO_ADDRESS));
        expect(read).toHaveBeenCalledTimes(1);
        now = 60_000;
        await kept.load();
        expect(read).toHaveBeenCalledTimes(2);
    });

    it("does not keep a failure", async () => {
        const read = vi.fn<() => Promise<TokenAuthority[]>>().mockRejectedValueOnce(new Error("HTTP 500")).mockResolvedValue(list(DAO_ADDRESS));
        const kept = rememberAuthorities(read, () => 0);
        await expect(kept.load()).rejects.toThrow("HTTP 500");
        await expect(kept.load()).resolves.toHaveLength(1);
    });

    it("forgets when told to, also what a read under way will answer", async () => {
        const answers: ((tokens: TokenAuthority[]) => void)[] = [];
        const kept = rememberAuthorities(() => new Promise((resolve) => { answers.push(resolve); }), () => 0);
        const before = kept.load();
        kept.invalidate();
        const after = kept.load();
        answers[1](list(OTHER));
        await after;
        answers[0](list(DAO_ADDRESS));
        await before;
        await expect(kept.load()).resolves.toEqual(list(OTHER));
        expect(answers).toHaveLength(2);
    });
});
