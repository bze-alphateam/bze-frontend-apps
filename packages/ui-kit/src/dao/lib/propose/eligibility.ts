import type {Dao, DaoParams, DaoVotingPowerResponse} from '../../../types/dao';
import BigNumber from 'bignumber.js';
import type {Part} from '../dao-view-loader';
import type {StakeSource} from '../dao-voters';

export type ProposerStatus =
    /** The wallet may propose: a member, or the DAO is open to anyone. */
    | {kind: 'allowed'}
    /** A stake DAO's wallet with stake now: whether it counts (joined before this block) is the chain's to decide. */
    | {kind: 'maybe'}
    /** The power could not be read: the chain decides at the simulation. */
    | {kind: 'unknown'}
    /** The wallet is not a voter and the DAO is not open: how to become one is explained instead of a submit button. */
    | {kind: 'not-a-voter'; cause: NotAVoterCause}
    /** Nobody can propose right now (chain errors 1119 and 1120). */
    | {kind: 'blocked'; cause: BlockedCause};

/** Why a wallet is not a voter: not on a member list, or no stake in a stakers' DAO. */
export type NotAVoterCause = 'not-member' | 'no-stake';
/** Why nobody can propose: no voters (1119), or every proposal slot in use (1120). */
export type BlockedCause = 'no-voters' | 'full';

export interface EligibilityInput {
    dao: Pick<Dao, 'type' | 'members' | 'config' | 'electorate' | 'address'>;
    params: Pick<DaoParams, 'max_open_proposals'>;
    wallet: string;
    /** The wallet's voting power; failed when the chain could not be asked. */
    power: Part<DaoVotingPowerResponse | null>;
    /** The DAO's proposals in voting; failed when they could not be read. */
    openCount: number | null;
    /** The stake of a stake DAO's sources; failed when it could not be read. */
    sources: Part<StakeSource[]>;
}

const positive = (amount: string | undefined): boolean => !!amount && /[1-9]/.test(amount);

/** What the DAO's voters hold, without the DAO's own stake: the chain's `votingDenominator`. */
const voterStake = (sources: StakeSource[]): BigNumber =>
    sources.reduce((sum, s) => sum.plus(BigNumber.max(new BigNumber(s.staked).minus(s.own), 0)), new BigNumber(0));

/**
 * Whether this wallet can submit a proposal to this DAO, from what the chain exposes. The chain stays
 * the judge (its `checkProposer` runs at the simulation, error 1118): the only things decided here are
 * the ones that are certain: a DAO without voters (1119) or with `max_open_proposals` already in voting
 * (1120), and a wallet that is clearly not a voter of a DAO that is not open.
 *
 * `VotingPower.current` ignores join records, so for a stake DAO it can only say "no stake at all"
 * (blocked) or "some stake" (maybe: stake counts only when joined in an earlier block than the proposal).
 */
export function proposerStatus(input: EligibilityInput): ProposerStatus {
    const {dao, params, wallet, power, openCount, sources} = input;

    if (dao.type === 'DAO_TYPE_STATIC_LIST' ? dao.members.length === 0 : !dao.electorate || (sources.ok && !voterStake(sources.value).gt(0))) {
        return {kind: 'blocked', cause: 'no-voters'};
    }

    const max = Number(params.max_open_proposals);
    if (openCount !== null && openCount >= max) {
        return {kind: 'blocked', cause: 'full'};
    }

    if (dao.config.open_submission) return {kind: 'allowed'};

    if (dao.type === 'DAO_TYPE_STATIC_LIST') {
        return dao.members.some((m) => m.toLowerCase() === wallet.toLowerCase())
            ? {kind: 'allowed'}
            : {kind: 'not-a-voter', cause: 'not-member'};
    }

    if (!power.ok || power.value === null) return {kind: 'unknown'};
    return positive(power.value.current)
        ? {kind: 'maybe'}
        : {kind: 'not-a-voter', cause: 'no-stake'};
}

/** A certain block on proposing: what the New proposal button and the composer's top say instead. */
export interface ProposeBlock {
    cause: NotAVoterCause | BlockedCause;
    /** The short reason, e.g. "Only members can propose". */
    title: string;
    /** What to do about it, in one short sentence. */
    message: string;
}

const BLOCK_TITLE: Record<NotAVoterCause | BlockedCause, string> = {
    'not-member': 'Only members can propose',
    'no-stake': 'Only stakers can propose',
    'no-voters': 'Nobody can vote here yet',
    full: 'Every proposal slot is in use',
};

/** With the ticker of the first staking source when it is known. */
function blockAdvice(cause: ProposeBlock['cause'], stakeTicker: string | null): string {
    switch (cause) {
        case 'not-member': return 'Ask a member to propose adding you.';
        case 'no-stake': return `Stake ${stakeTicker ? `${stakeTicker} ` : ''}in one of its rewards on the DEX, then propose from the next block on.`;
        case 'no-voters': return 'Its admin has to set up its voters first.';
        case 'full': return 'Wait for one to be settled.';
    }
}

/**
 * The block a status is certain of (not a member, no stake in a closed DAO, no voters, slots full), or null when
 * the wallet may propose, might (some stake: the chain decides) or the status is not known yet.
 */
export function proposeBlock(status: ProposerStatus | null, stakeTicker: string | null = null): ProposeBlock | null {
    if (status?.kind !== 'not-a-voter' && status?.kind !== 'blocked') return null;
    return {cause: status.cause, title: BLOCK_TITLE[status.cause], message: blockAdvice(status.cause, stakeTicker)};
}
