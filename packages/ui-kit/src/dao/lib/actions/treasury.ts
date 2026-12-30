import BigNumber from 'bignumber.js';
import type {EncodeObject} from '@bze/bzejs/types';
import type {DaoCoin} from '../../../types/dao';
import {oneCoinOf} from '../../../utils/coins';
import {CREATE_DAO_TYPE_URL} from './create-sub-dao';
import {MSG_SEND_TYPE_URL} from './pay';
import {tokensAfter} from './token-state';
import type {ActionContext} from './types';

// What a list of built messages does to the treasury of the DAO that signs them. The messages run in order, all or
// nothing, so what an earlier one mints can be spent by a later one, never the other way round.

export const TOKEN_MINT_TYPE_URL = '/bze.tokenfactory.MsgMint';
export const TOKEN_BURN_TYPE_URL = '/bze.tokenfactory.MsgBurn';

/** Whose treasury it is, and the fee a created SubDAO costs it. */
export interface TreasuryOwner {
    dao: Pick<ActionContext['dao'], 'address'>;
    params: Pick<ActionContext['params'], 'dao_creation_fee'>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const same = (a: unknown, b: string): boolean => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

/** The coins one message moves out of (positive) or into (negative) the treasury. */
function movesOf(msg: EncodeObject, {dao, params}: TreasuryOwner): {denom: string; out: BigNumber}[] {
    const value: Record<string, unknown> = isObject(msg.value) ? msg.value : {};
    switch (msg.typeUrl) {
        case MSG_SEND_TYPE_URL:
            return same(value.fromAddress, dao.address) ? ((value.amount ?? []) as DaoCoin[]).map((c) => ({denom: c.denom, out: new BigNumber(c.amount)})) : [];
        case CREATE_DAO_TYPE_URL: {
            const {denom, amount} = params.dao_creation_fee;
            return /[1-9]/.test(amount) ? [{denom, out: new BigNumber(amount)}] : [];
        }
        case TOKEN_BURN_TYPE_URL:
        case TOKEN_MINT_TYPE_URL: {
            // the chain burns from, and mints to, the signer's own account
            const coin = same(value.creator, dao.address) ? oneCoinOf(value.coins) : null;
            return coin ? [{denom: coin.denom, out: new BigNumber(coin.amount).times(msg.typeUrl === TOKEN_MINT_TYPE_URL ? -1 : 1)}] : [];
        }
        default:
            return [];
    }
}

/** One token the list takes from the treasury, in base units; `paid - covered = needed`. */
export interface TreasuryUse {
    denom: string;
    /** Everything the actions take: payments, burns and SubDAO creation fees. */
    paid: string;
    /** Everything the list mints of it. */
    minted: string;
    /** What of `paid` the mints cover: at most `minted`, less when some come too late. */
    covered: string;
    /** What the treasury must hold before the list runs. */
    needed: string;
}

/** `treasurySpend` with what it is made of; only the tokens the treasury must hold some of. */
export function treasuryUse(msgs: readonly EncodeObject[], owner: TreasuryOwner): TreasuryUse[] {
    const net = new Map<string, BigNumber>();
    const paid = new Map<string, BigNumber>();
    const needed = new Map<string, BigNumber>();
    for (const {denom, out} of msgs.flatMap((msg) => movesOf(msg, owner))) {
        const now = (net.get(denom) ?? new BigNumber(0)).plus(out);
        net.set(denom, now);
        if (out.gt(0)) paid.set(denom, (paid.get(denom) ?? new BigNumber(0)).plus(out));
        if (now.gt(needed.get(denom) ?? 0)) needed.set(denom, now);
    }
    const minted = new Map(mintedBy(msgs, owner).map((c) => [c.denom, c.amount]));
    return [...needed].map(([denom, amount]) => {
        const all = paid.get(denom) ?? amount;
        return {denom, paid: all.toFixed(0), minted: minted.get(denom) ?? '0', covered: all.minus(amount).toFixed(0), needed: amount.toFixed(0)};
    });
}

/**
 * What the treasury must hold, per token, before the list runs: the DAO's own payments and burns, and the creation
 * fee of every SubDAO it creates, less what the actions before each of them mint. The SubDAO wizard adds its own
 * fee to this to warn about a short treasury.
 */
export function treasurySpend(msgs: readonly EncodeObject[], owner: TreasuryOwner): DaoCoin[] {
    return treasuryUse(msgs, owner).map(({denom, needed}) => ({denom, amount: needed}));
}

/** What the list mints into the treasury, per token. */
function mintedBy(msgs: readonly EncodeObject[], owner: TreasuryOwner): DaoCoin[] {
    const minted = new Map<string, BigNumber>();
    for (const {denom, out} of msgs.filter((m) => m.typeUrl === TOKEN_MINT_TYPE_URL).flatMap((m) => movesOf(m, owner))) {
        minted.set(denom, (minted.get(denom) ?? new BigNumber(0)).minus(out));
    }
    return [...minted].map(([denom, amount]) => ({denom, amount: amount.toFixed(0)}));
}

/**
 * The context of an action that runs after `earlier`: what those mint is in the treasury by then, and the tokens are
 * as those leave them (admin, minting, supply, metadata, fees, brand kit). What they spend is checked over the whole list.
 */
export const contextAfter = (earlier: readonly EncodeObject[], ctx: ActionContext): ActionContext => withTokens(earlier, withMinted(earlier, ctx));

function withTokens(earlier: readonly EncodeObject[], ctx: ActionContext): ActionContext {
    if (!ctx.tokens || ctx.tokens.length === 0) return ctx;
    const tokens = tokensAfter(earlier, ctx.tokens);
    return tokens.every((t, i) => t === ctx.tokens?.[i]) ? ctx : {...ctx, tokens: [...tokens], tokensBefore: ctx.tokensBefore ?? ctx.tokens};
}

function withMinted(earlier: readonly EncodeObject[], ctx: ActionContext): ActionContext {
    const minted = mintedBy(earlier, ctx);
    if (ctx.treasury === null || minted.length === 0) return ctx;
    const amountIn = (coins: readonly DaoCoin[], denom: string) => coins.find((c) => c.denom === denom)?.amount ?? 0;
    return {
        ...ctx,
        minted,
        treasury: [
            ...ctx.treasury.map((c) => ({...c, amount: new BigNumber(c.amount).plus(amountIn(minted, c.denom)).toFixed(0)})),
            ...minted.filter((m) => !ctx.treasury?.some((c) => c.denom === m.denom)),
        ],
    };
}

/**
 * The first action that takes more of a token than the treasury then holds, among the tokens the list burns; null when
 * there is none. Only those: a treasury short of a plain payment may still fill up before the proposal runs, and that
 * stays a warning, while a burn is never offered above what is held.
 */
export function firstOverspend(msgs: readonly (EncodeObject | undefined)[], ctx: ActionContext): {index: number; denom: string} | null {
    const {treasury} = ctx;
    if (treasury === null) return null;
    const built = (upTo: number) => msgs.slice(0, upTo).flatMap((m) => (m ? [m] : []));
    const burned = new Set(built(msgs.length).filter((m) => m.typeUrl === TOKEN_BURN_TYPE_URL).flatMap((m) => movesOf(m, ctx).map((c) => c.denom)));
    if (burned.size === 0) return null;
    for (let index = 0; index < msgs.length; index++) {
        const over = treasurySpend(built(index + 1), ctx)
            .find(({denom, amount}) => burned.has(denom) && new BigNumber(amount).gt(treasury.find((c) => c.denom === denom)?.amount ?? 0));
        if (over) return {index, denom: over.denom};
    }
    return null;
}
