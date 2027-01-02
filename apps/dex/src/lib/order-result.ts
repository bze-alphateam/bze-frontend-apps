import BigNumber from "bignumber.js";
import {MAX_FILLS_REACHED_REASON, prettyAmount, uPriceToPrice} from "@bze/bze-ui-kit";
import type {TendermintEvent} from "@bze/bze-ui-kit";
import {displayAmount, partOfWhole} from "@/lib/order-amount";
import {maxFillsReachedMessage} from "@/lib/order-fills";

const EXECUTED = 'bze.tradebin.OrderExecutedEvent';
const SAVED = 'bze.tradebin.OrderSavedEvent';
const AMENDED = 'bze.tradebin.OrderAmendedEvent';
const REFUNDED = 'bze.tradebin.OrderMessageRefundedEvent';

export interface PlacedOrder {
    /** micro-unit base amount */
    amount: BigNumber;
    /** micro-unit price, as the chain stores it */
    price: BigNumber;
}

export interface MergedOrder {
    price: BigNumber;
    addedAmount: BigNumber;
    /** the merged order's total */
    amount: BigNumber;
}

export interface ReturnedAmount {
    reason: string;
    /** micro-unit base amount that was not executed (only counted when something was sent back) */
    amount: BigNumber;
}

/** What one order tx did for the signer, in the chain's micro units. */
export interface OrderTxSummary {
    /** false for a v8.2.0 tx: orders ran at the end of the block, the tx carries no order events */
    hasOrderEvents: boolean;
    /** the signer's side: the opposite of the resting orders they hit, or the side of a returned order */
    side?: 'buy' | 'sell';
    filledAmount: BigNumber;
    /** Σ amount × price / Σ amount (micro price), 0 when nothing filled */
    avgPrice: BigNumber;
    placed: PlacedOrder[];
    merged: MergedOrder[];
    returned: ReturnedAmount[];
    /** not executed either, but worth too little for the chain to send anything back */
    dustAmount: BigNumber;
}

// Typed-event attribute values are JSON-quoted strings ("\"bze1...\""); plain ones pass.
const unquote = (value: string | undefined): string => {
    if (value === undefined) return '';
    try {
        const parsed = JSON.parse(value);
        return typeof parsed === 'string' ? parsed : value;
    } catch {
        return value;
    }
}

const attr = (event: TendermintEvent, key: string): string =>
    unquote(event.attributes.find(a => a.key === key)?.value);

const num = (event: TendermintEvent, key: string): BigNumber => {
    const n = new BigNumber(attr(event, key));
    return n.isNaN() ? new BigNumber(0) : n;
}

/**
 * Sums what an order tx did for `signer` from the tx's own events (chain v8.3.0 runs orders inside
 * the tx). Only the signer's events count: fills where they are the taker, and saved / amended /
 * refunded orders they own. A create-order tx with several messages, or a fill with several
 * entries, is aggregated.
 */
export const summarizeOrderTx = (events: TendermintEvent[] | undefined, signer: string): OrderTxSummary => {
    const list = events ?? [];
    const orderEvents = list.filter(e => [EXECUTED, SAVED, AMENDED, REFUNDED].some(t => e.type.includes(t)));
    const summary: OrderTxSummary = {
        hasOrderEvents: orderEvents.length > 0,
        filledAmount: new BigNumber(0),
        avgPrice: new BigNumber(0),
        placed: [],
        merged: [],
        returned: [],
        dustAmount: new BigNumber(0),
    };

    // no signer: an event without a taker or owner must never count as the user's
    if (signer === '') return {...summary, hasOrderEvents: false};

    let notional = new BigNumber(0);
    const returned = new Map<string, BigNumber>();
    for (const event of orderEvents) {
        if (event.type.includes(EXECUTED)) {
            if (attr(event, 'taker') !== signer) continue;
            const amount = num(event, 'amount');
            summary.filledAmount = summary.filledAmount.plus(amount);
            notional = notional.plus(amount.multipliedBy(num(event, 'price')));
            summary.side = attr(event, 'order_type') === 'sell' ? 'buy' : 'sell';
        } else if (event.type.includes(SAVED)) {
            if (attr(event, 'owner') !== signer) continue;
            summary.placed.push({amount: num(event, 'amount'), price: num(event, 'price')});
        } else if (event.type.includes(AMENDED)) {
            if (attr(event, 'owner') !== signer) continue;
            summary.merged.push({price: num(event, 'price'), addedAmount: num(event, 'added_amount'), amount: num(event, 'amount')});
        } else if (event.type.includes(REFUNDED)) {
            if (attr(event, 'owner') !== signer) continue;
            summary.side = attr(event, 'order_type') === 'sell' ? 'sell' : 'buy';
            // an empty refund means only dust was left: nothing to tell the user
            if (attr(event, 'refund') === '') {
                summary.dustAmount = summary.dustAmount.plus(num(event, 'amount'));
                continue;
            }
            const reason = attr(event, 'reason');
            returned.set(reason, (returned.get(reason) ?? new BigNumber(0)).plus(num(event, 'amount')));
        }
    }

    if (summary.filledAmount.gt(0)) {
        summary.avgPrice = notional.dividedBy(summary.filledAmount);
    }
    summary.returned = Array.from(returned, ([reason, amount]) => ({reason, amount}));

    return summary;
}

