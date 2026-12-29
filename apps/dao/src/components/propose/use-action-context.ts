import {useAssets, useDaoActionContext, type ActionContext, type DaoView, type Relations} from '@bze/bze-ui-kit';
import {useCoinFormat} from '@/components/dao/page/use-coin-format';

/** What the registry's entries read about a DAO (ui-kit's `useDaoActionContext`), with the app's token knowledge. */
export function useActionContext(view: DaoView, relations: Relations, runsNow = false): ActionContext | null {
    const {getAsset, assets} = useAssets();
    const {ticker} = useCoinFormat();
    return useDaoActionContext(view, relations, {assets, getAsset, ticker}, runsNow);
}
