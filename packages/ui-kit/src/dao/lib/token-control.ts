import type {Dao, DaoControllerResponse} from '../../types/dao';
import type {GranterGrant} from '../../query/authz';
import {DaoModuleNotSupportedError} from '../../query/dao';
import {daoYesNeededRegular} from '../../utils/dao/tally';
import {truncateAddress} from '../../utils/address';
import type {KnownDao} from './dao-control';

// Who can change a factory token (BFE-106). A token with an admin is classified by what one address
// can do with it: a wallet admin, or a DAO admin with one address able to act for it (an account at the
// end of its admin chain, a loop or the depth cap, a pending handover to an account, a grant of a
// token message, a member list where one vote passes, or stakers of a token one account can still
// mint). Only then "needs a DAO vote". A failed or slow read never gives the vote line.

/** The token messages a denom's admin can send while minting is on (x/tokenfactory). */
export const TOKEN_ADMIN_MSG_TYPES: readonly string[] = [
    '/bze.tokenfactory.MsgMint',
    '/bze.tokenfactory.MsgBurn',
    '/bze.tokenfactory.MsgChangeAdmin',
    '/bze.tokenfactory.MsgSetDenomMetadata',
    '/bze.tokenfactory.MsgSetDenomBranding',
    '/bze.tokenfactory.MsgSetDenomConfig',
    '/bze.tokenfactory.MsgDisableMinting',
];

/** The two that need minting to be on: the chain refuses them once it is off. */
const MINT_ONLY_TYPES: ReadonlySet<string> = new Set(['/bze.tokenfactory.MsgMint', '/bze.tokenfactory.MsgDisableMinting']);

/** The messages the admin of a token can still send, with minting on or off. */
export const tokenAdminMsgTypes = (mintable: boolean): string[] =>
    TOKEN_ADMIN_MSG_TYPES.filter((t) => mintable || !MINT_ONLY_TYPES.has(t));

/** The chain reads of the check. Each throws when it fails; none may answer from a long cache. */
export interface TokenControlChain {
    /** The denom's admin ('' renounced) and minting flag; undefined when the read failed. */
    authority(denom: string): Promise<{admin: string; mintable: boolean} | undefined>;
    /** The DAO that owns an account; null when the address is no DAO's. A 501 (no x/dao) also reads as no DAO. */
    daoByAddress(address: string): Promise<Dao | null>;
    /** The walk of a DAO's admin chain; null for an unknown DAO. */
    controller(daoId: string): Promise<DaoControllerResponse | null>;
    /** Every grant the account gave, to the last page; throws rather than answer a part. */
    granterGrants(granter: string): Promise<GranterGrant[]>;
    /** The denom a staking reward stakes. */
    stakingDenom(rewardId: string): Promise<string>;
}

export interface TokenControlOptions {
    /** A read slower than this counts as failed. */
    timeoutMs?: number;
}

/** Past this, a read counts as failed. */
export const TOKEN_CONTROL_TIMEOUT_MS = 10_000;
/** At most this many DAOs are checked for one token (its chain, nominees and DAO grantees); more reads as unknown. */
export const TOKEN_CONTROL_MAX_DAOS = 32;

/** A fixed member list on the chain, and the yes votes a proposal needs there. */
export interface MemberListDao {
    dao: KnownDao;
    members: number;
    /** The least yes votes that pass a proposal when nobody votes no; null when no vote can pass one. */
    needed: number | null;
}

/** Why one address can act without a vote. `dao` is the DAO it concerns. */
export type OneAddressReason =
    /** The admin chain ends at an account: `dao` is the last DAO, whose admin `account` is. */
    | {kind: 'admin-account'; dao: KnownDao; account: string}
    /** The admins form a loop instead of ending at a DAO that owns itself. */
    | {kind: 'admin-loop'; dao: KnownDao}
    /** The admin chain is longer than the chain's walk follows. */
    | {kind: 'admin-cap'; dao: KnownDao}
    /** A handover of `dao` to an account is pending. */
    | {kind: 'pending-account'; dao: KnownDao; account: string}
    /** `dao` let `grantee` send a token message for it. */
    | {kind: 'grant'; dao: KnownDao; grantee: string; msgTypeUrl: string}
    /** One member's vote alone passes a proposal of `dao`. */
    | {kind: 'one-member'; dao: KnownDao; members: number}
    /** `dao` is voted by the stakers of `denom`, which the account `admin` can still mint. */
    | {kind: 'mintable-stake'; dao: KnownDao; denom: string; admin: string};