export interface OrderResultMarket {
    baseTicker: string;
    quoteTicker: string;
    baseDecimals: number;
    quoteDecimals: number;
    /** `maxFillsPerOrder`, read lazily: only needed when a refund hit the cap */
    maxFills: () => Promise<number>;
    /** whether the chain has a taker fee; false while it is unknown, so the text never claims one */
    hasTakerFee: boolean;
}

const sumAmounts = (items: {amount: BigNumber}[]): BigNumber =>
    items.reduce((sum, item) => sum.plus(item.amount), new BigNumber(0));

/**
 * The part of the typed amount no event accounts for: the book could not fill it, so the form never
 * sent it (or the chain skipped it as below the minimum). What the chain returned is not part of it.
 */
const amountNotOrdered = (summary: OrderTxSummary, uTypedAmount: BigNumber): BigNumber => {
    const merged = summary.merged.reduce((sum, m) => sum.plus(m.addedAmount), new BigNumber(0));
    const accounted = summary.filledAmount
        .plus(sumAmounts(summary.placed))
        .plus(merged)
        .plus(sumAmounts(summary.returned))
        .plus(summary.dustAmount);

    return BigNumber.max(uTypedAmount.minus(accounted), 0);
}

/**
 * The toast text of an order tx, or undefined when the tx carries no order events (a v8.2.0 node:
 * the caller shows the generic success toast). `uTypedAmount` is the micro-unit base amount the user
 * typed, which can be more than what the tx carried.
 */
export const describeOrderResult = async (summary: OrderTxSummary, market: OrderResultMarket, uTypedAmount: BigNumber): Promise<string | undefined> => {
    if (!summary.hasOrderEvents) return undefined;

    const {baseTicker, quoteTicker, baseDecimals, quoteDecimals} = market;
    const amount = (u: BigNumber) => `${displayAmount(u, baseDecimals)} ${baseTicker}`;
    // a price the user typed shows exact (plain notation, never cut); the average fill price is
    // computed, so it gets the short display form
    const price = (u: BigNumber) => uPriceToPrice(u.toFixed(), quoteDecimals, baseDecimals);
    const avgPrice = (u: BigNumber) => prettyAmount(price(u));
    const parts: string[] = [];

    const filled = summary.filledAmount.gt(0);
    const resting = summary.placed.length > 0 || summary.merged.length > 0;
    const cameBack = summary.returned.length > 0 || summary.dustAmount.gt(0);
    if (!filled && !resting && cameBack) {
        // The chain takes the taker fee once per message, also when nothing matched.
        const fee = market.hasTakerFee ? ' The trading fee was still charged.' : '';
        // the cap counts the resting orders the chain skips too, so it can be hit without a fill
        const why = summary.returned.some(r => r.reason === MAX_FILLS_REACHED_REASON)
            ? `one order can try at most ${await market.maxFills()} resting orders, and none of those could be filled`
            : 'the orders at your price could no longer be filled';

        return `Nothing was ${summary.side === 'sell' ? 'sold' : 'bought'}: ${why}. Your funds were returned to you.${fee}`;
    }

    const notOrdered = amountNotOrdered(summary, uTypedAmount);
    if (filled) {
        const verb = summary.side === 'sell' ? 'Sold' : 'Bought';
        const isPartial = summary.returned.length > 0 || notOrdered.gt(0);
        const filledText = isPartial
            ? `${partOfWhole(summary.filledAmount, uTypedAmount, baseDecimals)} ${baseTicker}`
            : amount(summary.filledAmount);
        parts.push(`${verb} ${filledText} at an average price of ${avgPrice(summary.avgPrice)} ${quoteTicker}.`);
    }

    const placedTotal = sumAmounts(summary.placed);
    if (summary.placed.length > 0) {
        const where = summary.placed.map(p => `${amount(p.amount)} at ${price(p.price)}`).join(', ');
        parts.push(filled
            ? `${amount(placedTotal)} placed on the order book at ${summary.placed.map(p => price(p.price)).join(', ')}.`
            : `Your order is on the book: ${where}.`);
    }

    for (const m of summary.merged) {
        parts.push(`Added ${amount(m.addedAmount)} to your order at ${price(m.price)} (now ${amount(m.amount)}; it moved to the back of the queue at this price).`);
    }

    const capped = summary.returned.filter(r => r.reason === MAX_FILLS_REACHED_REASON);
    const unmatched = summary.returned.filter(r => r.reason !== MAX_FILLS_REACHED_REASON);
    // with more than one unfilled part each one is named by its amount, none of them is "the rest"
    const unfilledParts = [capped.length > 0, unmatched.length > 0, notOrdered.gt(0)].filter(Boolean).length;
    if (capped.length > 0) {
        const maxFills = await market.maxFills();
        parts.push(unfilledParts > 1 ? maxFillsReachedMessage(maxFills, amount(sumAmounts(capped))) : maxFillsReachedMessage(maxFills));
    }
    if (unmatched.length > 0) {
        const total = amount(sumAmounts(unmatched));
        parts.push(unfilledParts > 1 ? `${total} was returned to you.` : `The rest (${total}) was returned to you.`);
    }
    if (filled && notOrdered.gt(0)) {
        const verb = displayAmount(notOrdered, baseDecimals) === '1' ? 'was' : 'were';
        parts.push(`The other ${amount(notOrdered)} ${verb} not ordered.`);
    }

    // only dust or a refund that was filtered out: still a success the user should see confirmed
    return parts.length > 0 ? parts.join(' ') : undefined;
}
