import {describe, expect, it} from "vitest";
import BigNumber from "bignumber.js";
import type {TendermintEvent} from "@bze/bze-ui-kit";
import {describeOrderResult, summarizeOrderTx, type OrderResultMarket} from "./order-result";

const ME = "bze1me";
// typed-event attribute values are JSON-quoted strings
const ev = (type: string, attrs: Record<string, string>): TendermintEvent => ({
    type: `bze.tradebin.${type}`,
    attributes: Object.entries(attrs).map(([key, value]) => ({key, value: JSON.stringify(value), index: true})),
});
const executed = (amount: string, price: string, taker = ME, orderType = "sell") =>
    ev("OrderExecutedEvent", {id: "1", market_id: "m", order_type: orderType, amount, price, maker: "bze1maker", taker, order_id: "9"});
const saved = (amount: string, price: string, owner = ME) =>
    ev("OrderSavedEvent", {id: "9", market_id: "m", order_type: "buy", amount, price, owner, order_id: "9"});
const amended = (price: string, added: string, total: string) =>
    ev("OrderAmendedEvent", {id: "12", market_id: "m", order_type: "buy", price, owner: ME, added_amount: added, amount: total, previous_id: "5"});
const refunded = (reason: string, amount: string, refund: string) =>
    ev("OrderMessageRefundedEvent", {order_id: "9", market_id: "m", order_type: "buy", owner: ME, amount, refund, reason});

// base 6 decimals, quote 6 decimals: micro prices equal display prices
const market: OrderResultMarket = {
    baseTicker: "BZE", quoteTicker: "USDC", baseDecimals: 6, quoteDecimals: 6, maxFills: async () => 250, hasTakerFee: true,
};
// `typed` is the micro amount the user typed; 0 leaves no part unaccounted for
const text = (events: TendermintEvent[], typed = "0", on: OrderResultMarket = market) =>
    describeOrderResult(summarizeOrderTx(events, ME), on, new BigNumber(typed));

describe("summarizeOrderTx", () => {
    it("averages the price across 3 makers weighted by amount", () => {
        const s = summarizeOrderTx([executed("1000000", "1"), executed("2000000", "2"), executed("1000000", "4")], ME);

        expect(s.filledAmount.toFixed()).toBe("4000000");
        expect(s.avgPrice.toFixed()).toBe("2.25"); // (1 + 4 + 4) / 4
        expect(s.side).toBe("buy");
        expect(s.placed).toEqual([]);
    });

    it("reports the side as the opposite of the maker's", () => {
        expect(summarizeOrderTx([executed("1", "1", ME, "buy")], ME).side).toBe("sell");
    });

    it("keeps a partial fill and its saved remainder apart", () => {
        const s = summarizeOrderTx([executed("1000000", "2"), saved("250000", "3")], ME);

        expect(s.filledAmount.toFixed()).toBe("1000000");
        expect(s.placed.map(p => [p.amount.toFixed(), p.price.toFixed()])).toEqual([["250000", "3"]]);
    });

    it("reports an unfilled order that was saved", () => {
        const s = summarizeOrderTx([saved("250000", "3")], ME);

        expect(s.filledAmount.toFixed()).toBe("0");
        expect(s.avgPrice.toFixed()).toBe("0");
        expect(s.hasOrderEvents).toBe(true);
    });

    it("reports a merge into an existing order", () => {
        const s = summarizeOrderTx([amended("3", "250000", "600000")], ME);

        expect(s.merged.map(m => [m.price.toFixed(), m.addedAmount.toFixed(), m.amount.toFixed()])).toEqual([["3", "250000", "600000"]]);
    });

    it("sums returned amounts by reason and skips a dust-only refund", () => {
        const s = summarizeOrderTx([
            refunded("max_fills_reached", "100", "100ubze"),
            refunded("max_fills_reached", "50", "50ubze"),
            refunded("below_min_amount", "3", ""),
        ], ME);

        expect(s.returned.map(r => [r.reason, r.amount.toFixed()])).toEqual([["max_fills_reached", "150"]]);
    });

    it("aggregates two create-order messages and a fill with 2 entries in one tx", () => {
        const s = summarizeOrderTx([
            executed("1000000", "1"), executed("1000000", "3"), // first message / entries
            executed("2000000", "2"),
            saved("100000", "4"), saved("200000", "5"),
        ], ME);

        expect(s.filledAmount.toFixed()).toBe("4000000");
        expect(s.avgPrice.toFixed()).toBe("2");
        expect(s.placed).toHaveLength(2);
    });

    it("ignores other users' events", () => {
        const s = summarizeOrderTx([executed("1000000", "1", "bze1other"), saved("5", "1", "bze1other")], ME);

        expect(s.filledAmount.toFixed()).toBe("0");
        expect(s.placed).toEqual([]);
    });

    it("has no order events for a v8.2.0-shaped tx", () => {
        const s = summarizeOrderTx([{type: "transfer", attributes: []}, {type: "message", attributes: []}], ME);

        expect(s.hasOrderEvents).toBe(false);
        expect(summarizeOrderTx(undefined, ME).hasOrderEvents).toBe(false);
    });
});

