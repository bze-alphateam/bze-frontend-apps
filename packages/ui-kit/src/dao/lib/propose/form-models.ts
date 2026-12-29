import BigNumber from 'bignumber.js';
import {uAmountToBigNumberAmount} from '../../../utils/amount';
import {unknownCoinOption, type CoinOption, type CoinPin} from '../../../utils/coin-options';
import {daoRulesPresets, isRulesEdited, presetRules, rulesFromConfig, type DaoRulesPreset} from '../../../utils/dao/create';
import {daoSourceRows, type DaoSourceRow} from '../../../utils/dao/create-sources';
import {canonicalAddress} from '../../../utils/dao/validate';
import {isLpDenom, truncateDenom} from '../../../utils/denom';
import type {DaoStakeElectorate} from '../../../types/dao';
import {memberLists} from '../actions/members';
import {findAction} from '../actions/registry';
import {CURRENT_RULES, rulesFromFields, rulesToFields} from '../actions/rules';
import {innerFromField} from '../actions/sub-dao';
import {adminTokenTicker, startingFields, tokensOf} from '../actions/token';
import type {ActionContext, ActionDraft, ActionFields} from '../actions/types';

// What the action forms show besides the fields themselves, worked out from the context. Each app draws them its own way.

export interface PayFormModel {
    /** The chosen token's exponent; null when the app does not know it: the amount is in its smallest unit then. */
    decimals: number | null;
    /** What the treasury holds of the chosen token, as the amount field takes it (a plain number); null when it holds none. */
    heldAmount: string | null;
    /** The same for people: "5,000 BZE". */
    heldText: string | null;
    /** The treasury's coins, each with the treasury's amount of it. */
    options: CoinOption[];
}

export function payFormModel(fields: ActionFields, ctx: ActionContext): PayFormModel {
    const treasury = ctx.treasury ?? [];
    const decimals = ctx.decimalsOf(fields.denom ?? '');
    const held = treasury.find((c) => c.denom === fields.denom);
    // toFixed: a plain number the amount field accepts (toString writes 1e+21 or 5e-8)
    const heldAmount = held ? uAmountToBigNumberAmount(held.amount, decimals ?? 0).toFixed() : null;
    return {
        decimals,
        heldAmount,
        heldText: held && heldAmount !== null ? `${new BigNumber(heldAmount).toFormat()} ${ctx.ticker(held.denom)}` : null,
        options: treasury.map((c) => {
            const known = ctx.knownCoins?.find((o) => o.denom === c.denom) ?? unknownCoinOption(c.denom, ctx.ticker(c.denom));
            const amount = uAmountToBigNumberAmount(c.amount, ctx.decimalsOf(c.denom) ?? 0);
            return {...known, type: isLpDenom(c.denom) ? 'LP' : known.type, balance: amount.toFormat(), balanceValue: amount};
        }),
    };
}

export interface RulesFormModel {
    /** The form behind the fields, or why it cannot be read. */
    read: ReturnType<typeof rulesFromFields>;
    /** The DAO votes with stake. */
    stake: boolean;
    /** Without the app's coin list: the only coins a cost or deposit can be in, those the DAO uses. */
    denoms: string[];
    /** The coin a preset's deposit is in: the staked token, or the chain's own. */
    depositDenom: string;
    /** The coins listed first: BZE, then the staked token(s). */
    pins: CoinPin[];
    /** "Current rules" first: the edited marks compare with today's rules. */
    presets: DaoRulesPreset[];
}

export function rulesFormModel(fields: ActionFields, ctx: ActionContext): RulesFormModel {
    const stake = ctx.dao.type === 'DAO_TYPE_STAKE';
    // the staked token(s) of the DAO's voters
    const staked = [...new Set((ctx.sources ?? [])
        .filter((s) => ctx.dao.electorate && (ctx.dao.electorate.sr_ids.some((id) => s.kind === 'sr' && s.id === id) || (s.kind === 'dr' && s.id === ctx.dao.electorate.dr_denom)))
        .map((s) => s.stakingDenom))];
    const depositDenom = staked[0] ?? ctx.nativeDenom;
    return {
        read: rulesFromFields(fields),
        stake,
        denoms: [...new Set([
            ctx.nativeDenom,
            ...[ctx.dao.config.proposal_cost, ctx.dao.config.proposal_deposit].flatMap((c) => (c ? [c.denom] : [])),
            ...staked,
        ])],
        depositDenom,
        pins: [
            {denom: ctx.nativeDenom, note: 'The chain coin'},
            ...staked.filter((d) => d !== ctx.nativeDenom).map((denom) => ({denom, note: 'Your voters stake it'})),
        ],
        presets: [
            {
                id: CURRENT_RULES,
                name: 'Current rules',
                line: 'Today',
                rules: rulesFromConfig(ctx.dao.config, (denom) => ctx.decimalsOf(denom) ?? 0),
                editedFrom: 'Changed from the current rules',
                resetLabel: 'Reset to current',
            },
            // Token community for a Stakers DAO only: its deposit is in the staked token and follows its supply
            ...daoRulesPresets({stake, depositDenom, supplyOf: ctx.supplyOf}),
        ],
    };
}

