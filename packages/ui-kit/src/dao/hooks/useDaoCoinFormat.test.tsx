// @vitest-environment jsdom
import {describe, expect, it} from "vitest";
import {renderHook} from "@testing-library/react";
import BigNumber from "bignumber.js";
import {useDaoCoinFormat, type CoinKnowledge} from "./useDaoCoinFormat";

const TOKENS: CoinKnowledge = {
    getAsset: (denom) => (denom === "ubze" ? {decimals: 6} : undefined),
    denomTicker: (denom) => (denom === "ubze" ? "BZE" : denom),
    denomUsdValue: (denom, amount) => (denom === "ubze" ? amount.shiftedBy(-6).multipliedBy(2) : new BigNumber(0)),
};

describe("useDaoCoinFormat", () => {
    const coins = () => renderHook(() => useDaoCoinFormat(TOKENS)).result.current;

    it("format rounds, exact keeps every digit", () => {
        const coin = {denom: "ubze", amount: "1123456"};
        expect(coins().format(coin)).toBe("1.123 BZE");
        expect(coins().exact(coin)).toBe("1.123456 BZE");
    });

    it("an unknown token shows its raw amount and no USD value", () => {
        const coin = {denom: "factory/bze1x/ulmn", amount: "42"};
        expect(coins().exact(coin)).toBe("42 factory/bze1x/ulmn");
        expect(coins().usd(coin)).toBe("");
        expect(coins().usdValue(coin)).toBeNull();
    });

    it("the USD value of a known one", () => {
        expect(coins().usd({denom: "ubze", amount: "6250000"})).toBe("$12.50");
    });
});
