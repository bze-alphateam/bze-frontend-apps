import {useCallback, useState} from 'react';
import type {Dao} from '../../types/dao';
import {liveTokenControlChain} from '../lib/dao-chain';
import {classifyDaoAdmin, classifyTokenControl, type DaoAdminControl, type TokenControl, type TokenControlChain} from '../lib/token-control';
import {useAsync} from './useAsync';

export interface UseTokenControlResult<T> {
    /** undefined while the check runs (and without a token). */
    control: T | undefined;
    loading: boolean;
    /** Runs the check again; what is shown stays until the new answer. */
    retry: () => void;
}

/** Who can change the token `denom`, read fresh on every mount and retry. An undefined denom reads nothing. */
export function useTokenControl(denom: string | undefined, chain: TokenControlChain = liveTokenControlChain): UseTokenControlResult<TokenControl> {
    const [reread, setReread] = useState(0);
    const {data, loading} = useAsync(denom ? `token:${denom}` : null, () => classifyTokenControl(denom as string, chain), reread);
    const retry = useCallback(() => setReread((n) => n + 1), []);
    return {control: data, loading, retry};
}

/** Whether one address can act for `dao` as the admin of a token (`mintable` or not). An undefined DAO reads nothing. */
export function useDaoAdminControl(dao: Dao | undefined, mintable: boolean, chain: TokenControlChain = liveTokenControlChain): UseTokenControlResult<DaoAdminControl> {
    const [reread, setReread] = useState(0);
    const {data, loading} = useAsync(dao ? `dao:${dao.address}:${mintable}` : null, () => classifyDaoAdmin(dao as Dao, mintable, chain), reread);
    const retry = useCallback(() => setReread((n) => n + 1), []);
    return {control: data, loading, retry};
}