/** The verdict on a DAO as the admin of a token. */
export type DaoAdminControl =
    /** No single address can act for it: every DAO on its chain is voted by stakers. */
    | {kind: 'vote'; dao: KnownDao; chain: KnownDao[]}
    /** No single address, but a fixed member list votes somewhere on the chain. */
    | {kind: 'member-list'; dao: KnownDao; chain: KnownDao[]; lists: MemberListDao[]}
    | {kind: 'one-address'; dao: KnownDao; reason: OneAddressReason}
    /** A read failed or was too slow. */
    | {kind: 'unknown'; dao: KnownDao};

/** Who can change a token. */
export type TokenControl =
    | {kind: 'none'; mintable: false}
    | {kind: 'wallet'; admin: string; mintable: boolean}
    | (DaoAdminControl & {admin: string; mintable: boolean})
    /** Without `dao` the admin itself could not be read or told apart from a wallet. */
    | {kind: 'unknown'; admin?: string; mintable?: boolean; dao?: KnownDao};

const known = (dao: Pick<Dao, 'id' | 'name'>): KnownDao => ({id: dao.id, name: dao.name});

/** Thrown inside the check when a read failed, to stop what depends on it. */
class ReadFailed extends Error {}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new ReadFailed('too slow')), ms);
        promise.then(
            (v) => { clearTimeout(timer); resolve(v); },
            (e) => { clearTimeout(timer); reject(e); },
        );
    });
}

interface Run {
    chain: TokenControlChain;
    timeoutMs: number;
    /** The DAO the check started from. */
    root: string;
    /** That DAO and the DAOs above it, once its walk was read. */
    adminChain: KnownDao[] | null;
    types: ReadonlySet<string>;
    visited: Set<string>;
    reasons: OneAddressReason[];
    lists: MemberListDao[];
    failed: boolean;
    daoOf: Map<string, Promise<Dao | null>>;
}

async function read<T>(run: Run, p: () => Promise<T>): Promise<T> {
    try {
        return await withDeadline(p(), run.timeoutMs);
    } catch {
        throw new ReadFailed('read failed');
    }
}

/** The DAO of an address, read once per check. A node without x/dao has no DAOs. */
function daoByAddress(run: Run, address: string): Promise<Dao | null> {
    let pending = run.daoOf.get(address);
    if (!pending) {
        pending = read(run, () => run.chain.daoByAddress(address).catch((e) => {
            if (e instanceof DaoModuleNotSupportedError) return null;
            throw e;
        }));
        run.daoOf.set(address, pending);
    }
    return pending;
}

/** Runs one part of the check: a failed read marks the whole check failed, but the other parts go on. */
async function part(run: Run, work: () => Promise<void>): Promise<void> {
    try {
        await work();
    } catch {
        run.failed = true;
    }
}

/** The checks on one DAO's own record: pending handover, grants, a member list, its staked tokens. */
async function checkRecord(run: Run, dao: Dao): Promise<void> {
    const self = known(dao);
    await Promise.all([
        part(run, async () => {
            if (!dao.pending_admin) return;
            const nominee = await daoByAddress(run, dao.pending_admin);
            if (nominee) await checkChain(run, nominee);
            else run.reasons.push({kind: 'pending-account', dao: self, account: dao.pending_admin});
        }),
        part(run, async () => {
            const grants = await read(run, () => run.chain.granterGrants(dao.address));
            const touching = grants.filter((g) => g.msgTypeUrl !== null && run.types.has(g.msgTypeUrl));
            await Promise.all(touching.map((g) => part(run, async () => {
                // a DAO grantee acts by its own vote: its chain is checked like this one
                const granteeDao = await daoByAddress(run, g.grantee);
                if (granteeDao) await checkChain(run, granteeDao);
                else run.reasons.push({kind: 'grant', dao: self, grantee: g.grantee, msgTypeUrl: g.msgTypeUrl as string});
            })));
        }),
        part(run, async () => {
            if (dao.type === 'DAO_TYPE_STATIC_LIST') {
                const members = dao.members.length;
                const needed = daoYesNeededRegular({denominator: members, yes: 0, no: 0, abstain: 0}, dao.config.min_quorum, dao.config.threshold);
                if (needed !== null && needed <= BigInt(1)) run.reasons.push({kind: 'one-member', dao: self, members});
                else run.lists.push({dao: self, members, needed: needed === null ? null : Number(needed)});
                return;
            }
            // a voting kind this app does not know could let anyone act: never read as a vote
            if (dao.type !== 'DAO_TYPE_STAKE') throw new ReadFailed(`DAO ${dao.id} votes in an unknown way: ${dao.type}`);
            const electorate = dao.electorate;
            const denoms = new Set<string>(electorate?.dr_denom ? [electorate.dr_denom] : []);
            const srDenoms = await Promise.all((electorate?.sr_ids ?? []).map((id) => read(run, () => run.chain.stakingDenom(id))));
            srDenoms.forEach((d) => denoms.add(d));
            await Promise.all([...denoms].filter((d) => d.startsWith('factory/')).map((denom) => part(run, async () => {
                const authority = await read(run, () => run.chain.authority(denom));
                if (!authority) throw new ReadFailed(`the admin of ${denom} could not be read`);
                if (!authority.admin || !authority.mintable) return;
                // a DAO admin of the staked token passes: no further recursion
                if (await daoByAddress(run, authority.admin)) return;
                run.reasons.push({kind: 'mintable-stake', dao: self, denom, admin: authority.admin});
            })));
        }),
    ]);
}

