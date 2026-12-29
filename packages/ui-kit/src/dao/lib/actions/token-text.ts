import BigNumber from 'bignumber.js';
import {truncateAddress} from '../../../utils/address';
import type {AdminToken} from '../dao-tokens';
import {
    adminTokenDecimals, adminTokenFees, adminTokenTicker, brandKitMode, TOKEN_BRAND_KIT_ID, TOKEN_BURN_ID, TOKEN_MINT_ID, tokenBurnEntry, tokenMintEntry, tokenOfFields,
} from './token';
import type {FeeSettings} from '../../../utils/token/fees';
import type {ActionContext, ActionFields} from './types';

// The words of the token forms, shared by every app with a composer.

/** What an action that cannot be undone ends, and what stays as it is. */
export interface EndsAndStays {
    ends: string[];
    stays: string[];
}

export const stopMintingText = (ticker: string): EndsAndStays => ({
    ends: [`Minting ${ticker}, by anyone, ever`],
    stays: [`The DAO stays ${ticker}'s admin`, 'Everything else it can change'],
});

export const renounceTokenText = (ticker: string, mintable: boolean): EndsAndStays => ({
    ends: [
        ...(mintable ? [`Minting ${ticker}, for good`] : []),
        'Changing the name and description',
        'Changing the brand kit',
        'Changing the fees and community pool',
        `The DAO on ${ticker}'s page`,
    ],
    stays: [`Everyone keeps their ${ticker}`, 'Pools, markets and rewards'],
});

export const transferTokenText = (ticker: string): string =>
    `The DAO can no longer change ${ticker}, and it leaves ${ticker}'s page together with its SubDAOs.`;

/** What each fee setting is, for the tips of its fields. */
export const tokenFeeTips = (ticker: string): Record<keyof FeeSettings, string> => ({
    transferFeePct: `Charged on top of protocol fees paid in ${ticker}. Not on sends.`,
    gasSurchargePct: `Added to the gas price when ${ticker} pays the network fee.`,
    communityPool: 'The address that receives these fees. Without one they are burned.',
});

/** Where the DAO's own admin action differs from the token's: "Of AlphaTeam Council, not of ALPHA"; null for a DAO that administers no token. */
export const daoAdminSubtitle = (daoName: string, tickers: readonly string[]): string | null =>
    (tickers.length === 0 ? null : `Of ${daoName}, not of ${tickers.join(' or ')}`);

/** A base-unit amount in display units, every digit, grouped: "210,322". */
export const tokenAmountText = (base: string | BigNumber, decimals: number): string => new BigNumber(base).shiftedBy(-decimals).toFormat();

/** "210,322 → 220,322": the supply now and after `delta` base units more (or fewer). */
export const supplyChangeText = (supply: string, delta: string | BigNumber, decimals: number): string =>
    `${tokenAmountText(supply, decimals)} → ${tokenAmountText(new BigNumber(supply).plus(delta), decimals)}`;

/**
 * The supply line of a mint or burn form: "210,322 → 220,322" while the amount can be sent, today's supply
 * otherwise; null when the supply or the decimals are not known.
 */
export function supplyPreview(kind: 'mint' | 'burn', fields: ActionFields, ctx: ActionContext): string | null {
    const token = tokenOfFields(fields, ctx);
    if (!token || token.supply === null) return null;
    const decimals = adminTokenDecimals(token, ctx);
    if (decimals === null) return null;
    const entry = kind === 'mint' ? tokenMintEntry : tokenBurnEntry;
    if (entry.validate(fields, ctx)) return tokenAmountText(token.supply, decimals);
    const amount = new BigNumber(fields.amount.trim()).shiftedBy(decimals);
    return supplyChangeText(token.supply, kind === 'mint' ? amount : amount.negated(), decimals);
}

/** A fee setting's value in a line: a community pool address is shortened, a rate or "None" is as it is. */
export const feeValueText = (key: keyof FeeSettings, value: string): string => (key === 'communityPool' && value !== 'None' ? truncateAddress(value) : value);

/** What is known of a token right now, for the lines that say what an action changes. */
export interface TokenFacts {
    /** Base units; null when unknown. */
    supply: string | null;
    /** Null when unknown. */
    decimals: number | null;
    fees: FeeSettings | null;
}

const factsOf = (token: AdminToken, ctx: ActionContext): TokenFacts => ({supply: token.supply, decimals: adminTokenDecimals(token, ctx), fees: adminTokenFees(token)});

/** The facts of one of the DAO's own tokens; undefined for any other token. */
export const tokenFactsOf = (denom: string, ctx: ActionContext): TokenFacts | undefined => {
    const token = tokenOfFields({denom}, ctx);
    return token && factsOf(token, ctx);
};

/** What removing a token's brand kit does. */
export const removeBrandKitText = (ticker: string): string => `${ticker} goes back to the default look.`;

/** A token form's heading: "Mint ALPHA" names the token, the others keep the entry's words. */
export function tokenFormTitle(entry: {id: string; label: string}, token: AdminToken, ctx: ActionContext, fields: ActionFields = {}): string {
    if (entry.id === TOKEN_MINT_ID || entry.id === TOKEN_BURN_ID) return `${entry.label} ${adminTokenTicker(token, ctx)}`;
    return entry.id === TOKEN_BRAND_KIT_ID && brandKitMode(fields) === 'remove' ? 'Remove brand kit' : entry.label;
}
