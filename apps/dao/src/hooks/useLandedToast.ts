import {getExplorerTxURL, openExternalLink, TxStatus, useToast} from '@bze/bze-ui-kit';

/**
 * The success toast of a transaction a re-check found on chain: the one ui-kit shows when a transaction lands, which never
 * showed for this one because the signing client had stopped waiting. Without a hash there is nothing to open in the Explorer.
 */
export function useLandedToast(): (hash: string | null) => void {
    const {toast} = useToast();
    return (hash) => {
        if (hash) toast.clickableSuccess(TxStatus.Successful, () => openExternalLink(getExplorerTxURL(hash)), 'View on Explorer');
        else toast.success(TxStatus.Successful);
    };
}