/** A DAO and every DAO above it through `admin`, with the checks on each record. */
async function checkChain(run: Run, start: Dao): Promise<void> {
    if (run.visited.has(start.address)) return;
    if (run.visited.size >= TOKEN_CONTROL_MAX_DAOS) throw new ReadFailed('too many DAOs to check');
    run.visited.add(start.address);

    await Promise.all([
        checkRecord(run, start),
        part(run, async () => {
            const controller = await read(run, () => run.chain.controller(start.id));
            // no walk is no answer: never read as a DAO without an outside admin
            if (!controller) throw new ReadFailed(`the admin chain of DAO ${start.id} could not be read`);
            const above = await Promise.all(controller.path.slice(1).map(async (address) => {
                const dao = await daoByAddress(run, address);
                if (!dao) throw new ReadFailed(`${address} on the admin chain is no DAO`);
                return dao;
            }));
            const records = [start, ...above];
            if (start.address === run.root) run.adminChain = records.map(known);
            const last = records[records.length - 1];
            // decided by the chain's walk, not by the record: only SELF_OWNED ends at a vote
            switch (controller.end_reason) {
                case 'SELF_OWNED':
                    break;
                case 'ACCOUNT':
                    run.reasons.push({kind: 'admin-account', dao: known(last), account: controller.controller});
                    break;
                case 'CYCLE':
                    run.reasons.push({kind: 'admin-loop', dao: known(start)});
                    break;
                case 'DEPTH_CAP':
                    run.reasons.push({kind: 'admin-cap', dao: known(start)});
                    break;
                default:
                    throw new ReadFailed(`the admin chain of DAO ${start.id} ended for an unknown reason`);
            }
            await Promise.all(above.map((dao) => part(run, async () => {
                if (run.visited.has(dao.address)) return;
                if (run.visited.size >= TOKEN_CONTROL_MAX_DAOS) throw new ReadFailed('too many DAOs to check');
                run.visited.add(dao.address);
                await checkRecord(run, dao);
            })));
        }),
    ]);
}

function newRun(root: string, mintable: boolean, chain: TokenControlChain, options: TokenControlOptions): Run {
    return {
        chain,
        timeoutMs: options.timeoutMs ?? TOKEN_CONTROL_TIMEOUT_MS,
        root,
        adminChain: null,
        types: new Set(tokenAdminMsgTypes(mintable)),
        visited: new Set(),
        reasons: [],
        lists: [],
        failed: false,
        daoOf: new Map(),
    };
}

/** The verdict once `dao` is a record read in this check. */
async function verdict(run: Run, dao: Dao): Promise<DaoAdminControl> {
    await part(run, () => checkChain(run, dao));
    const self = known(dao);
    if (run.reasons.length > 0) return {kind: 'one-address', dao: self, reason: run.reasons[0]};
    if (run.failed || run.adminChain === null) return {kind: 'unknown', dao: self};
    const order = run.adminChain;
    if (run.lists.length > 0) return {kind: 'member-list', dao: self, chain: order, lists: run.lists};
    return {kind: 'vote', dao: self, chain: order};
}

/**
 * Whether one address can make `dao`, as the admin of a token (`mintable` or not), act without a vote.
 * The DAO is read again first: the record passed in may be an old copy. A reason found wins over a
 * failed read; a failed read wins over the member-list note and the vote line.
 */
