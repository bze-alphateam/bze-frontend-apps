import type {Dao, DaoCoin} from '../../../types/dao';
import {ScanUnavailableError, type ScanGetter} from '../dao-scan';
import {loadAdminTokens, loadTokenAuthorities, type AdminToken, type TokenAdminChain, type TokenAuthorities, type TokenAuthority} from '../dao-tokens';
import type {ElectorateOption, IncomingNomination, SubDao} from '../actions/types';
import {consentedOnly, type SubDaoConsent} from '../sub-dao-consent';
import {isNominationStale, type NominationChain, type NominationDaoRef} from '../admin/nomination';

/** The chain reads that tell the composer how this DAO relates to others. Injected, so the loader needs no network. */
export interface RelationChain {
    /** One DAO; null only for the chain's "not found". Every other failure throws. */
    getDao(id: string): Promise<Dao | null>;
    /** One page of the DAOs an address administers (a self-owned DAO is listed under its own address). */
    getDaosByAdmin(admin: string, pageKey: string | null): Promise<{items: Dao[]; nextKey: string | null}>;
    getBalances(address: string): Promise<DaoCoin[]>;
    /** Every staking source with what the account has staked in it. */
    getStakeOptions(address: string): Promise<ElectorateOption[]>;
}

/** BZE Scan's side: which DAOs say they nominated an account. Throws `ScanUnavailableError` when Scan does not answer. */
export interface RelationScan {
    /** At most `NOMINATION_LIMIT` ids; a full answer means there may be more. */
    daosNominating(address: string): Promise<{id: string}[]>;
}

export interface RelationDeps {
    chain: RelationChain;
    scan: RelationScan;
    /** Who administers the chain's factory tokens; left out, the relations carry no tokens. */
    tokens?: TokenAdminChain;
    /** The remembered list of who administers what; left out, `tokens` is asked every time. */
    authorities?: TokenAuthorities;
    /** Keeps only the sub-DAOs this DAO created or accepted; left out, every DAO that names it as its admin is one. */
    consent?: SubDaoConsent;
}

/**
 * A DAO that nominated this DAO, and whether accepting would be refused as stale (error 1135): `stale` is set
 * only when the check was asked for and found it stale. A check that could not be done leaves it unset, so the
 * acceptance stays offered and the chain's own refusal covers it.
 */
export interface CheckedNomination extends IncomingNomination {
    stale?: {parent: NominationDaoRef; changed: NominationDaoRef};
}

export interface Relations {
    subDaos: SubDao[] | null;
    incoming: CheckedNomination[] | null;
    sources: ElectorateOption[] | null;
    /** The factory tokens this DAO or one of its sub-DAOs is the admin of; absent when they are not read at all. */
    tokens?: AdminToken[] | null;
}

/** What one Scan read of nominations holds; an answer this full may be cut. */
export const NOMINATION_LIMIT = 20;
const MAX_SUB_PAGES = 10;
/** The sub-DAOs whose treasury is read up front (the treasuries are what a payment from a sub-DAO chooses from). */
const MAX_TREASURIES = 50;

const attempt = <T,>(read: () => Promise<T>): Promise<T | null> => read().then((value) => value, () => null);

async function loadSubDaos({chain, consent}: Pick<RelationDeps, 'chain' | 'consent'>, dao: Pick<Dao, 'address'>): Promise<SubDao[] | null> {
    const found: Dao[] = [];
    let key: string | null = null;
    for (let page = 0; page < MAX_SUB_PAGES; page++) {
        const result: {items: Dao[]; nextKey: string | null} = await chain.getDaosByAdmin(dao.address, key);
        found.push(...result.items);
        if (!result.nextKey) {
            const listed = found.filter((d) => d.address !== dao.address && d.admin === dao.address);
            const subs = consent ? await consentedOnly(listed, dao.address, consent) : listed;
            return Promise.all(subs.map(async (sub, i): Promise<SubDao> => ({
                dao: sub,
                treasury: i < MAX_TREASURIES ? await attempt(() => chain.getBalances(sub.address)) : null,
                // a stake sub-DAO's electorate checks need its own stake, not this DAO's
                sources: sub.type === 'DAO_TYPE_STAKE' ? await attempt(() => chain.getStakeOptions(sub.address)) : [],
            })));
        }
        key = result.nextKey;
    }
    // more sub-DAOs than the page limit reads: an incomplete list is not offered as the whole list
    return null;
}

/** What reading a DAO's nominations needs: BZE Scan finds them, the chain confirms each one. */
export interface NominationDeps {
    chain: Pick<RelationChain, 'getDao'>;
    scan: RelationScan;
}

/**
 * The DAOs that nominated this DAO as their admin. Scan finds the candidates; the chain's own `pending_admin`
 * decides, so a Scan that ignores the filter cannot offer a wrong one. Null when Scan did not answer, or when its
 * answer may be cut (never "none"). With `nominations`, each one is also checked for staleness (`isNominationStale`).
 * Shared by the composer (`loadRelations`) and the DAO page's nomination notice.
 */
