import {showLandedToast, useToast} from '@bze/bze-ui-kit';

/** The success toast of a transaction a re-check found on chain (ui-kit's `showLandedToast`), on this app's toaster. */
export function useLandedToast(): (hash: string | null) => void {
    const {toast} = useToast();
    return (hash) => showLandedToast(toast, hash);
}
