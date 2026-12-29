import {describe, expect, it} from "vitest";
import {type Asset, TOKEN_LOGO_PLACEHOLDER, truncateDenom} from "@bze/bze-ui-kit";

import {assetsAfterTx} from "./assets-after-tx";

const DENOM = "factory/bze1creatorcreatorcreator/ualpha";
const OTHER = "factory/bze1creatorcreatorcreator/uother";
const scan = {depositAllowed: false, withdrawAllowed: false, routes: []};
const asset = (over: Partial<Asset> = {}): Asset => ({
    type: "factory", denom: DENOM, decimals: 6, name: "AlphaTeam", ticker: "ALPHA", logo: "https://logo.example/a.png", stable: false, verified: true,
    supply: BigInt(100), description: "Old", scan, ...over,
});
/** As it is built when neither its metadata nor BZE Scan could be read. */
const bare = (denom: string, supply: number): Asset => ({
    type: "factory", denom, decimals: 0, name: truncateDenom(denom), ticker: truncateDenom(denom), logo: TOKEN_LOGO_PLACEHOLDER, stable: false, verified: false,
    supply: BigInt(supply),
});
const mapOf = (...assets: Asset[]) => new Map(assets.map((item) => [item.denom, item]));

describe("assetsAfterTx", () => {
    it("keeps what a token is called when only its supply could be read", () => {
        expect(assetsAfterTx(mapOf(asset()), mapOf(bare(DENOM, 150)), DENOM).get(DENOM)).toEqual(asset({supply: BigInt(150)}));
    });

    it("takes what the chain says of the changed token, and keeps its logo and what BZE Scan says", () => {
        const built = {...bare(DENOM, 100), name: "AlphaTwo", ticker: "ALPHA2", decimals: 0};

        expect(assetsAfterTx(mapOf(asset()), mapOf(built), DENOM).get(DENOM))
            .toEqual(asset({name: "AlphaTwo", ticker: "ALPHA2", decimals: 0, description: undefined}));
    });

    it("keeps the other tokens as they are when the list came without BZE Scan", () => {
        const other = asset({denom: OTHER, name: "Other", ticker: "OTHER"});
        const read = mapOf(asset({name: "New"}), {...bare(OTHER, 70), name: "Chain name", ticker: "CHAIN"});

        const merged = assetsAfterTx(mapOf(asset(), other), read, DENOM);
        expect(merged.get(DENOM)?.name).toBe("New");
        expect(merged.get(OTHER)).toEqual({...other, supply: BigInt(70)});
    });

    it("adds new tokens, drops gone ones and keeps a changed one that was burned to the last unit", () => {
        const merged = assetsAfterTx(mapOf(asset(), asset({denom: "gone"})), mapOf(asset({denom: "new"})), DENOM);

        expect([...merged.keys()].sort()).toEqual([DENOM, "new"].sort());
        expect(merged.get(DENOM)?.supply).toBe(BigInt(0));
    });

    it("changes nothing after an empty read", () => {
        const shown = mapOf(asset());
        expect(assetsAfterTx(shown, new Map(), DENOM)).toBe(shown);
    });
});
