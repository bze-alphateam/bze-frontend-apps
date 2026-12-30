import type {Dao} from '../../types/dao';
import {eventKind} from './dao-history';
import type {DaoPageScan} from './dao-page-scan';
import {ScanNotFoundError, ScanUnavailableError} from './dao-scan';
import type {ScanDaoEvent, ScanDaoEventList} from './dao-types';
import {snakeKeys} from './proposal-model';

// Whether a DAO's admin agreed to be its admin. Anyone can create a DAO that names any address as its admin, so
// `admin` alone does not make it the SubDAO of the DAO it names.

/** What the check reads of a DAO. */
export type AdministeredDao = Pick<Dao, 'id' | 'address' | 'admin' | 'admin_seq'>;

/**
 * Whether `parent` (a DAO's account) created `dao` or accepted to run it. False: nothing shows that it did. Null:
 * BZE Scan has not indexed the creation yet, so the proof may still come. Throws when Scan does not answer.
 */
export type SubDaoConsent = (dao: AdministeredDao, parent: string) => Promise<boolean | null>;

/** BZE Scan's side. */
export interface SubDaoConsentScan {
    /** The DAO's history with the message of each change. */
    history: DaoPageScan['history'];
    /** A proposal's messages; null when Scan does not know the proposal. */
    proposal(id: string): Promise<{msgs: unknown} | null>;
}

type Body = Record<string, unknown>;

const isObject = (v: unknown): v is Body => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (body: Body, ...keys: string[]) => keys.every((k) => k in body);

const HISTORY_ROWS = 20;
/** Far more levels than the chain runs. */
const MAX_DEPTH = 16;

const CREATE = '/bze.dao.MsgCreateDao';
const ADMIN_EXECUTE = '/bze.dao.MsgAdminExecute';
const SETTLE = '/bze.dao.MsgSettleProposal';
const EXEC = '/cosmos.authz.v1beta1.MsgExec';
/** A relayed packet can run messages for an account of another chain, which its body does not show. */
const RELAYED = '/ibc.core.channel.';

/** The type of a transaction's own message, which Scan stores without its `@type`: told by its fields. */
function topType(body: Body): string {
    if (has(body, 'creator', 'config')) return CREATE;
    if (has(body, 'admin', 'dao_id', 'msgs')) return ADMIN_EXECUTE;
    if (has(body, 'grantee', 'msgs')) return EXEC;
    if (has(body, 'sender', 'proposal_id')) return SETTLE;
    return '';
}

/** The chain stores addresses in lower case; a message may write them in capitals. */
const addressOf = (v: unknown): string => (typeof v === 'string' ? v.toLowerCase() : '');

/** Remembers what `read` answers by key; an answer that is not `final`, or a read that fails, is asked again. */
function remember<T>(read: (key: string) => Promise<T>, final: (answer: T) => boolean): (key: string) => Promise<T> {
    const known = new Map<string, Promise<T>>();
    return (key) => {
        const before = known.get(key);
        if (before) return before;
        const answer = read(key);
        known.set(key, answer);
        const forget = () => { known.delete(key); };
        answer.then((value) => { if (!final(value)) forget(); }, forget);
        return answer;
    };
}

/** The first event of the DAO's history, its creation; null while Scan does not have it. */
async function creationOf(scan: SubDaoConsentScan, id: string): Promise<ScanDaoEvent | null> {
    // newest first: the creation is the last row of the last page
    let answer: ScanDaoEventList;
    try {
        answer = await scan.history(id, {page: 1}, HISTORY_ROWS);
    } catch (e) {
        if (e instanceof ScanNotFoundError) return null;
        throw e;
    }
    if (typeof answer.total !== 'number') throw new ScanUnavailableError('BZE Scan does not number the pages of a history');
    if (answer.total > HISTORY_ROWS) answer = await scan.history(id, {page: Math.ceil(answer.total / HISTORY_ROWS)}, HISTORY_ROWS);
    const first = answer.items[answer.items.length - 1];
    if (!first || eventKind(first.type) !== 'EventDaoCreated') return null;
    if (!('message' in first)) throw new ScanUnavailableError('BZE Scan does not say which message made a change');
    return first;
}

/**
 * What a message shows of the creates it runs: all of them, not all (`hides`), or not yet, as Scan does not have the
 * messages of a proposal it settles (`unread`).
 */
type Reading = 'whole' | 'hides' | 'unread';

