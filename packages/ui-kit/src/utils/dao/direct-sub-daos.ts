import {getDaosByAdmin} from "../../query/dao";
import type {Dao, DaoPage, DaoPageRequest} from "../../types/dao";

/** What the loader reads: the chain's DAOs by admin, one page at a time. Injected so tests swap it. */
export interface DirectSubDaosServices {
    daosByAdmin: (admin: string, page: DaoPageRequest) => Promise<DaoPage<Dao>>;
}

export const defaultDirectSubDaosServices: DirectSubDaosServices = {
    daosByAdmin: getDaosByAdmin,
}

const PAGE_LIMIT = 100;

/**
 * The DAOs `dao` is the admin of, whatever their voters, in the chain's order (by id). One level: call
 * it again with a sub-DAO for its own. Two DAOs can administer each other, so a caller that walks down
 * must remember the DAOs it has shown. Reads every page; throws when one fails, never a partial list.
 */
export async function loadDirectSubDaos(dao: Pick<Dao, 'address'>, services: DirectSubDaosServices = defaultDirectSubDaosServices): Promise<Dao[]> {
    const found = new Map<string, Dao>();
    const seenKeys = new Set<string>();
    let key: string | undefined;
    do {
        const page = await services.daosByAdmin(dao.address, {limit: PAGE_LIMIT, ...(key ? {key} : {})});
        for (const item of page.items) {
            // a self-owned DAO is listed under its own address
            if (item.address !== dao.address && item.admin === dao.address) found.set(item.id, item);
        }
        key = page.nextKey ?? undefined;
        if (key) {
            if (seenKeys.has(key)) throw new Error('the node repeats a page of the DAOs by admin');
            seenKeys.add(key);
        }
    } while (key);

    return [...found.values()];
}
