import {DaoModuleNotSupportedError, getDaoByAddress} from "../../query/dao";
import {getFactoryDenomAdmin} from "../../query/factory";
import {getStakingRewardDenom} from "../../query/staking_reward_denom";
import type {Dao} from "../../types/dao";
import {isFactoryDenom} from "../denom";

// A token's DAO: the DAO that is the token's admin and whose voters are the token's stakers.

/** What the resolver reads from the chain. Injected so tests and apps can swap each read. */
export interface TokenDaoServices {
    /** The tokenfactory admin of a denom: '' when renounced, undefined when it could not be read. */
    denomAdmin: (denom: string) => Promise<string | undefined>;
    /** The DAO that owns an account, null when none does. Throws `DaoModuleNotSupportedError` on a node without x/dao. */
    daoByAddress: (address: string) => Promise<Dao | null>;
    /** The denom a staking reward stakes. Throws when it could not be read. */
    stakingRewardDenom: (rewardId: string) => Promise<string>;
}

export const defaultTokenDaoServices: TokenDaoServices = {
    denomAdmin: getFactoryDenomAdmin,
    daoByAddress: getDaoByAddress,
    stakingRewardDenom: getStakingRewardDenom,
}

/**
 * - `none`: no DAO is the token's admin.
 * - `qualifies`: a DAO is the admin and every source of its electorate stakes the token.
 * - `admin-dao-other-voters`: a DAO is the admin, but its voters are not the token's stakers.
 * - `unknown`: a read failed, so none of the above can be said. `dao` is set when only the voters are unread.
 */
export type TokenDao =
    | { status: 'none'; reason: 'not-factory' | 'no-admin' | 'not-a-dao' | 'unsupported'; dao?: undefined; /** The account that is the token's admin, with `not-a-dao`. */ admin?: string }
    | { status: 'qualifies'; dao: Dao; reason?: undefined }
    | { status: 'admin-dao-other-voters'; dao: Dao; reason: 'member-list' | 'no-sources' | 'other-token' }
    | { status: 'unknown'; reason: 'admin-unread' | 'dao-unread' | 'sources-unread'; dao?: Dao }

/** Whether the voters of a DAO are the token's stakers, whoever the token's admin is: `qualifies`, `admin-dao-other-voters` or, when a source could not be read, `unknown`. */
export async function resolveTokenVoters(denom: string, dao: Dao, services: Pick<TokenDaoServices, 'stakingRewardDenom'>): Promise<TokenDao> {
    if (dao.type !== 'DAO_TYPE_STAKE') return {status: 'admin-dao-other-voters', dao, reason: 'member-list'};

    const rewardIds = dao.electorate?.sr_ids ?? [];
    // A Denom Reward is keyed by the denom it stakes, so it needs no read.
    const denomReward = dao.electorate?.dr_denom ?? '';
    // The chain allows an empty electorate when the DAO has an outside admin: nobody votes there.
    if (rewardIds.length === 0 && denomReward === '') return {status: 'admin-dao-other-voters', dao, reason: 'no-sources'};
    if (denomReward !== '' && denomReward !== denom) return {status: 'admin-dao-other-voters', dao, reason: 'other-token'};

    const staked = await Promise.allSettled(rewardIds.map((id) => services.stakingRewardDenom(id)));
    // One source of another token settles it, whatever the unread ones stake.
    if (staked.some((s) => s.status === 'fulfilled' && s.value !== denom)) return {status: 'admin-dao-other-voters', dao, reason: 'other-token'};
    if (staked.some((s) => s.status === 'rejected')) return {status: 'unknown', dao, reason: 'sources-unread'};

    return {status: 'qualifies', dao};
}

/** The DAO of a token. Never throws and caches nothing: a failed read is `unknown`, never `none`. */
export async function resolveTokenDao(denom: string, services: TokenDaoServices = defaultTokenDaoServices): Promise<TokenDao> {
    // Only the tokenfactory gives a denom an admin.
    if (!isFactoryDenom(denom)) return {status: 'none', reason: 'not-factory'};

    let admin: string | undefined;
    try {
        admin = await services.denomAdmin(denom);
    } catch {
        admin = undefined;
    }
    if (admin === undefined) return {status: 'unknown', reason: 'admin-unread'};
    if (admin === '') return {status: 'none', reason: 'no-admin'};

    let dao: Dao | null;
    try {
        dao = await services.daoByAddress(admin);
    } catch (e) {
        return e instanceof DaoModuleNotSupportedError
            ? {status: 'none', reason: 'unsupported'}
            : {status: 'unknown', reason: 'dao-unread'};
    }
    if (!dao) return {status: 'none', reason: 'not-a-dao', admin};

    return resolveTokenVoters(denom, dao, services);
}
