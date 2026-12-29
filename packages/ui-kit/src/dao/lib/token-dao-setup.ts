import type {EncodeObject} from '@bze/bzejs/types';
import {MsgChangeAdmin} from '@bze/bzejs/bze/tokenfactory/tx';
import {daoDenomRewardSource, daoStakingRewardSource} from '../../query/dao';
import type {TxLanding} from '../../query/dao_sources';
import type {Dao, DaoParams} from '../../types/dao';
import type {DaoStakeSource} from '../../utils/dao/create-sources';
import {readDaoCreated, type FetchTxEvents} from '../../utils/dao/created';
import {resolveTokenVoters} from '../../utils/dao/token-dao';
import {ScanUnavailableError, SOURCES_PER_REQUEST, type DaoScanClient} from './dao-scan';
import type {ScanDaoDetail, ScanDaoList} from './dao-types';

// A token gets its DAO in two transactions: its admin creates a self-owned DAO its stakers vote in, then makes that
// DAO the token's admin. In between the DAO exists but nothing on chain ties it to the token, so it has to be found.

/** What setting a token's DAO up reads, injected. Every read throws when it fails. */
export interface TokenDaoSetupDeps {
    getParams: () => Promise<DaoParams>;
    /** Every staking source of the chain. */
    getSources: () => Promise<DaoStakeSource[]>;
    getDao: (id: string) => Promise<Dao | null>;
    /** The tokenfactory admin of a denom: '' when renounced, undefined when it could not be read. */
    denomAdmin: (denom: string) => Promise<string | undefined>;
    /** The denom a staking reward stakes. */
    stakingRewardDenom: (rewardId: string) => Promise<string>;
    scan: DaoScanClient;
    /** BZE Scan's record of a DAO: the chain does not say who created it. */
    daoDetail: (id: string) => Promise<Pick<ScanDaoDetail, 'creator'> | null>;
    landing: (txHash: string) => Promise<TxLanding>;
    events: FetchTxEvents;
}

export interface TokenDaoSetup {
    params: DaoParams;
    /** The sources that stake the token, whether or not a DAO can vote with them. */
    sources: DaoStakeSource[];
    /** The DAO this wallet created for the token and has not handed the token to yet. */
    unfinished: Dao | null;
    /** The remembered transaction is not on chain yet: a DAO may still come out of it. */
    pendingHash: string | null;
    /** The remembered transaction, when the chain refused it. */
    refusedHash: string | null;
}

/** Where a wallet's create transaction, and its hand-over, are remembered for a token (`savePendingAt`). */
export const tokenDaoTxKey = (denom: string, wallet: string): string => `bze-dao:token-dao:${denom}:${wallet}:create`;
export const tokenHandOverKey = (denom: string, wallet: string): string => `bze-dao:token-dao:${denom}:${wallet}:hand-over`;

/** Whether the DAO can become the token's DAO: nobody else controls it and its voters are the token's stakers. Throws when a source could not be read. */
async function canRunToken(denom: string, dao: Dao, deps: Pick<TokenDaoSetupDeps, 'stakingRewardDenom'>): Promise<boolean> {
    if (dao.admin !== dao.address) return false;
    const {status} = await resolveTokenVoters(denom, dao, deps);
    if (status === 'unknown') throw new Error(`the voters of DAO ${dao.id} could not be read`);
    return status === 'qualifies';
}

/** The newest DAO `creator` made that can run the token, by BZE Scan's lists and records, checked on chain. */
async function findCreatedDao(denom: string, creator: string, sources: readonly DaoStakeSource[], deps: TokenDaoSetupDeps): Promise<Dao | null> {
    if (sources.length === 0) return null;
    // A Scan without the filters answers every DAO: no answer to this question.
    if (await deps.scan.filtersSupported() !== 'yes') throw new ScanUnavailableError('BZE Scan cannot list DAOs by their voters');

    const names = sources.map((source) => (source.kind === 'dr' ? daoDenomRewardSource(source.id) : daoStakingRewardSource(source.id)));
    const ids = new Set<number>();
    for (let at = 0; at < names.length; at += SOURCES_PER_REQUEST) {
        let cursor: string | null = null;
        do {
            const page: ScanDaoList = await deps.scan.listDaos({type: 'stake', sources: names.slice(at, at + SOURCES_PER_REQUEST), limit: 100, cursor});
            if (!page.supported) throw new ScanUnavailableError('BZE Scan has no DAOs yet');
            for (const item of page.items) if (item.self_governed) ids.add(item.id);
            cursor = page.next_cursor;
        } while (cursor);
    }

    for (const id of [...ids].sort((a, b) => b - a)) {
        if ((await deps.daoDetail(String(id)))?.creator !== creator) continue;
        const dao = await deps.getDao(String(id));
        if (dao && await canRunToken(denom, dao, deps)) return dao;
    }
    return null;
}

