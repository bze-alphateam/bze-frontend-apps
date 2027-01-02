import type {Metadata} from "next";

import {appRobots} from "@bze/bze-ui-kit/server";

import {SITE_DESCRIPTION, SITE_NAME, SITE_OG_IMAGE, SITE_TITLE} from "@/lib/site-head";
import {CARD_HEIGHT, CARD_WIDTH, isCardDenom, type TokenArtSources, tokenCard, tokenCardPath} from "@/lib/token-site/share-card";

/** What a token page's head needs from the chain's bank denom metadata. */
export interface TokenHeadData {
    name: string;
    ticker: string;
    description: string;
}

/** Where the token page reads its head data from. `undefined` = no metadata for the denom (or the lookup failed). */
export interface TokenHeadSource {
    get(denom: string): Promise<TokenHeadData | undefined>;
}

const DESCRIPTION_MAX = 200;

/** The page's own URL, relative to `metadataBase`; the denom is a query value, so its slashes are encoded. */
export const tokenPagePath = (denom: string) => `/token?denom=${encodeURIComponent(denom)}`;

interface BankMetadata {
    name?: string;
    symbol?: string;
    display?: string;
    description?: string;
}

/**
 * Reads bank denom metadata over REST: `denoms_metadata_by_query_string`, because factory denoms
 * carry slashes that break the path-param form. The answer is cached for `revalidate` seconds so
 * shared links don't hit the node on every view, and a slow node gives up after `timeoutMs`.
 */
export function restTokenHeadSource(
    restUrl: string,
    {fetchFn = fetch, revalidate = 300, timeoutMs = 3000}: {fetchFn?: typeof fetch; revalidate?: number; timeoutMs?: number} = {},
): TokenHeadSource {
    const base = restUrl.replace(/\/+$/, "");

    return {
        async get(denom) {
            if (!base) {
                return undefined;
            }

            try {
                const resp = await fetchFn(
                    `${base}/cosmos/bank/v1beta1/denoms_metadata_by_query_string?denom=${encodeURIComponent(denom)}`,
                    {next: {revalidate}, signal: AbortSignal.timeout(timeoutMs)} as RequestInit,
                );
                if (!resp.ok) {
                    return undefined;
                }

                const meta = ((await resp.json()) as {metadata?: BankMetadata}).metadata;
                const ticker = (meta?.symbol || meta?.display || "").toUpperCase();
                if (!meta?.name || !ticker) {
                    return undefined;
                }

                return {name: meta.name, ticker, description: (meta.description ?? "").trim()};
            } catch {
                return undefined;
            }
        },
    };
}

function pageDescription({name, ticker, description}: TokenHeadData): string {
    const pitch = `Stake, earn and burn ${ticker} on the BeeZee blockchain.`;
    if (!description) {
        return `${name} (${ticker}) on BeeZee Communities. ${pitch}`;
    }

    const text = `${description.replace(/[.\s]+$/, "")}. ${pitch}`;
    return text.length <= DESCRIPTION_MAX ? text : `${text.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…`;
}

/** A page under the token's site (Activity, a transaction, a holder): its name in the tab and its own URL. */
export interface TokenSubpage {
    /** Put before the token in the title: "Activity · CoinTrunk (CTR) | BeeZee Communities". */
    title: string;
    /** The page's own URL, relative to `metadataBase`. */
    path: string;
}

/**
 * The token page's head. A known token gets its own title, description and canonical URL (OG and
 * Twitter follow); anything that isn't a factory denom has no site and is kept out of search; a
 * factory denom without metadata keeps the site-wide texts with its own URL. A page under the token's
 * site passes `page`: the same head, its name before the token's and its own URL. With `art`, a known
 * token shares its own card (`/token/og`, versioned by what it draws); without it, or for a token
 * without metadata, the site's share image.
 */
export async function tokenPageMetadata(denom: string | undefined, source: TokenHeadSource, page?: TokenSubpage, art?: TokenArtSources): Promise<Metadata> {
    if (!denom || !denom.startsWith("factory/")) {
        // Never looser than the build: on testnet this is noindex, nofollow too.
        return {robots: appRobots({index: false, follow: true})};
    }

    const url = page?.path ?? tokenPagePath(denom);
    const head = await source.get(denom);
    if (!head) {
        // openGraph replaces the layout's whole block, so it repeats the site-wide texts.
        return {
            alternates: {canonical: url},
            openGraph: {type: "website", siteName: SITE_NAME, url, title: SITE_TITLE, description: SITE_DESCRIPTION, images: [SITE_OG_IMAGE]},
        };
    }

    const title = `${page ? `${page.title} · ` : ""}${head.name} (${head.ticker}) | ${SITE_NAME}`;
    const description = pageDescription(head);
    // Only denoms the card route draws get its URL; anything else would land on the default image anyway.
    const image = art && isCardDenom(denom)
        ? {url: tokenCardPath(denom, await tokenCard(denom, head, art)), width: CARD_WIDTH, height: CARD_HEIGHT, alt: `${head.name} (${head.ticker}) on ${SITE_NAME}`}
        : SITE_OG_IMAGE;

    return {
        title,
        description,
        alternates: {canonical: url},
        openGraph: {
            type: "website",
            siteName: SITE_NAME,
            url,
            title,
            description,
            images: [image],
        },
        twitter: {card: "summary_large_image", title, description, images: [image.url]},
    };
}

