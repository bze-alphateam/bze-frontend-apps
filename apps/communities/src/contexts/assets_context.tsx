'use client';

import {useState, ReactNode, useEffect, useCallback, useRef} from 'react';
import {
    AssetsContext,
    Asset, ChainAssets, IBCData, LP_ASSETS_DECIMALS,
    getChainAssets, getChainAssetsAfterTx,
    Market, MarketData,
    createMarketId,
    getMarketHistory, getMarkets,
    getAllTickers,
    getAddressBalances,
    Balance,
    getChainName, getChainNativeAssetDenom, getUSDCDenom,
    getBZEUSDPrice,
    getEpochsInfo,
    CONNECTION_TYPE_NONE, ConnectionType,
    toBigNumber, uAmountToBigNumberAmount, uPriceToBigNumberPrice,
    isLpDenom,
    addDebounce,
    LiquidityPoolData,
    getLiquidityPools,
    calculatePoolPrice, createPoolId, createLpDenomPoolsMap,
    EXCLUDED_MARKETS,
    NextBurn,
    getAllBurnedCoins, getNextBurning,
    poolData, poolTickers, assetUsdPrice,
} from "@bze/bze-ui-kit";
import {Coin} from "@bze/bzejs/cosmos/base/v1beta1/coin";
import BigNumber from "bignumber.js";
import {useChain} from "@interchain-kit/react";
import {EpochInfoSDKType} from "@bze/bzejs/bze/epochs/epoch";
import {LiquidityPoolSDKType} from "@bze/bzejs/bze/tradebin/store";
import {BurnedCoinsSDKType} from "@bze/bzejs/bze/burner/burned_coins";

import type { AssetsContextType as BaseAssetsContextType } from "@bze/bze-ui-kit";

import {assetsAfterTx} from "@/lib/assets-after-tx";

export interface AssetsContextType extends BaseAssetsContextType {
    /**
     * Reads the assets again after a transaction that changed `denom` (its name, its supply): at once from the
     * chain, then until BZE Scan has caught up (see ui-kit's getChainAssetsAfterTx).
     */
    refreshAssetsAfterTx: (denom: string) => Promise<void>;

    nextBurn: NextBurn | undefined;
    updateNextBurn: () => Promise<void>;

    burnHistory: BurnedCoinsSDKType[];
    /** Reads the burn history from the chain again, past the local cache (after a burn happened). */
    updateBurnHistory: () => Promise<void>;

    settingsVersion: number;
    setSettingsVersion: (version: number) => void;
}

interface AssetsProviderProps {
    children: ReactNode;
}