/** Today's rules as the form's fields: where it starts, and starts again. */
export const currentRulesFields = (ctx: ActionContext): ActionFields =>
    rulesToFields(CURRENT_RULES, rulesFromConfig(ctx.dao.config, (denom) => ctx.decimalsOf(denom) ?? 0));

/**
 * The fields of a Token community preset picked while the staked token's supply was unknown (it asked for no deposit),
 * now that the supply is known; null when there is nothing to fill in. An edited preset is left alone.
 */
export function lateDepositFields({read, depositDenom}: Pick<RulesFormModel, 'read' | 'depositDenom'>, ctx: ActionContext): ActionFields | null {
    if (!read.ok || read.presetId !== 'token-community' || read.rules.depositAmount !== '') return null;
    if (isRulesEdited('token-community', read.rules, {depositDenom, nativeDenom: ctx.nativeDenom})) return null;
    return rulesToFields('token-community', presetRules('token-community', depositDenom, ctx.supplyOf));
}

/** How many members the DAO has after the change; only real addresses count: a half-typed or invalid entry changes nothing. */
export function membersAfterForm(fields: ActionFields, ctx: ActionContext): number {
    const {add, remove} = memberLists(fields);
    const now = new Set(ctx.dao.members.map((m) => m.toLowerCase()));
    add.filter((a) => canonicalAddress(a)).forEach((a) => now.add(a.toLowerCase()));
    remove.filter((r) => canonicalAddress(r)).forEach((r) => now.delete(r.toLowerCase()));
    return now.size;
}

/** The rows of the voters picker: a source the DAO already has is never greyed out for its lock (the chain checks added sources only). */
export function electorateRows(ctx: ActionContext, electorate: DaoStakeElectorate): DaoSourceRow[] {
    const sources = ctx.sources ?? [];
    const min = ctx.params.min_electorate_lock_days;
    const kept = new Set([...(ctx.dao.electorate?.sr_ids ?? []).map((id) => `sr/${id}`), ...(ctx.dao.electorate?.dr_denom ? [`dr/${ctx.dao.electorate.dr_denom}`] : [])]);
    const lenient = sources.map((s) => (kept.has(`${s.kind}/${s.id}`) ? {...s, lock: Math.max(s.lock, min)} : s));
    const lockOf = new Map(sources.map((s) => [`${s.kind}/${s.id}`, s.lock]));
    return daoSourceRows({sources: lenient, electorate, params: ctx.params, tickerOf: ctx.ticker})
        .map((row) => ({...row, lock: lockOf.get(`${row.kind}/${row.id}`) ?? row.lock}));
}

/** The stored inner actions of "Run actions as a SubDAO" as rows; unreadable text shows as an empty list (the entry's check reports it). */
export function innerDraftsOf(fields: ActionFields): ActionDraft[] {
    const drafts = innerFromField(fields.inner ?? '');
    return typeof drafts === 'string' ? [] : drafts;
}

/** The tokens a token action is offered for (no minting once it is off), by ticker; two with the same ticker say their denom. */
export function tokenChoices(actionId: string, ctx: ActionContext): {denom: string; label: string}[] {
    const entry = findAction(actionId);
    const choices = tokensOf(ctx).filter((t) => entry && startingFields(entry, ctx, t.denom).denom === t.denom);
    const tickers = choices.map((t) => adminTokenTicker(t, ctx));
    return choices.map((t, i) => ({
        denom: t.denom,
        label: tickers.filter((ticker) => ticker === tickers[i]).length > 1 ? `${tickers[i]} (${truncateDenom(t.denom)})` : tickers[i],
    }));
}
