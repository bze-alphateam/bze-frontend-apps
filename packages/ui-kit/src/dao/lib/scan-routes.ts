/** One BZE Scan route an app's `/api/scan/*` proxy forwards. */
export interface DaoScanRoute {
    /** The path after `/api/scan/`. */
    pattern: RegExp;
    /** Query parameters forwarded (all their values). */
    params: string[];
    /** Parameters whose values are limited to a list (anything else is dropped), in Scan's spelling. */
    allowed?: Record<string, string[]>;
}

const PAGE = ['cursor', 'limit'];

/** One block by height (1 and up): its answer never changes. */
export const SCAN_BLOCK_ROUTE = /^blocks\/[1-9]\d{0,15}$/;

/**
 * The routes of Scan's /api/v1 the shared DAO code reads: the DAO routes, one block (its time) and the
 * activity of an account (a DAO's treasury). Every app that shows DAOs forwards these.
 */
export const DAO_SCAN_ROUTES: DaoScanRoute[] = [
    {pattern: /^daos$/, params: ['type', 'q', 'member', 'source', 'pending_admin', 'admin', 'page', ...PAGE]},
    {pattern: /^daos\/\d+$/, params: []},
    {pattern: /^daos\/\d+\/history$/, params: ['include', 'page', ...PAGE], allowed: {include: ['proposals']}},
    {pattern: /^daos\/\d+\/proposals$/, params: ['status', 'page', ...PAGE]},
    {pattern: /^dao-proposals\/\d+$/, params: []},
    {pattern: /^dao-proposals\/\d+\/votes$/, params: ['option', 'page', ...PAGE], allowed: {option: ['yes', 'no', 'abstain']}},
    {pattern: /^dao-votes$/, params: ['voter', ...PAGE]},
    // a block's time: when a proposal was really settled or cancelled
    {pattern: SCAN_BLOCK_ROUTE, params: []},
    // a DAO's treasury: the money moved in and out of its account
    {pattern: /^accounts\/bze1[02-9ac-hj-np-z]{38,58}\/activity$/, params: ['category', 'denom', 'incoming', 'page', ...PAGE], allowed: {incoming: ['true']}},
];
