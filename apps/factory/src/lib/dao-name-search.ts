import { governedByText, type Dao, type DaoNameSearch, type DaoPage, type DaoPageRequest, type FoundDao } from '@bze/bze-ui-kit'

/** What the search reads from the chain; injected so it can be swapped (tests, another source). */
export interface DaoDirectory {
    getDaos(page?: DaoPageRequest): Promise<DaoPage<Dao>>;
    getDaoByAddress(address: string): Promise<Dao | null>;
}

const PAGE = 200
const MAX_PAGES = 10
export const NAME_SEARCH_LIMIT = 8

const found = (d: Dao): FoundDao => ({ id: String(d.id), name: d.name, address: d.address, governed: governedByText(d.type) })

/**
 * The Create-DAO flow's name search for the Admin step: DAOs whose name contains the typed text, by
 * name, read from the chain's DAO list (read once, kept). The Factory has no BZE Scan proxy; a
 * list that cannot be read answers `unavailable`, so the field stays paste-only.
 */
export function createDaoNameSearch(directory: DaoDirectory): DaoNameSearch {
    let all: Promise<Dao[]> | undefined
    const load = (): Promise<Dao[]> => {
        all ??= (async () => {
            const out: Dao[] = []
            let key: string | undefined
            for (let i = 0; i < MAX_PAGES; i++) {
                const page = await directory.getDaos({ limit: PAGE, key })
                out.push(...page.items)
                if (!page.nextKey) break
                key = page.nextKey
            }
            return out
        })().catch((e) => { all = undefined; throw e })
        return all
    }
    return {
        async search(term) {
            const q = term.trim().toLowerCase()
            if (q.length < 2) return { state: 'ok', items: [] }
            try {
                const list = await load()
                return { state: 'ok', items: list.filter(d => d.name.toLowerCase().includes(q)).slice(0, NAME_SEARCH_LIMIT).map(found) }
            } catch {
                return { state: 'unavailable' }
            }
        },
        async byAddress(address) {
            try {
                const dao = await directory.getDaoByAddress(address.trim())
                return dao ? found(dao) : null
            } catch {
                return null
            }
        },
    }
}
