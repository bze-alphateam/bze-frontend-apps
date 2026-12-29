'use client';

import {useAssets, useAssetsValue, useDaoCoinFormat} from "@bze/bze-ui-kit";

/** Coins for people, with the app's known assets (see ui-kit's `useDaoCoinFormat`). */
export function useCoinFormat() {
    const {getAsset, denomTicker} = useAssets();
    const {denomUsdValue} = useAssetsValue();

    return useDaoCoinFormat({getAsset, denomTicker, denomUsdValue});
}
