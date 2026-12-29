import BigNumber from "bignumber.js";
import {describe, expect, it, vi} from "vitest";
import {ALPHA, DAO_ADDRESS, OTHER, THIRD, tokenWith} from "../test/composer-fixtures";
import {loadAdminTokens, loadTokenAuthorities, type TokenAdminChain} from "./dao-tokens";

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
