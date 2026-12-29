import {DENOM_PARAM, tokenPagePath} from "@/lib/token-directory";

// The token site's Token Activity pages. Like the token page, the denom (and the address or
// hash) ride in the query string, never in the path: factory denoms contain `/`.

export const ACTIVITY_PATH = "/token/activity";
export const HOLDER_PATH = "/token/holder";
export const TX_PATH = "/token/tx";
export const DAO_PATH = "/token/dao";

/** The id of the "Activity · T right now" section on the token page. */
export const ACTIVITY_SECTION_ID = "activity";

/** The id of the DAO section on the token page, and of the DAO link in the header. */
export const DAO_SECTION_ID = "dao";

const withQuery = (path: string, query: Record<string, string>): string => `${path}?${new URLSearchParams(query)}`;

/** The token's Activity page. */
export const tokenActivityPath = (denom: string): string => withQuery(ACTIVITY_PATH, {[DENOM_PARAM]: denom});

/** One holder of the token. */
export const tokenHolderPath = (denom: string, address: string): string =>
    withQuery(HOLDER_PATH, {[DENOM_PARAM]: denom, address});

/** One transaction, seen from the token's site. */
export const tokenTxPath = (denom: string, hash: string): string => withQuery(TX_PATH, {[DENOM_PARAM]: denom, hash});

export interface TokenDaoTarget {
    /** A SubDAO's id; the token's own DAO when absent. */
    dao?: string;
    /** A tab of the page; the first one when absent. */
    tab?: string;
    /** One proposal's page, instead of a tab. */
    proposal?: string;
    /** The new proposal's page, and what it starts with (`ProposeStart`). */
    propose?: string;
    /** The Proposals tab's status filter; every status when absent. */
    status?: string;
    /** The Proposals tab's page; the first one when absent. */
    page?: number;
    /** The page where the token's admin gives it a DAO, instead of the DAO. */
    create?: boolean;
}

/** The page of the token's DAO, or of one of the DAOs it runs. */
export const tokenDaoPath = (denom: string, {dao, tab, proposal, propose, status, page, create}: TokenDaoTarget = {}): string =>
    withQuery(DAO_PATH, {
        [DENOM_PARAM]: denom,
        ...(dao ? {dao} : {}),
        ...(tab ? {tab} : {}),
        ...(proposal ? {proposal} : {}),
        ...(propose ? {propose} : {}),
        ...(status ? {status} : {}),
        ...(page && page > 1 ? {page: String(page)} : {}),
        ...(create ? {create: "new"} : {}),
    });

/** A section of the token page from another page of the token site. */
export const tokenSectionPath = (denom: string, sectionId: string): string => `${tokenPagePath(denom)}#${sectionId}`;
