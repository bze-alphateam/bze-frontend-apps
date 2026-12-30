import BigNumber from 'bignumber.js';
import type {DaoCoin, DaoConfig, DaoDepositRefundPolicy, DaoFundsDestination} from '../../../types/dao';

export interface Requirement {
    denom: string;
    /** Cost plus deposit in this token, in base units. */
    needed: string;
    /** The wallet's balance of it; null when balances are not loaded. */
    balance: string | null;
    short: boolean;
    /** What the balance lacks of `needed`, in base units; null when it is enough or not known. */
    missing: string | null;
}

export interface CostSummary {
    requirements: Requirement[];
    /** Some token's balance is below what the proposal needs. */
    short: boolean;
}

const positive = (coin: DaoCoin | null | undefined): coin is DaoCoin => !!coin && /[1-9]/.test(coin.amount);

/**
 * What the wallet needs of each token to submit: the cost plus the deposit, each in its own token (nothing is
 * swapped), against its balance. The sums are exact (BigNumber over base units). `balanceOf` is the wallet's balance
 * of a token, null when unknown.
 */
export function summarizeCost(
    config: Pick<DaoConfig, 'proposal_cost' | 'proposal_deposit'>,
    balanceOf: (denom: string) => BigNumber | null,
): CostSummary {
    const needed = new Map<string, BigNumber>();
    for (const coin of [config.proposal_cost, config.proposal_deposit]) {
        if (positive(coin)) needed.set(coin.denom, (needed.get(coin.denom) ?? new BigNumber(0)).plus(coin.amount));
    }

    const requirements = [...needed].map(([denom, amount]): Requirement => {
        const balance = balanceOf(denom);
        const short = balance !== null && balance.lt(amount);
        return {denom, needed: amount.toFixed(0), balance: balance ? balance.toFixed(0) : null, short, missing: short ? amount.minus(balance).toFixed(0) : null};
    });

    return {requirements, short: requirements.some((r) => r.short)};
}

export interface CostRow {
    label: 'Deposit' | 'Cost';
    /** The amount, or "None". */
    value: string;
    /** One short line beneath the amount: when the deposit is refunded, where the cost goes. */
    detail?: string;
}

// a policy or a destination this app does not know has no words: nothing is guessed
const COST_TO: Partial<Record<DaoFundsDestination, string>> = {BURN: 'Burned', TREASURY: "To the DAO's treasury"};
const KEPT_TO: Partial<Record<DaoFundsDestination, string>> = {BURN: 'burned', TREASURY: 'to the treasury'};

/** When the deposit comes back and where a kept one goes, in one line; undefined for a policy with no words. */
export function depositDetail(config: {deposit_refund_policy: DaoDepositRefundPolicy | null; kept_deposit_destination: DaoFundsDestination | null}): string | undefined {
    const kept = config.kept_deposit_destination ? KEPT_TO[config.kept_deposit_destination] : undefined;
    switch (config.deposit_refund_policy) {
        case 'ALWAYS': return 'Always refunded';
        case 'ONLY_PASSED': return `Refunded only if it passes${kept ? ` · else ${kept}` : ''}`;
        case 'NEVER': return `Never refunded${kept ? ` · ${kept}` : ''}`;
        default: return undefined;
    }
}

/**
 * The money rows of "Before you submit": the deposit with the DAO's own `deposit_refund_policy` (and where a kept
 * deposit goes) beneath it, and the cost with its destination beneath it.
 */
export function costRows(
    config: Pick<DaoConfig, 'proposal_cost' | 'proposal_deposit' | 'deposit_refund_policy' | 'cost_destination' | 'kept_deposit_destination'>,
    formatCoin: (coin: DaoCoin) => string,
): CostRow[] {
    const {proposal_cost: cost, proposal_deposit: deposit} = config;
    return [
        positive(deposit) ? {label: 'Deposit', value: formatCoin(deposit), detail: depositDetail(config)} : {label: 'Deposit', value: 'None'},
        positive(cost) ? {label: 'Cost', value: formatCoin(cost), detail: COST_TO[config.cost_destination]} : {label: 'Cost', value: 'None'},
    ];
}
