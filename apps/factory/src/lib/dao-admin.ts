import {
    getDaoByAddress,
    getDaoController,
    isDaoModuleSupported,
    truncateAddress,
} from '@bze/bze-ui-kit'
import type { Dao, DaoAdminLookupServices, DaoControllerResponse } from '@bze/bze-ui-kit'

// x/dao (chain v8.3.0): a token's admin can be a DAO's account. The lookup itself is ui-kit's (shared
// with the DEX); these helpers word it.

export { lookupDaoAdmin, daoOfAdminLookup as daoOf, daoPageHref, DAO_ADMIN_CACHE_TTL_SECONDS } from '@bze/bze-ui-kit'
export type { DaoAdminLookup } from '@bze/bze-ui-kit'

/** What the admin lookups need from the chain; the defaults are the ui-kit x/dao queries. */
export interface DaoAdminServices extends DaoAdminLookupServices {
    controller: (daoId: string) => Promise<DaoControllerResponse | null>;
}

export const defaultDaoAdminServices: DaoAdminServices = {
    isSupported: isDaoModuleSupported,
    byAddress: getDaoByAddress,
    controller: getDaoController,
}

/** "DAO Honey Guild (#7)". */
export const daoLabel = (dao: Pick<Dao, 'id' | 'name'>) => `DAO ${dao.name} (#${dao.id})`

/** How the DAO decides. `tickerOf` names the staked token of a stake DAO when it is known. */
export function daoTypeLine(dao: Pick<Dao, 'type' | 'electorate'>, tickerOf: (denom: string) => string | undefined = () => undefined): string {
    if (dao.type === 'DAO_TYPE_STATIC_LIST') return 'Voted by its members'
    const ticker = dao.electorate?.dr_denom ? tickerOf(dao.electorate.dr_denom) : undefined
    return ticker ? `Voted by the stakers of ${ticker}` : 'Voted by the stakers of its staking rewards'
}

/**
 * The review step's extra line when the new admin is a DAO. A DAO with no admin above it
 * (`admin === address`) is changed only by its voters; otherwise its admin can act too, named by
 * `adminDao` when that admin is a DAO the lookup found (a short address otherwise).
 */
export function daoHandoverNote(ticker: string, dao: Pick<Dao, 'address' | 'admin'>, adminDao?: Pick<Dao, 'id' | 'name'>): string {
    const base = `From now on, changes to ${ticker} need this DAO: a proposal its voters pass`
    if (dao.admin === dao.address) return `${base}.`
    return `${base}, or its admin, ${adminDao ? daoLabel(adminDao) : truncateAddress(dao.admin)}.`
}

/** The hint under the admin field. */
export const daoAddressHint = (ticker: string) => `Hand ${ticker} to a DAO: search it by name or paste its address.`
