'use client';

import type {DaoCoin, DaoParams} from '../types/dao';
import {daoCreationFeeText} from '../utils/dao/create';
import {useAssets} from './useAssets';
import {useFeeEstimate, type UseFeeEstimateResult} from './useFeeEstimate';
import {useGasFeeEstimate, type UseGasFeeEstimateResult} from './useGasFeeEstimate';
import {useTxFeeDenom} from './useTxFeeDenom';

export interface DaoCreationFee {
    /** The module's creation fee, in the denom the params name. */
    fee: DaoCoin;
    hasFee: boolean;
    /** The network fee of creating a DAO. */
    gas: UseGasFeeEstimateResult;
    estimate: UseFeeEstimateResult;
    /** What the chain will really take the fee in: the fee token or BZE. */
    payDenom: string;
    /** The fee in words. */
    text: ReturnType<typeof daoCreationFeeText>;
    /** Neither the fee token nor BZE covers the fee. False while that is not known. */
    cannotPay: boolean;
}

/** What a wallet pays to create a DAO, and whether it can. */
export function useDaoCreationFee(params: DaoParams): DaoCreationFee {
    const {denomTicker, denomDecimals} = useAssets();
    const fee = params.dao_creation_fee;
    const hasFee = /[1-9]/.test(fee.amount);
    const gas = useGasFeeEstimate('create-dao');
    const estimate = useFeeEstimate(hasFee ? {denom: fee.denom, amount: fee.amount} : undefined, {gasFee: gas.estimate});
    const {denom: txFeeDenom} = useTxFeeDenom();

    return {
        fee,
        hasFee,
        gas,
        estimate,
        payDenom: estimate.resolvedFee?.denom ?? fee.denom,
        text: daoCreationFeeText({fee, destination: params.dao_creation_fee_destination, txFeeDenom, decimalsOf: denomDecimals, tickerOf: denomTicker}),
        cannotPay: hasFee && !estimate.isLoading && estimate.method === 'insufficient',
    };
}