export async function classifyDaoAdmin(dao: Pick<Dao, 'id' | 'name' | 'address'>, mintable: boolean, chain: TokenControlChain, options: TokenControlOptions = {}): Promise<DaoAdminControl> {
    const run = newRun(dao.address, mintable, chain, options);
    let fresh: Dao | null;
    try {
        fresh = await daoByAddress(run, dao.address);
    } catch {
        fresh = null;
    }
    if (!fresh) return {kind: 'unknown', dao: known(dao)};
    return verdict(run, fresh);
}

/** Who can change the token `denom`: its admin read fresh, then the DAO check when the admin is a DAO. */
export async function classifyTokenControl(denom: string, chain: TokenControlChain, options: TokenControlOptions = {}): Promise<TokenControl> {
    const timeoutMs = options.timeoutMs ?? TOKEN_CONTROL_TIMEOUT_MS;
    let authority: {admin: string; mintable: boolean} | undefined;
    try {
        authority = await withDeadline(chain.authority(denom), timeoutMs);
    } catch {
        authority = undefined;
    }
    if (!authority) return {kind: 'unknown'};
    const {admin, mintable} = authority;
    if (admin === '') return {kind: 'none', mintable: false};

    let dao: Dao | null;
    try {
        dao = await withDeadline(chain.daoByAddress(admin), timeoutMs);
    } catch (e) {
        if (!(e instanceof DaoModuleNotSupportedError)) return {kind: 'unknown', admin, mintable};
        dao = null;
    }
    if (!dao) return {kind: 'wallet', admin, mintable};
    // the record was just read: no second read of it
    return {...(await verdict(newRun(dao.address, mintable, chain, {timeoutMs}), dao)), admin, mintable};
}

// --- words ---------------------------------------------------------------------------------------

export type TokenControlTone = 'success' | 'warning' | 'info';

/** The notice for a token: tone, title and body, plus the one line a tooltip or a list shows. */
export interface TokenControlText {
    tone: TokenControlTone;
    title: string;
    body: string;
    line: string;
}

const ACTS: Record<string, string> = {
    '/bze.tokenfactory.MsgMint': 'mint the token',
    '/bze.tokenfactory.MsgBurn': "burn the DAO's own coins of the token",
    '/bze.tokenfactory.MsgChangeAdmin': "change the token's admin",
    '/bze.tokenfactory.MsgSetDenomMetadata': "change the token's details",
    '/bze.tokenfactory.MsgSetDenomBranding': "change the token's brand kit",
    '/bze.tokenfactory.MsgSetDenomConfig': "change the token's fees",
    '/bze.tokenfactory.MsgDisableMinting': 'turn minting off',
};

const daoName = (dao: KnownDao) => `DAO ${dao.name}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Why one address can act, as a clause ("DAO X has an admin account, bze1…, that…"). */
export function oneAddressReasonText(reason: OneAddressReason, tickerOf: (denom: string) => string | undefined = () => undefined): string {
    switch (reason.kind) {
        case 'admin-account':
            return `${daoName(reason.dao)} has an admin account, ${truncateAddress(reason.account)}, that can act for it without a vote`;
        case 'admin-loop':
            return `the admins of ${daoName(reason.dao)} form a loop instead of ending at a DAO that owns itself`;
        case 'admin-cap':
            return `the admin chain of ${daoName(reason.dao)} is too long to follow to its end`;
        case 'pending-account':
            return `a handover of ${daoName(reason.dao)} to the account ${truncateAddress(reason.account)} is pending`;
        case 'grant':
            return `${daoName(reason.dao)} allowed ${truncateAddress(reason.grantee)} to ${ACTS[reason.msgTypeUrl] ?? 'act on the token'} for it`;
        case 'one-member':
            return reason.members === 1
                ? `${daoName(reason.dao)} has a single member`
                : `${daoName(reason.dao)} is voted by ${reason.members} members and one member's vote alone passes a proposal`;
        case 'mintable-stake':
            return `${daoName(reason.dao)} is voted by the stakers of ${tickerOf(reason.denom) ?? reason.denom}, which the account ${truncateAddress(reason.admin)} can still mint`;
    }
}

/** What a token's admin can do, as a verb phrase. */
const powers = (mintable: boolean, ticker: string) => mintable
    ? `mint new ${ticker}, change its fees and details, or hand the admin role to someone else`
    : "change the token's fees (transfer fee and network fee surcharge) and details, or hand the admin role to someone else";