export function AssetsProvider({ children }: AssetsProviderProps) {
    const [assetsMap, setAssetsMap] = useState<Map<string, Asset>>(new Map());
    const [marketsMap, setMarketsMap] = useState<Map<string, Market>>(new Map());
    const [marketsDataMap, setMarketsDataMap] = useState<Map<string, MarketData>>(new Map());
    const [balancesMap, setBalancesMap] = useState<Map<string, Balance>>(new Map());
    // The chain data and the wallet balances load apart: one shared flag let a fast balances read
    // report "loaded" while the assets map was still empty, and token pages flashed "not found".
    const [isLoadingAssets, setIsLoadingAssets] = useState(true);
    const [isLoadingBalances, setIsLoadingBalances] = useState(false);
    const isLoading = isLoadingAssets || isLoadingBalances;
    const [ibcChains, setIbcChains] = useState<IBCData[]>([]);
    const [usdPricesMap, setUsdPricesMap] = useState<Map<string, BigNumber>>(new Map());
    const [isLoadingPrices, setIsLoadingPrices] = useState(true);
    const [epochs, setEpochs] = useState<Map<string, EpochInfoSDKType>>(new Map());
    const [connectionType, setConnectionType] = useState<ConnectionType>(CONNECTION_TYPE_NONE);
    const [poolsMap, setPoolsMap] = useState<Map<string, LiquidityPoolSDKType>>(new Map())
    const [poolsDataMap, setPoolsDataMap] = useState<Map<string, LiquidityPoolData>>(new Map())
    const [nextBurn, setNextBurn] = useState<NextBurn | undefined>(undefined)
    const [burnHistory, setBurnHistory] = useState<BurnedCoinsSDKType[]>([]);
    const [settingsVersion, setSettingsVersion] = useState(0);

    const {address} = useChain(getChainName());

    const doUpdateNextBurn = useCallback((next?: NextBurn) => {
        setNextBurn(next)
    }, [])
    const doUpdateBurnHistory = useCallback((history: BurnedCoinsSDKType[]) => {
        if (history.length === 0) {
            return;
        }
        setBurnHistory(history)
    }, [])

    const doUpdateAssets = useCallback((newAssets: ChainAssets) => {
        setAssetsMap(newAssets.assets);
        setIbcChains(Array.from(newAssets.ibcData.values()));
        return newAssets.assets
    }, []);
    const doUpdateMarkets = useCallback((newMarkets: Market[]) => {
        const newMap = new Map<string, Market>();
        newMarkets.forEach(market => {
            const marketId = createMarketId(market.base, market.quote);
            if (EXCLUDED_MARKETS[marketId]) return
            newMap.set(marketId, market);
        })
        setMarketsMap(newMap);
    }, []);
    const doUpdateMarketsData = useCallback((newMarkets: MarketData[]) => {
        const newMap = new Map<string, MarketData>();
        newMarkets.forEach(market => {
            if (EXCLUDED_MARKETS[market.market_id]) return
            newMap.set(market.market_id, market);
        })
        setMarketsDataMap(newMap);
        return newMap
    }, []);
    const doUpdateBalances = useCallback((newBalances: Coin[]) => {
        const newMap = new Map<string, Balance>();
        newBalances.forEach(balance => {
            newMap.set(balance.denom, {denom: balance.denom, amount: new BigNumber(balance.amount)});
        })
        setBalancesMap(newMap);
    }, []);

    const doUpdatePrices = useCallback(async () => {
        if (assetsMap.size === 0 || marketsMap.size === 0 || !marketsDataMap) return;
        setIsLoadingPrices(true)
        const getLastPrice = async (base: Asset, quote: Asset, fallback?: () => Promise<number>): Promise<BigNumber> => {
            const lpId = createPoolId(base.denom, quote.denom)
            const lp = poolsMap.get(lpId)
            if (lp) {
                const lpPrice = calculatePoolPrice(base.denom, lp)
                if (lpPrice) {
                    return uPriceToBigNumberPrice(lpPrice, quote.decimals, base.decimals)
                }
            }
            const marketId = createMarketId(base.denom, quote.denom)
            const mData = marketsDataMap.get(marketId)
            if (mData && mData.last_price > 0) {
                return toBigNumber(mData.last_price)
            }
            const market = marketsMap.get(marketId)
            if (market) {
                const tradeHistory = await getMarketHistory(marketId)
                if (tradeHistory.list.length > 0) {
                    return uPriceToBigNumberPrice(tradeHistory.list[0].price, quote.decimals, base.decimals)
                }
            }
            if (fallback) {
                return toBigNumber(await fallback())
            }
            return new BigNumber(0)
        }

        const bzeDenom = getChainNativeAssetDenom()
        const bzeAsset = assetsMap.get(bzeDenom)
        const usdcDenom = getUSDCDenom()
        const usdcAsset = assetsMap.get(usdcDenom)
        if (!bzeAsset || !usdcAsset) {
            console.error("Failed to find BZE or USDC asset in assets map")
            setIsLoadingPrices(false)
            return toBigNumber(0)
        }

        const bzeUsdPrice = await getLastPrice(bzeAsset, usdcAsset, getBZEUSDPrice)
        const pricesMap = new Map<string, BigNumber>();
        pricesMap.set(bzeDenom, bzeUsdPrice)
        pricesMap.set(usdcDenom, toBigNumber(1))

        const existingAssets = Array.from(assetsMap.values())
        const lpDenoms = [];
        for (const asset of existingAssets) {
            if (asset.denom === bzeDenom || asset.denom === usdcDenom) continue
            if (isLpDenom(asset.denom)) {
                lpDenoms.push(asset.denom)
                continue
            }
            const [priceInUsd, priceInBze] = await Promise.all([getLastPrice(asset, usdcAsset), getLastPrice(asset, bzeAsset)])
            pricesMap.set(asset.denom, assetUsdPrice(priceInUsd, priceInBze, bzeUsdPrice))
        }

        if (lpDenoms.length > 0 && poolsMap.size > 0) {
            //map pools by their stored lp_denom: works for both legacy (ulp_<base>_<quote>) and hashed (ulp/<hash>) LP denoms
            const poolsByLpDenom = createLpDenomPoolsMap(poolsMap.values())
            lpDenoms.forEach(denom => {
                const denomAsset = assetsMap.get(denom)
                if (!denomAsset) return;
                const pool = poolsByLpDenom.get(denom)
                if (!pool) return;
                const basePrice = pricesMap.get(pool.base) || toBigNumber(0)
                const quotePrice = pricesMap.get(pool.quote) || toBigNumber(0)
                if (basePrice.lte(0) || quotePrice.lte(0)) return;
                const baseAsset = assetsMap.get(pool.base)
                const quoteAsset = assetsMap.get(pool.quote)
                if (!baseAsset || !quoteAsset) return;
                const baseUsdValue = basePrice.multipliedBy(uAmountToBigNumberAmount(pool.reserve_base, baseAsset.decimals))
                const quoteUsdValue = quotePrice.multipliedBy(uAmountToBigNumberAmount(pool.reserve_quote, quoteAsset.decimals))
                const shareValue = baseUsdValue.plus(quoteUsdValue).dividedBy(uAmountToBigNumberAmount(denomAsset.supply, LP_ASSETS_DECIMALS))
                pricesMap.set(denom, shareValue)
            })
        }

        setUsdPricesMap(pricesMap)
        setIsLoadingPrices(false)
    }, [marketsDataMap, assetsMap, marketsMap, poolsMap]);
    const doUpdateEpochs = useCallback((newEpochs: EpochInfoSDKType[]) => {
        const newMap = new Map<string, EpochInfoSDKType>();
        newEpochs.forEach(epoch => {
            newMap.set(epoch.identifier, epoch);
        })
        setEpochs(newMap);
    }, []);
    const doUpdateLiquidityPools = useCallback((newPools: LiquidityPoolSDKType[], allTickers: MarketData[]) => {
        const poolsData = new Map<string, LiquidityPoolData>()
        const newPoolsMap = new Map<string, LiquidityPoolSDKType>()
        const tickers = poolTickers(allTickers)
        newPools.forEach(pool => {
            poolsData.set(pool.id, poolData(pool, usdPricesMap, assetsMap.get(pool.base), assetsMap.get(pool.quote), tickers.get(pool.id)))
            newPoolsMap.set(pool.id, pool)
        })
        setPoolsDataMap(poolsData)
        setPoolsMap(newPoolsMap)
    }, [assetsMap, usdPricesMap])

    // Counts the reads after a transaction: one that started before the latest may be older than its transaction.
    const refreshRound = useRef(0);
    const updateAssets = useCallback(async () => {
        const round = refreshRound.current
        const newAssets = await getChainAssets()
        return round === refreshRound.current ? doUpdateAssets(newAssets) : newAssets.assets
    }, [doUpdateAssets]);
    const refreshAssetsAfterTx = useCallback(async (denom: string) => {
        const round = ++refreshRound.current
        const show = ({assets}: ChainAssets) => {
            if (round === refreshRound.current) setAssetsMap((shown) => assetsAfterTx(shown, assets, denom))
        }
        show(await getChainAssetsAfterTx(denom, show))
    }, []);
    const updateMarkets = useCallback(async () => {
        const newMarkets = await getMarkets()
        doUpdateMarkets(newMarkets)
    }, [doUpdateMarkets]);
    const updateMarketsData = useCallback(async () => {
        const newMarkets = await getAllTickers()
        return doUpdateMarketsData(newMarkets)
    }, [doUpdateMarketsData]);
    const updateBalances = useCallback(async () => {
        if (!address) return;
        const newBalances = await getAddressBalances(address)
        doUpdateBalances(newBalances)
    }, [doUpdateBalances, address]);
    const updateEpochs = useCallback(async () => {
        const newEpochs = await getEpochsInfo()
        doUpdateEpochs(newEpochs.epochs)
    }, [doUpdateEpochs]);
    const updateConnectionType = useCallback((conn: ConnectionType) => {
        setConnectionType(conn)
    }, [])
    const updateLiquidityPools = useCallback(async () => {
        const [pools, tickers] = await Promise.all([getLiquidityPools(), getAllTickers()])
        doUpdateLiquidityPools(pools, tickers)
    }, [doUpdateLiquidityPools])
    const updateNextBurn = useCallback(async () => {
        try {
            const data = await getNextBurning();
            doUpdateNextBurn(data)
        } catch (error) {
            console.error('Failed to fetch next burning:', error);
            setNextBurn(undefined);
        }
    }, [doUpdateNextBurn])
    const updateBurnHistory = useCallback(async () => {
        const response = await getAllBurnedCoins({fresh: true});
        doUpdateBurnHistory(response.burnedCoins)
    }, [doUpdateBurnHistory])

    useEffect(() => {
        const init = async () => {
            setIsLoadingAssets(true)
            const [assets, markets, tickers, epochsInfo, pools, nextBurn, burnHistory] = await Promise.all([
                getChainAssets(),
                getMarkets(),
                getAllTickers(),
                getEpochsInfo(),
                getLiquidityPools(),
                getNextBurning(),
                getAllBurnedCoins(),
            ])
            doUpdateAssets(assets)
            doUpdateMarkets(markets)
            doUpdateMarketsData(tickers)
            doUpdateEpochs(epochsInfo.epochs)
            doUpdateLiquidityPools(pools, tickers)
            doUpdateNextBurn(nextBurn)
            doUpdateBurnHistory(burnHistory.burnedCoins)
            setIsLoadingAssets(false)
        }
        init();
        //eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
        addDebounce('do-update-prices', 200, doUpdatePrices)
        //eslint-disable-next-line react-hooks/exhaustive-deps
    }, [marketsMap, marketsDataMap, assetsMap]);

    useEffect(() => {
        addDebounce('do-update-lps', 200, () => {updateLiquidityPools()})
        //eslint-disable-next-line react-hooks/exhaustive-deps
    }, [usdPricesMap, assetsMap]);

    useEffect(() => {
        const fetchBalances = async () => {
            if (!address) {
                doUpdateBalances([]);
                return
            }
            setIsLoadingBalances(true)
            const balances = await getAddressBalances(address);
            doUpdateBalances(balances);
            setIsLoadingBalances(false);
        }
        fetchBalances()
    }, [address, doUpdateBalances]);

    return (
        <AssetsContext.Provider value={{
            assetsMap,
            updateAssets,
            refreshAssetsAfterTx,
            marketsMap,
            updateMarkets,
            isLoading,
            marketsDataMap,
            updateMarketsData,
            balancesMap,
            updateBalances,
            ibcChains,
            usdPricesMap,
            isLoadingPrices,
            epochs,
            updateEpochs,
            connectionType,
            updateConnectionType,
            updateLiquidityPools,
            poolsMap,
            poolsDataMap,
            nextBurn,
            updateNextBurn,
            burnHistory,
            updateBurnHistory,
            settingsVersion,
            setSettingsVersion,
        } as AssetsContextType}>
            {children}
        </AssetsContext.Provider>
    );
}