export async function loadNominations(deps: NominationDeps, dao: Pick<Dao, 'address'>, nominations?: NominationChain): Promise<CheckedNomination[] | null> {
    let candidates: {id: string}[];
    try {
        candidates = await deps.scan.daosNominating(dao.address);
    } catch (e) {
        if (e instanceof ScanUnavailableError) return null;
        throw e;
    }
    // a full answer may be cut: an incomplete list is not offered as the whole one
    if (candidates.length >= NOMINATION_LIMIT) return null;
    const read = await Promise.all(candidates.map((c) => deps.chain.getDao(c.id)));
    const confirmed = read.flatMap((d) => (d && d.pending_admin === dao.address ? [d] : []));
    return Promise.all(confirmed.map(async (d): Promise<CheckedNomination> => {
        const item: CheckedNomination = {id: d.id, name: d.name, address: d.address};
        if (!nominations) return item;
        // never throws: a check that cannot be done is "not stale", and the entry stays offered
        const staleness = await isNominationStale(nominations, d);
        return staleness.stale ? {...item, stale: {parent: staleness.parent, changed: staleness.changed}} : item;
    }));
}

const authoritiesOf = async ({tokens, authorities}: RelationDeps): Promise<TokenAuthority[] | null> =>
    (tokens ? (authorities ? authorities.load() : loadTokenAuthorities(tokens)) : null);

const tokensIn = async (deps: RelationDeps, authorities: TokenAuthority[] | null, dao: Pick<Dao, 'address'>, subDaos: SubDao[] | null): Promise<AdminToken[] | null> =>
    (deps.tokens && authorities ? loadAdminTokens(deps.tokens, authorities, [dao.address, ...(subDaos ?? []).map((s) => s.dao.address)]) : null);

/** The tokens of relations read before, read again; null when they cannot be. */
export const reloadTokens = async (deps: RelationDeps, dao: Pick<Dao, 'address'>, subDaos: SubDao[] | null): Promise<AdminToken[] | null> =>
    tokensIn(deps, await attempt(() => authoritiesOf(deps)), dao, subDaos);

/**
 * What the composer knows about this DAO's relations, each part read on its own: one that fails is
 * `null` (unreadable, never "none"), and the actions that need it say so. The nominations are the only
 * part that may be skipped when BZE Scan is down. With `nominations`, each nomination is also checked for
 * staleness (`isNominationStale`) before the composer offers to accept it.
 */
export async function loadRelations(deps: RelationDeps, dao: Pick<Dao, 'address' | 'type'>, nominations?: NominationChain): Promise<Relations> {
    const [subDaos, incoming, authorities] = await Promise.all([
        attempt(() => loadSubDaos(deps, dao)),
        attempt(() => loadNominations(deps, dao, nominations)),
        attempt(() => authoritiesOf(deps)),
    ]);
    // the sources are for this DAO's electorate form; a stake sub-DAO carries its own
    const [sources, tokens] = await Promise.all([
        dao.type === 'DAO_TYPE_STAKE' ? attempt(() => deps.chain.getStakeOptions(dao.address)) : [],
        tokensIn(deps, authorities, dao, subDaos),
    ]);
    return {subDaos, incoming, sources, ...(deps.tokens ? {tokens} : {})};
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Scan's `GET /api/v1/daos?pending_admin=<address>`, read through the app's own proxy. */
export function createRelationScan(get: ScanGetter): RelationScan {
    return {
        async daosNominating(address) {
            let answer;
            try {
                answer = await get('daos', [['pending_admin', address], ['limit', String(NOMINATION_LIMIT)]]);
            } catch (e) {
                throw new ScanUnavailableError(e instanceof Error ? e.message : 'BZE Scan is unreachable');
            }
            if (answer.status !== 200 || !isObject(answer.body) || !Array.isArray(answer.body.items)) {
                throw new ScanUnavailableError(`BZE Scan answered HTTP ${answer.status}`);
            }
            return answer.body.items.flatMap((item): {id: string}[] => (isObject(item) && (typeof item.id === 'number' || typeof item.id === 'string') ? [{id: String(item.id)}] : []));
        },
    };
}

/** A nomination that can no longer be accepted: who nominated, and the DAOs the stale text names. */
export interface StaleNomination {
    dao: IncomingNomination;
    parent: NominationDaoRef;
    changed: NominationDaoRef;
}

/**
 * The relations the actions work with, without the stale nominations (so neither the picker, the accept
 * form nor a restored draft can pick one), and the stale ones apart, for the picker to show greyed out.
 */
export function splitStaleNominations(relations: Relations): {relations: Relations; stale: StaleNomination[]} {
    if (relations.incoming === null) return {relations, stale: []};
    const stale = relations.incoming.flatMap((n): StaleNomination[] => (n.stale ? [{dao: {id: n.id, name: n.name, address: n.address}, ...n.stale}] : []));
    if (stale.length === 0) return {relations, stale};
    return {relations: {...relations, incoming: relations.incoming.filter((n) => !n.stale)}, stale};
}

/**
 * Why a nomination is out of date, in one short line (the picker and the DAO page's notice): the DAO whose admin
 * changed (the parent that runs the nominating DAO, or one above it) and the parent, which has to nominate again.
 */
export function staleNominationText(stale: StaleNomination): string {
    const who = stale.changed.id === stale.parent.id
        ? `${stale.parent.name}, which runs ${stale.dao.name},`
        : `${stale.changed.name}, which controls ${stale.parent.name},`;
    return `Out of date: ${who} changed its admin. ${stale.parent.name} has to nominate again.`;
}
