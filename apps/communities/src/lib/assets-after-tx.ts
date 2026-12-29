import {type Asset, TOKEN_LOGO_PLACEHOLDER, truncateDenom} from "@bze/bze-ui-kit";

/** Nothing named it: what an asset is called before its metadata is read. */
const isUnnamed = (text: string | undefined, denom: string): boolean => !text || text === truncateDenom(denom);

/** `next` with what it is missing taken from the asset shown before: a failed read must not make a token anonymous. */
function keepKnown(previous: Asset, next: Asset): Asset {
    // Without a ticker of its own no metadata was read, and 0 decimals and no description only mean that.
    const unread = isUnnamed(next.ticker, next.denom);
    return {
        ...next,
        name: isUnnamed(next.name, next.denom) ? previous.name : next.name,
        ticker: unread ? previous.ticker : next.ticker,
        decimals: unread && !next.decimals ? previous.decimals : next.decimals,
        description: unread ? next.description ?? previous.description : next.description,
        logo: !next.logo || next.logo === TOKEN_LOGO_PLACEHOLDER ? previous.logo : next.logo,
        IBCData: next.IBCData ?? previous.IBCData,
        // Built without BZE Scan's list: what Scan said of it still holds.
        ...(previous.scan && !next.scan ? {scan: previous.scan, verified: previous.verified, stable: previous.stable} : {}),
    };
}

/**
 * The assets to show after a transaction that changed `denom`: the ones just read, none of them worse than what is
 * on screen. An empty read (the node didn't answer) changes nothing.
 */
export function assetsAfterTx(previous: Map<string, Asset>, read: Map<string, Asset>, denom: string): Map<string, Asset> {
    if (read.size === 0) return previous;

    const merged = new Map<string, Asset>();
    for (const [key, next] of read) {
        const known = previous.get(key);
        if (!known) merged.set(key, next);
        // The transaction didn't change it: only its supply and its halt are the chain's to say.
        else if (key !== denom && known.scan && !next.scan) merged.set(key, {...known, supply: next.supply, halted: next.halted});
        else merged.set(key, keepKnown(known, next));
    }
    // Burned to the last unit it leaves the chain's supply list, and still has a page.
    const changed = previous.get(denom);
    if (changed && !merged.has(denom)) merged.set(denom, {...changed, supply: BigInt(0)});

    return merged;
}