/**
 * The check over BZE Scan.
 *
 * Accepted: read from the chain's own record. After the creation a DAO's admin only changes when it hands itself to
 * its voters or when the nominee signs the acceptance, and each change stamps `admin_seq`: an admin other than the
 * DAO itself with a stamp has accepted.
 *
 * Created: the chain does not keep the creator. The message behind the creation event does: the create message
 * itself, or the ones an admin execute, an authz exec or a settled proposal ran. Scan's own `creator` is only filled
 * for a create message sent directly, which a DAO never does. When one transaction message ran several create
 * messages that name `parent`, every one of them must be the parent's: which one made this DAO is not told.
 *
 * Scan stores the messages of a proposal submitted inside another message only once it reads the proposal from the
 * chain, which may never happen. Without them nothing shows who created the DAO. Anybody can cause that for a DAO of
 * theirs, so it is an answer about that DAO, never an error: one failed check fails the whole list.
 *
 * A creation never changes, so what is proven or refuted is read once; what Scan does not have yet is asked again.
 */
export function createSubDaoConsent(scan: SubDaoConsentScan): SubDaoConsent {
    const proposalMsgs = remember(async (id) => {
        const msgs = (await scan.proposal(id))?.msgs ?? null;
        if (msgs !== null && !Array.isArray(msgs)) throw new ScanUnavailableError(`BZE Scan answered proposal ${id} with an unexpected body`);
        return msgs as unknown[] | null;
    }, (msgs) => msgs !== null);

    /** Adds the create messages `value` runs to `found`. */
    const collect = async (value: unknown, found: Body[], depth = 0): Promise<Reading> => {
        if (!isObject(value)) return 'whole';
        if (depth > MAX_DEPTH) return 'hides';
        const body = snakeKeys(value);
        const own = value['@type'];
        const type = typeof own === 'string' ? own : depth === 0 ? topType(body) : '';
        if (type.startsWith(RELAYED)) return 'hides';
        if (type === CREATE) found.push(body);
        const inner = type === SETTLE ? await proposalMsgs(String(body.proposal_id))
            : (type === ADMIN_EXECUTE || type === EXEC) && Array.isArray(body.msgs) ? body.msgs : [];
        if (inner === null) return 'unread';
        for (const msg of inner) {
            const reading = await collect(msg, found, depth + 1);
            if (reading !== 'whole') return reading;
        }
        return 'whole';
    };

    const createdBy = remember(async (key): Promise<{created: boolean | null; final: boolean}> => {
        const [id, parent] = key.split('/');
        const creation = await creationOf(scan, id);
        if (!creation) return {created: null, final: false};
        const found: Body[] = [];
        const reading = await collect(creation.message, found);
        const creators = found.filter((msg) => addressOf(msg.admin) === parent).map((msg) => addressOf(msg.creator));
        return {
            created: reading === 'whole' && creators.length > 0 && creators.every((creator) => creator === parent),
            final: reading !== 'unread',
        };
    }, (answer) => answer.final);

    return async (dao, parent) => {
        if (!parent || dao.admin !== parent || dao.address === parent) return false;
        if (/^\d*[1-9]\d*$/.test(String(dao.admin_seq))) return true;
        return (await createdBy(`${dao.id}/${parent}`)).created;
    };
}

/** How many DAOs are checked at a time. */
const AT_ONCE = 5;

/**
 * The DAOs of `daos` that `parent` is known to have created or accepted, in their order. One without proof, or not
 * indexed yet, is left out alone; throws when a check fails.
 */
export async function consentedOnly<T extends AdministeredDao>(daos: readonly T[], parent: string, consent: SubDaoConsent): Promise<T[]> {
    const kept: T[] = [];
    for (let i = 0; i < daos.length; i += AT_ONCE) {
        const batch = daos.slice(i, i + AT_ONCE);
        const answers = await Promise.all(batch.map((dao) => consent(dao, parent)));
        kept.push(...batch.filter((_, n) => answers[n] === true));
    }
    return kept;
}

export interface LineageServices {
    /** The DAO that owns an account; null when it is no DAO's. */
    getDaoByAddress(address: string): Promise<AdministeredDao | null>;
    consent: SubDaoConsent;
}

/**
 * Whether every DAO of `lineage` (the accounts from a DAO up to the one at the top, both included) was created or
 * accepted by the next one. One that was not settles it; otherwise throws when a check fails or a creation is not
 * indexed yet.
 */
export async function lineageConsented(lineage: readonly string[], {getDaoByAddress, consent}: LineageServices): Promise<boolean> {
    const links = await Promise.allSettled(lineage.slice(0, -1).map(async (address, i) => {
        const dao = await getDaoByAddress(address);
        return dao ? consent(dao, lineage[i + 1]) : false;
    }));
    if (links.some((link) => link.status === 'fulfilled' && link.value === false)) return false;
    const failed = links.find((link) => link.status === 'rejected');
    if (failed) throw failed.reason;
    if (links.some((link) => link.status === 'fulfilled' && link.value === null)) throw new ScanUnavailableError('BZE Scan has not indexed the creation yet');
    return true;
}