describe("summarizeOrderTx without a signer", () => {
    it("counts nothing, even for events that carry no taker or owner", () => {
        const noTaker = ev("OrderExecutedEvent", {order_type: "sell", amount: "1000000", price: "1"});
        const noOwner = ev("OrderSavedEvent", {amount: "5", price: "1"});

        const s = summarizeOrderTx([noTaker, noOwner], "");

        expect(s.hasOrderEvents).toBe(false);
        expect(s.filledAmount.toFixed()).toBe("0");
        expect(s.placed).toEqual([]);
    });
});

describe("describeOrderResult", () => {
    it("converts the price with the quote and base decimals the right way round", async () => {
        const wide: OrderResultMarket = {...market, baseDecimals: 8, quoteDecimals: 6};
        // 1 BZE (1e8 micro) at a micro price of 3 is 3 * 10^(8-6) = 300 USDC
        const result = await describeOrderResult(summarizeOrderTx([executed("100000000", "3")], ME), wide, new BigNumber("100000000"));

        expect(result).toBe("Bought 1 BZE at an average price of 300 USDC.");
    });

    it("says a fully filled order was bought at the average price", async () => {
        expect(await text([executed("1000000", "1"), executed("1000000", "3")], "2000000"))
            .toBe("Bought 2 BZE at an average price of 2 USDC.");
    });

    it("says sold when the signer sold", async () => {
        expect(await text([executed("1000000", "1", ME, "buy")])).toBe("Sold 1 BZE at an average price of 1 USDC.");
    });

    it("adds what was placed after a partial fill", async () => {
        expect(await text([executed("1000000", "2"), saved("250000", "3")], "1250000"))
            .toBe("Bought 1 BZE at an average price of 2 USDC. 0.25 BZE placed on the order book at 3.");
    });

    it("says the order is on the book when nothing filled", async () => {
        expect(await text([saved("250000", "3")])).toBe("Your order is on the book: 0.25 BZE at 3.");
    });

    // regression (D6): a 0.0000005 price was shown as "0.000001"; a price below 1e-7 must not use exponent form
    it("keeps the digits of a small price", async () => {
        expect(await text([saved("1000000", "0.0000005")])).toBe("Your order is on the book: 1 BZE at 0.0000005.");
        expect(await text([saved("1000000", "0.00000006006")])).toBe("Your order is on the book: 1 BZE at 0.00000006006.");
    });

    // the price the user typed shows exact; only the computed average fill price is shortened
    it("shows the placed price exact and the average price short", async () => {
        expect(await text([saved("1000000", "0.1234")])).toBe("Your order is on the book: 1 BZE at 0.1234.");
        expect(await text([executed("1000000", "0.1234"), saved("250000", "0.1234")]))
            .toBe("Bought 1 BZE at an average price of 0.123 USDC. 0.25 BZE placed on the order book at 0.1234.");
        expect(await text([amended("0.1234", "250000", "600000")]))
            .toBe("Added 0.25 BZE to your order at 0.1234 (now 0.6 BZE; it moved to the back of the queue at this price).");
    });

    it("describes a merge", async () => {
        expect(await text([amended("3", "250000", "600000")]))
            .toBe("Added 0.25 BZE to your order at 3 (now 0.6 BZE; it moved to the back of the queue at this price).");
    });

    it("appends the fill-cap sentence for max_fills_reached", async () => {
        const result = await text([executed("1000000", "1"), refunded("max_fills_reached", "500000", "500000ubze")], "1500000");

        expect(result).toBe("Bought 1 of 1.5 BZE at an average price of 1 USDC. Part of your order was returned to you: one order can fill at most 250 resting orders. Place another order for the rest.");
    });

    it("appends the returned rest for the other reasons", async () => {
        expect(await text([executed("3000000", "1"), refunded("unfilled_remainder", "1000000", "1000000uusdc")], "4000000"))
            .toBe("Bought 3 of 4 BZE at an average price of 1 USDC. The rest (1 BZE) was returned to you.");
    });

    it("omits a dust-only refund", async () => {
        expect(await text([executed("1000000", "1"), refunded("below_min_amount", "3", "")], "1000003"))
            .toBe("Bought 1 BZE at an average price of 1 USDC.");
    });

    it("gives no text without order events, so the generic toast shows", async () => {
        expect(await text([{type: "transfer", attributes: []}], "10000000")).toBeUndefined();
    });

    it("says which part of the typed amount was never ordered", async () => {
        // 2 at 1.1 and 2 at 1.15 filled of the 10 the user typed
        expect(await text([executed("2000000", "1.1"), executed("2000000", "1.15")], "10000000"))
            .toBe("Bought 4 of 10 BZE at an average price of 1.125 USDC. The other 6 BZE were not ordered.");
        expect(await text([executed("4000000", "1", ME, "buy")], "10000000"))
            .toBe("Sold 4 of 10 BZE at an average price of 1 USDC. The other 6 BZE were not ordered.");
    });

    it("shows every digit when rounding would make the filled and typed amounts equal", async () => {
        expect(await text([executed("4000000", "1")], "4000001"))
            .toBe("Bought 4 of 4.000001 BZE at an average price of 1 USDC. The other 0.000001 BZE were not ordered.");
        expect(await text([executed("1234000000", "1")], "1234000100"))
            .toBe("Bought 1,234 of 1,234.0001 BZE at an average price of 1 USDC. The other 0.0001 BZE were not ordered.");
    });

    it("uses the singular for exactly 1", async () => {
        expect(await text([executed("4000000", "1")], "5000000"))
            .toBe("Bought 4 of 5 BZE at an average price of 1 USDC. The other 1 BZE was not ordered.");
    });

    it("does not count a returned amount as never ordered", async () => {
        // typed 10, sent 4: 3 filled, 1 returned, 6 never sent
        expect(await text([executed("3000000", "1"), refunded("unfilled_remainder", "1000000", "1000000uusdc")], "10000000"))
            .toBe("Bought 3 of 10 BZE at an average price of 1 USDC. 1 BZE was returned to you. The other 6 BZE were not ordered.");
        expect(await text([executed("3000000", "1"), refunded("max_fills_reached", "1000000", "1000000uusdc")], "10000000"))
            .toBe("Bought 3 of 10 BZE at an average price of 1 USDC. 1 BZE was returned to you: one order can fill at most 250 resting orders. Place another order for the rest. The other 6 BZE were not ordered.");
    });

    it("sums what several price levels returned", async () => {
        expect(await text([
            executed("1000000", "1"), refunded("unfilled_remainder", "1000000", "1000000uusdc"), refunded("no_match", "2000000", "2000000uusdc"),
        ], "4000000")).toBe("Bought 1 of 4 BZE at an average price of 1 USDC. The rest (3 BZE) was returned to you.");
    });

    it("does not call a merged remainder unordered", async () => {
        expect(await text([executed("1000000", "3"), amended("3", "250000", "600000")], "1250000"))
            .toBe("Bought 1 BZE at an average price of 3 USDC. Added 0.25 BZE to your order at 3 (now 0.6 BZE; it moved to the back of the queue at this price).");
    });

    it("says nothing was bought when the orders were gone, and that the fee was charged", async () => {
        expect(await text([refunded("no_match", "2000000", "2000000uusdc"), refunded("no_match", "2000000", "2000000uusdc")], "10000000"))
            .toBe("Nothing was bought: the orders at your price could no longer be filled. Your funds were returned to you. The trading fee was still charged.");
    });

    it("keeps the fill cap as the reason when it was hit without a fill", async () => {
        expect(await text([refunded("max_fills_reached", "2000000", "2000000uusdc")], "2000000"))
            .toBe("Nothing was bought: one order can try at most 250 resting orders, and none of those could be filled. Your funds were returned to you. The trading fee was still charged.");
    });

    it("says nothing was sold for a sell", async () => {
        const sell = ev("OrderMessageRefundedEvent", {order_id: "9", market_id: "m", order_type: "sell", owner: ME, amount: "5", refund: "5ubze", reason: "no_match"});

        expect(await text([sell], "5")).toContain("Nothing was sold:");
    });

    it("leaves the fee out when the chain charges none", async () => {
        expect(await text([refunded("no_match", "2000000", "2000000uusdc")], "2000000", {...market, hasTakerFee: false}))
            .toBe("Nothing was bought: the orders at your price could no longer be filled. Your funds were returned to you.");
    });
});
