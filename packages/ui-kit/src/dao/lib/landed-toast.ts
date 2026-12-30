import {getExplorerTxURL} from '../../constants/chain';
import type {useToast} from '../../hooks/useToast';
import {TxStatus} from '../../hooks/useTx';
import {openExternalLink} from '../../utils/functions';

/** The part of ui-kit's `useToast` the landed toast needs. */
export type LandedToaster = Pick<ReturnType<typeof useToast>['toast'], 'clickableSuccess' | 'success'>;

/**
 * The success toast of a transaction a re-check found on chain: the one ui-kit shows when a transaction lands, which never
 * showed for this one because the signing client had stopped waiting. Without a hash there is nothing to open in the Explorer.
 */
export function showLandedToast(toast: LandedToaster, hash: string | null): void {
    if (hash) toast.clickableSuccess(TxStatus.Successful, () => openExternalLink(getExplorerTxURL(hash)), 'View on Explorer');
    else toast.success(TxStatus.Successful);
}
