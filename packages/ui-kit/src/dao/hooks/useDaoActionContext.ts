import {useMemo} from 'react';
import type {useAssets} from '../../hooks/useAssets';
import {getChainNativeAssetDenom} from '../../constants/assets';
import {buildCoinOptions} from '../../utils/coin-options';
import {daoSupplyOf} from '../../utils/dao/create';
import type {ActionContext} from '../lib/actions/types';
import type {DaoView} from '../lib/dao-view-loader';
import type {Relations} from '../lib/propose/relations';

/** The app's tokens (ui-kit's `useAssets`) and the ticker it shows for a denom. */
export interface TokenKnowledge extends Pick<ReturnType<typeof useAssets>, 'assets' | 'getAsset'> {
    ticker: (denom: string) => string;
}

/**
 * What the registry's entries read about a DAO: the page's reads, its relations and the app's token
 * knowledge. Null while the chain's rules (`params`) could not be read. `runsNow` is for the admin console,
 * whose actions run in the transaction that is signed.
 */
export function useDaoActionContext(view: DaoView, relations: Relations, {assets, getAsset, ticker}: TokenKnowledge, runsNow = false): ActionContext | null {
    const {dao, treasury} = view;
    const params = view.params.ok ? view.params.value : null;
    // every coin except LP shares, for the cost and deposit fields
    const coinOptions = useMemo(() => buildCoinOptions(assets ?? []), [assets]);

    // every coin including LP shares, for the names and logos of the treasury's coins in the pay form
    const knownCoins = useMemo(() => buildCoinOptions(assets ?? [], {includeLP: true, includeEmpty: true}), [assets]);

    return useMemo(() => params && {
        dao,
        params,
        nativeDenom: getChainNativeAssetDenom(),
        subDaos: relations.subDaos,
        incoming: relations.incoming,
        sources: relations.sources,
        tokens: relations.tokens,
        treasury: treasury.ok ? treasury.value : null,
        decimalsOf: (denom: string) => getAsset(denom)?.decimals ?? null,
        ticker,
        supplyOf: daoSupplyOf(getAsset),
        coins: coinOptions,
        knownCoins,
        listedTokens: assets ?? [],
        ...(runsNow ? {runsNow: true} : {}),
    }, [dao, params, relations, treasury, assets, getAsset, ticker, coinOptions, knownCoins, runsNow]);
}