/**
 * Where the token's admin stands with its DAO. A DAO already created is found by the create transaction this browser
 * remembers (`sentHash`), else by BZE Scan. Throws when that cannot be told: the creation fee is spent for good, so
 * "could not look" must never read as "none yet".
 */
export async function loadTokenDaoSetup(
    {denom, creator, sentHash}: {denom: string; creator: string; sentHash: string | null},
    deps: TokenDaoSetupDeps,
): Promise<TokenDaoSetup> {
    const [params, all, landing] = await Promise.all([deps.getParams(), deps.getSources(), sentHash ? deps.landing(sentHash) : null]);
    const sources = all.filter((source) => source.stakingDenom === denom);
    const base: TokenDaoSetup = {params, sources, unfinished: null, pendingHash: null, refusedHash: landing === 'failed' ? sentHash : null};

    let unread = false;
    if (sentHash && landing === 'landed') {
        const created = await readDaoCreated({txhash: sentHash}, deps.events);
        const dao = created && await deps.getDao(created.id);
        if (dao && await canRunToken(denom, dao, deps)) return {...base, unfinished: dao};
        unread = !dao;
    }

    const pendingHash = landing === 'notfound' ? sentHash : null;
    let found: Dao | null;
    try {
        found = await findCreatedDao(denom, creator, sources, deps);
    } catch (e) {
        if (pendingHash) return {...base, pendingHash};
        throw e;
    }
    if (!found && unread) throw new Error('the new DAO could not be read');
    return {...base, unfinished: found, pendingHash: found ? null : pendingHash};
}

/**
 * - `not-admin`: the wallet is not the token's admin any more;
 * - `exists`: a DAO for the token is there or on its way;
 * - `unread`: one of the two could not be told.
 */
export type TokenDaoCreateBlocker = 'not-admin' | 'exists' | 'unread';

/**
 * Why the token's DAO must not be created now, read from the chain right before signing; null when it can be. The form
 * may have been open for a while: another tab may have created the DAO, or the token may have a new admin.
 * `sentHash` reads the remembered transaction, which another tab can write at any time.
 */
export async function tokenDaoCreateBlocker(
    {denom, wallet, sentHash}: {denom: string; wallet: string; sentHash: () => string | null},
    deps: TokenDaoSetupDeps,
): Promise<TokenDaoCreateBlocker | null> {
    const before = sentHash();
    const [admin, setup] = await Promise.all([
        deps.denomAdmin(denom).catch(() => undefined),
        loadTokenDaoSetup({denom, creator: wallet, sentHash: before}, deps).catch(() => undefined),
    ]);
    if (admin !== undefined && admin !== wallet) return 'not-admin';
    if (admin === undefined || !setup) return 'unread';
    const now = sentHash();
    return setup.unfinished || setup.pendingHash || (now && now !== before) ? 'exists' : null;
}

/**
 * The account to make the token's admin, read from the chain right before signing, or why not: handing a token to
 * the wrong account cannot be undone.
 */
export async function handOverTarget(
    {denom, wallet, daoId}: {denom: string; wallet: string; daoId: string},
    deps: Pick<TokenDaoSetupDeps, 'denomAdmin' | 'getDao' | 'stakingRewardDenom'>,
): Promise<{address: string} | {error: string}> {
    let ready = false;
    let dao: Dao | null;
    let admin: string | undefined;
    try {
        [admin, dao] = await Promise.all([deps.denomAdmin(denom), deps.getDao(daoId)]);
        ready = !!dao && await canRunToken(denom, dao, deps);
    } catch {
        return {error: 'The DAO could not be checked. Try again in a moment.'};
    }
    if (admin === undefined) return {error: "The token's admin could not be read. Try again in a moment."};
    if (admin !== wallet) return {error: "This wallet is no longer the token's admin."};
    if (!dao || !ready) return {error: "This DAO is not run by the token's stakers any more."};
    return {address: dao.address};
}

/** The message that makes `newAdmin` the token's admin. It takes effect at once: the chain asks nobody to accept. */
export const buildChangeTokenAdminMsg = (p: {creator: string; denom: string; newAdmin: string}): EncodeObject =>
    ({typeUrl: '/bze.tokenfactory.MsgChangeAdmin', value: MsgChangeAdmin.fromPartial(p)});
