import {useEffect, useState} from "react";

import {readDenomAuthority} from "@/lib/token-site/denom-authority";

export interface DenomAuthority {
    denom: string;
    /** '' = renounced; undefined = the query failed. */
    admin?: string;
    /** Whether minting is still on. */
    mintable?: boolean;
}

/**
 * The tokenfactory admin of `denom` and whether it can still mint, read from the chain: undefined
 * until known. A failed query gives an authority with `admin` undefined. An empty `denom` asks nothing.
 */
export function useDenomAuthority(denom: string): DenomAuthority | undefined {
    const [state, setState] = useState<DenomAuthority | undefined>(undefined);

    useEffect(() => {
        if (!denom) return;
        let cancelled = false;
        readDenomAuthority(denom).then((authority) => {
            if (!cancelled) setState({denom, admin: authority?.admin, mintable: authority?.mintable});
        });

        return () => { cancelled = true; };
    }, [denom]);

    return denom && state?.denom === denom ? state : undefined;
}