/** "DAO A, run by DAO C": the admin and the self-owned DAO at the top of its chain. */
const runBy = (dao: KnownDao, chain: KnownDao[]) => {
    const top = chain.length > 1 ? chain[chain.length - 1] : undefined;
    return top && top.id !== dao.id ? `${daoName(dao)}, run by ${daoName(top)}` : daoName(dao);
};

const listText = (l: MemberListDao) => l.needed === null
    ? `${daoName(l.dao)} is voted by a fixed list of ${l.members} members, and no vote of theirs can pass a proposal`
    : `${daoName(l.dao)} is voted by a fixed list of ${l.members} members: a proposal needs the votes of at least ${l.needed} of them`;

/** The words for a token's control. `ticker` names the token; `tickerOf` names a staked token of a stake DAO. */
export function tokenControlText(control: TokenControl, ticker = 'the token', tickerOf?: (denom: string) => string | undefined): TokenControlText {
    switch (control.kind) {
        case 'none':
            return {
                tone: 'success',
                title: 'Decentralized Supply',
                body: 'Ownership has been renounced. No new tokens can ever be minted, so the supply can never increase.',
                line: 'Admin renounced: nobody can change this token.',
            };
        case 'wallet':
            return control.mintable
                ? {
                    tone: 'warning',
                    title: 'Centralized Supply Control',
                    body: `This token has an admin who can mint new tokens at any time, increasing the total supply. The admin can also change its fees and details, and hand the admin role to someone else.`,
                    line: `One address can mint ${ticker} and change it.`,
                }
                : {
                    tone: 'warning',
                    title: 'Minting is off, but one address can change this token',
                    body: 'Minting has been turned off for good, so the supply can never increase. The admin, a single address, can still change the token\'s fees (transfer fee and network fee surcharge), edit its name, logo and brand kit, and hand the admin role to someone else.',
                    line: "Minting is off; one address can still change the token's fees and details.",
                };
        case 'one-address': {
            const reason = oneAddressReasonText(control.reason, tickerOf);
            return {
                tone: 'warning',
                title: control.mintable ? 'One address can mint without a vote' : 'One address can change this token without a vote',
                body: `The admin is ${daoName(control.dao)}, but ${reason}, so a single address can act on this token without a vote. As the admin, the DAO can ${powers(control.mintable, ticker)}.`,
                line: `${capital(reason)}.`,
            };
        }
        case 'member-list':
            return {
                tone: 'info',
                title: 'Changes need a vote of a fixed member list',
                body: `${control.mintable ? '' : 'Minting has been turned off for good. '}The admin is ${runBy(control.dao, control.chain)}. ${control.lists.map((l) => `${capital(listText(l))}.`).join(' ')} No single address can ${powers(control.mintable, ticker)} without that vote, but the app can't tell how many people are behind those wallets.`,
                line: `Changes need a vote of a fixed list of ${control.lists[0].members} members.`,
            };
        case 'vote':
            return control.mintable
                ? {
                    tone: 'info',
                    title: 'Supply changes need a DAO vote',
                    body: `The admin is ${runBy(control.dao, control.chain)}. No single address can ${powers(true, ticker)} without a vote of the DAO's stakers.`,
                    line: 'No single address can change this token without a DAO vote.',
                }
                : {
                    tone: 'info',
                    title: 'Changes need a DAO vote',
                    body: `Minting has been turned off for good. The admin is ${runBy(control.dao, control.chain)}: no single address can ${powers(false, ticker)} without a vote of the DAO's stakers.`,
                    line: 'No single address can change this token without a DAO vote.',
                };
        case 'unknown':
            return control.dao
                ? {
                    tone: 'info',
                    title: `Could not check who controls ${daoName(control.dao)}`,
                    body: `The admin is ${daoName(control.dao)}. The app could not check whether a single address can act for it, so it makes no claim either way.`,
                    line: `Could not check who controls ${daoName(control.dao)}.`,
                }
                : control.admin
                    ? {
                        tone: 'info',
                        title: 'Could not check who controls this token',
                        body: `The admin is ${truncateAddress(control.admin)}. The app could not check whether this address is a DAO, so it makes no claim either way.`,
                        line: `Could not check whether the admin, ${truncateAddress(control.admin)}, is a DAO.`,
                    }
                    : {
                        tone: 'info',
                        title: 'Could not check who controls this token',
                        body: 'The app could not read who the admin of this token is, so it makes no claim either way.',
                        line: 'Could not check who controls this token.',
                    };
    }
}
