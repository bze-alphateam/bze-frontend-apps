import {getSettings} from "../storage/settings";

/** One authz grant an account gave, as far as the token-control check needs it. */
export interface GranterGrant {
    granter: string;
    grantee: string;
    /** The authorization's type URL ("/cosmos.authz.v1beta1.GenericAuthorization"). */
    authorizationType: string;
    /** The message a generic authorization allows; null for the other authorization types. */
    msgTypeUrl: string | null;
}

interface WireGrant {
    granter?: string;
    grantee?: string;
    authorization?: {'@type'?: string; msg?: unknown} | null;
}

interface WireGranterGrants {
    grants?: WireGrant[];
    pagination?: {next_key?: string | null} | null;
}

/** Grants read per page. */
export const GRANTER_GRANTS_PAGE_LIMIT = 100;
/** At most this many pages are read; a longer list throws, so it is never taken as complete. */
export const GRANTER_GRANTS_MAX_PAGES = 10;

/**
 * Every authz grant `granter` gave (cosmos authz "grants by granter"), all pages. Throws on a
 * network or HTTP failure, an unreadable answer, and a list longer than the pages read: a caller
 * that decides from the list must never get a part of it.
 */
export async function getAllGranterGrants(granter: string): Promise<GranterGrant[]> {
    const rest = getSettings().endpoints.restEndpoint.replace(/\/+$/, '');
    const grants: GranterGrant[] = [];
    let key: string | null = null;
    for (let page = 0; page < GRANTER_GRANTS_MAX_PAGES; page++) {
        const query = [`pagination.limit=${GRANTER_GRANTS_PAGE_LIMIT}`, ...(key ? [`pagination.key=${encodeURIComponent(key)}`] : [])].join('&');
        const res = await fetch(`${rest}/cosmos/authz/v1beta1/grants/granter/${encodeURIComponent(granter)}?${query}`);
        if (!res.ok) throw new Error(`grants by granter answered ${res.status}`);
        const body = await res.json() as WireGranterGrants;
        if (!body || !Array.isArray(body.grants)) throw new Error('grants by granter answered without a grant list');
        for (const g of body.grants) {
            const msg = g.authorization?.msg;
            grants.push({
                granter: g.granter ?? granter,
                grantee: g.grantee ?? '',
                authorizationType: g.authorization?.['@type'] ?? '',
                msgTypeUrl: typeof msg === 'string' ? msg : null,
            });
        }
        key = body.pagination?.next_key || null;
        if (!key) return grants;
    }
    throw new Error(`${granter} gave more grants than ${GRANTER_GRANTS_MAX_PAGES} pages`);
}
