import {DAO_RULE_NAMES} from '../../utils/dao/create';
import type {DaoConfig, DaoCoin, DaoParams, DaoType} from '../../types/dao';
import {formatDuration, formatRatio} from './format';

export interface RuleRow {
    id:
        | 'quorum' | 'threshold' | 'voting-period'
        | 'expedited' | 'expedited-period' | 'expedite-quorum' | 'expedite-threshold' | 'expedite-earliest'
        | 'who-proposes' | 'cost' | 'deposit' | 'deposit-refund' | 'kept-deposit';
    label: string;
    value: string;
    /** A small line above this row, about it and the rows after it. */
    caption?: string;
}

export interface RulesSection {
    id: 'voting' | 'expedited' | 'proposals';
    /** The caption above the rows; the first section has none. */
    title: string | null;
    rows: RuleRow[];
    /** One line under the rows. */
    note?: string;
}

export interface RulesView {
    sections: RulesSection[];
}

const REFUND: Record<DaoConfig['deposit_refund_policy'], string> = {ALWAYS: 'Always', ONLY_PASSED: 'Only if it passes', NEVER: 'Never'};

const isZero = (coin: DaoCoin | null | undefined): boolean => !coin || !/[1-9]/.test(coin.amount);

/** Seconds of a chain duration ("259200s"); null when it cannot be read. */
export function secondsOf(duration: string): number | null {
    const match = /^(\d+)(?:\.\d+)?s$/.exec(duration);
    return match ? Number(match[1]) : null;
}

/** Above the expedited bars: they only decide whether a vote settles early. At the end of its voting time the normal bars apply. */
export const SETTLES_EARLY_WHEN = 'Settles early when';

/** Instead of the expedited bars when `canSettleEarly` says no. */
export const CANT_SETTLE_EARLY = "Can't settle early: the normal turnout and yes apply";

/**
 * Whether an expedited vote can settle before its voting time ends. A stake DAO's can't during its first
 * `min_expedite_delay`, so one that ends before that never does; a member list has no such delay. A duration that is
 * not known does not rule it out.
 */
export function canSettleEarly(type: DaoType, config: Pick<DaoConfig, 'expedited_period'>, minExpediteDelay: string | null): boolean {
    if (type !== 'DAO_TYPE_STAKE' || minExpediteDelay === null) return true;
    const period = secondsOf(config.expedited_period);
    const delay = secondsOf(minExpediteDelay);
    return period === null || delay === null || period >= delay;
}

const durationText = (duration: string): string => {
    const seconds = secondsOf(duration);
    return seconds === null ? duration : formatDuration(seconds);
};

/**
 * The governance rules of a DAO as short label → value rows, in sections. `params` (the module's) is
 * optional: without it the earliest settle time of a stake DAO's expedited vote is left out.
 */
export function describeRules(
    type: DaoType,
    config: DaoConfig,
    params: Pick<DaoParams, 'min_expedite_delay'> | null,
    formatCoin: (coin: DaoCoin) => string,
): RulesView {
    const stake = type === 'DAO_TYPE_STAKE';
    const voting: RuleRow[] = [
        {id: 'quorum', label: DAO_RULE_NAMES.turnout, value: formatRatio(config.min_quorum)},
        {id: 'threshold', label: DAO_RULE_NAMES.yes, value: `More than ${formatRatio(config.threshold)} of voters`},
        {id: 'voting-period', label: DAO_RULE_NAMES.votingTime, value: durationText(config.voting_period)},
    ];

    const expedited: RuleRow[] = [{id: 'expedited', label: 'Allowed', value: config.allow_expedite ? 'Yes' : 'No'}];
    const early = canSettleEarly(type, config, params?.min_expedite_delay ?? null);
    if (config.allow_expedite) {
        expedited.push({id: 'expedited-period', label: DAO_RULE_NAMES.votingTime, value: durationText(config.expedited_period)});
    }
    if (config.allow_expedite && early) {
        expedited.push(
            {id: 'expedite-quorum', label: DAO_RULE_NAMES.turnout, value: formatRatio(config.expedite_quorum), caption: SETTLES_EARLY_WHEN},
            {id: 'expedite-threshold', label: DAO_RULE_NAMES.yes, value: `More than ${formatRatio(config.expedite_threshold)} of all ${stake ? 'voting power' : 'members'}`},
        );
        // only a stake DAO waits before an early settle
        const delay = stake && params ? secondsOf(params.min_expedite_delay) : null;
        if (delay !== null && delay > 0) {
            expedited.push({id: 'expedite-earliest', label: 'Earliest settle', value: `${formatDuration(delay)} after submission`});
        }
    }

    const cost = isZero(config.proposal_cost) ? null : config.proposal_cost!;
    const deposit = isZero(config.proposal_deposit) ? null : config.proposal_deposit!;
    const proposals: RuleRow[] = [
        {id: 'who-proposes', label: 'Who can propose', value: config.open_submission ? 'Anyone' : stake ? 'Only stakers' : 'Only members'},
        {id: 'cost', label: 'Cost', value: cost ? formatCoin(cost) : 'None'},
        {id: 'deposit', label: 'Deposit', value: deposit ? formatCoin(deposit) : 'None'},
    ];
    if (deposit) {
        proposals.push({id: 'deposit-refund', label: 'Deposit refund', value: REFUND[config.deposit_refund_policy]});
        if (config.deposit_refund_policy !== 'ALWAYS') {
            proposals.push({id: 'kept-deposit', label: 'Kept deposit', value: config.kept_deposit_destination === 'BURN' ? 'Burned' : 'To the treasury'});
        }
    }

    return {
        sections: [
            {id: 'voting', title: null, rows: voting},
            {id: 'expedited', title: 'Expedited', rows: expedited, ...(config.allow_expedite && !early ? {note: CANT_SETTLE_EARLY} : {})},
            {id: 'proposals', title: 'Proposals', rows: proposals},
        ],
    };
}
