import {type BrandingColors, DEFAULT_DENOM_BRANDING, type DenomBranding, readDenomBranding} from "@bze/bze-ui-kit/server";

import type {TokenHeadData, TokenHeadSource} from "@/lib/token-site/metadata";

/**
 * The token page's share card (og:image, twitter:image): the token's logo, name and ticker in its
 * brand kit, drawn by the `/token/og?denom=` route. Everything it reads comes in through the
 * interfaces below, so the route and the page head can be tested with mocks and no network.
 */

/** The card's size, as platforms want it for a large preview. */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** Share cards sit on dark feeds more often than light ones, so they use the kit's dark palette. */
export const CARD_PALETTE = "dark" as const;

/** Bump when the card's layout changes, so platforms drop the cards they cached under the old one. */
const CARD_LAYOUT = "1";

/** What the card draws. */
export interface TokenCard {
    name: string;
    ticker: string;
    /** The registry logo, already checked by `safeLogoUrl`; `undefined` draws a monogram of the ticker. */
    logoUrl?: string;
    colors: BrandingColors;
}

/** Where the token's registry logo URL comes from. `undefined` = no logo (or the lookup failed). */
export interface TokenLogoSource {
    get(denom: string): Promise<string | undefined>;
}

/** Where the token's brand kit comes from. `undefined` = no kit (or the lookup failed). */
export interface TokenBrandingSource {
    get(denom: string): Promise<DenomBranding | undefined>;
}

/** The sources the card needs besides the page head's bank metadata. */
export interface TokenArtSources {
    logo: TokenLogoSource;
    branding: TokenBrandingSource;
}

/** Fetches a logo for the renderer: a `data:` URI of a format the renderer draws, or `undefined`. */
export interface LogoLoader {
    load(url: string): Promise<string | undefined>;
}

/** Draws the card to PNG bytes; rejects when it cannot. */
export interface CardRenderer {
    render(card: TokenCard, logo: string | undefined): Promise<ArrayBuffer>;
}

interface FetchOptions {
    fetchFn?: typeof fetch;
    revalidate?: number;
    timeoutMs?: number;
}

const MAX_DENOM_LENGTH = 128;
// factory/<bech32 creator>/<subdenom>: checked before any upstream read, which only ever sees it encoded.
const CARD_DENOM = /^factory\/bze1[a-z0-9]{1,90}\/[a-zA-Z0-9._:/-]{1,64}$/;

/** Whether `denom` is a factory denom a card may be drawn for. */
export const isCardDenom = (denom: string | null | undefined): denom is string =>
    !!denom && denom.length <= MAX_DENOM_LENGTH && CARD_DENOM.test(denom);

const MAX_LOGO_URL_LENGTH = 512;
const BLOCKED_HOST = /(^localhost$|\.localhost$|\.local$|\.internal$|^\d+(\.\d+){0,3}$|^\[|:)/i;

/**
 * `raw` when it is a logo URL the server may fetch: http(s), a DNS host name (no IP address, no
 * localhost or internal name), no credentials and no port. Registry logos are set by third
 * parties, so anything else is dropped and the card draws its monogram.
 */
export function safeLogoUrl(raw: unknown): string | undefined {
    if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_LOGO_URL_LENGTH) {
        return undefined;
    }

    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return undefined;
    }

    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password || url.port || !url.hostname.includes(".")) {
        return undefined;
    }

    return BLOCKED_HOST.test(url.hostname) ? undefined : raw;
}

const trimBase = (url: string) => url.replace(/\/+$/, "");

/**
 * The logo BZE Scan's asset list gives the denom (GET /api/v1/registry/assets/{denom}), the same
 * list the apps build their assets from. Cached for `revalidate` seconds; a slow Scan gives up
 * after `timeoutMs`.
 */
export function scanTokenLogoSource(explorerUrl: string, {fetchFn = fetch, revalidate = 600, timeoutMs = 3000}: FetchOptions = {}): TokenLogoSource {
    const base = trimBase(explorerUrl);

    return {
        async get(denom) {
            if (!base || !isCardDenom(denom)) {
                return undefined;
            }

            try {
                const resp = await fetchFn(`${base}/api/v1/registry/assets/${encodeURIComponent(denom)}`, {
                    next: {revalidate},
                    signal: AbortSignal.timeout(timeoutMs),
                } as RequestInit);
                if (!resp.ok) {
                    return undefined;
                }

                return safeLogoUrl(((await resp.json()) as {logo?: unknown} | null)?.logo);
            } catch {
                return undefined;
            }
        },
    };
}

/**
 * The denom's brand kit from the chain (x/tokenfactory `denom_branding`, the route ui-kit's
 * `getDenomBranding` reads). No kit (NotFound), a node without the route (501) or an invalid kit
 * all give `undefined`, so the card falls back to the default colours.
 */
export function restTokenBrandingSource(restUrl: string, {fetchFn = fetch, revalidate = 300, timeoutMs = 3000}: FetchOptions = {}): TokenBrandingSource {
    const base = trimBase(restUrl);

    return {
        async get(denom) {
            if (!base || !isCardDenom(denom)) {
                return undefined;
            }

            try {
                const resp = await fetchFn(`${base}/bze/tokenfactory/denom_branding?denom=${encodeURIComponent(denom)}`, {
                    next: {revalidate},
                    signal: AbortSignal.timeout(timeoutMs),
                } as RequestInit);
                if (!resp.ok) {
                    return undefined;
                }

                return readDenomBranding(((await resp.json()) as {branding?: unknown} | null)?.branding) ?? undefined;
            } catch {
                return undefined;
            }
        },
    };
}

/** The production sources: the chain's REST endpoint for the kit, BZE Scan for the logo. */
export const restTokenArtSources = (restUrl: string, explorerUrl: string): TokenArtSources => ({
    logo: scanTokenLogoSource(explorerUrl),
    branding: restTokenBrandingSource(restUrl),
});

const settle = async <T>(read: Promise<T | undefined>): Promise<T | undefined> => {
    try {
        return await read;
    } catch {
        return undefined;
    }
};

/** The card of a token whose head is known; a missing logo or kit only changes how it is drawn. */
export async function tokenCard(denom: string, head: TokenHeadData, art: TokenArtSources): Promise<TokenCard> {
    const [logoUrl, kit] = await Promise.all([settle(art.logo.get(denom)), settle(art.branding.get(denom))]);

    return {
        name: head.name,
        ticker: head.ticker,
        logoUrl: safeLogoUrl(logoUrl),
        colors: (kit ?? DEFAULT_DENOM_BRANDING)[CARD_PALETTE],
    };
}

/** The card of `denom`, or `undefined` when it gets none (not a factory denom, no bank metadata, a failed read). */
export async function loadTokenCard(denom: string | null | undefined, head: TokenHeadSource, art: TokenArtSources): Promise<TokenCard | undefined> {
    if (!isCardDenom(denom)) {
        return undefined;
    }

    const data = await settle(head.get(denom));
    return data ? tokenCard(denom, data, art) : undefined;
}

/** 32-bit FNV-1a as 8 hex digits: enough to tell two cards apart, and runs anywhere. */
function fnv1a(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }

    return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * The card's version, built from everything it draws. Platforms cache a share image by its URL, so
 * a new logo, name, ticker or kit must give a new URL.
 */
export function tokenCardVersion({name, ticker, logoUrl, colors}: TokenCard): string {
    return fnv1a([CARD_LAYOUT, name, ticker, logoUrl ?? "", colors.background, colors.text, colors.primary, colors.secondary].join("\n"));
}

/** The card's URL, relative to `metadataBase`. */
export const tokenCardPath = (denom: string, card: TokenCard) =>
    `/token/og?denom=${encodeURIComponent(denom)}&v=${tokenCardVersion(card)}`;

const MAX_LOGO_BYTES = 512 * 1024;

/** The `data:` type of the formats the renderer draws, told by the bytes (hosts like raw GitHub send SVG as text/plain). */
function imageType(bytes: Uint8Array): string | undefined {
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
        return "image/png";
    }
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return "image/jpeg";
    }

    const head = new TextDecoder().decode(bytes.subarray(0, 1024)).replace(/^\uFEFF/, "").trimStart();
    if (head.startsWith("<") && /<svg[\s>]/i.test(head)) {
        return "image/svg+xml";
    }

    return undefined;
}

async function readCapped(resp: Response, maxBytes: number): Promise<Uint8Array | undefined> {
    const declared = Number(resp.headers.get("content-length"));
    if (declared > maxBytes || !resp.body) {
        return undefined;
    }

    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const {done, value} = await reader.read();
        if (done) {
            break;
        }
        size += value.length;
        if (size > maxBytes) {
            await reader.cancel();
            return undefined;
        }
        chunks.push(value);
    }

    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
}

/**
 * Fetches a logo for the renderer, capped in time and size and without following redirects (a
 * redirect could point anywhere). Only PNG, JPEG and SVG are drawn; anything else is `undefined`.
 * The renderer gets the bytes as a `data:` URI, so it never fetches anything itself.
 */
export function httpLogoLoader({fetchFn = fetch, revalidate = 3600, timeoutMs = 3000, maxBytes = MAX_LOGO_BYTES}: FetchOptions & {maxBytes?: number} = {}): LogoLoader {
    return {
        async load(raw) {
            const url = safeLogoUrl(raw);
            if (!url) {
                return undefined;
            }

            try {
                const resp = await fetchFn(url, {redirect: "error", next: {revalidate}, signal: AbortSignal.timeout(timeoutMs)} as RequestInit);
                if (!resp.ok) {
                    return undefined;
                }

                const bytes = await readCapped(resp, maxBytes);
                const type = bytes ? imageType(bytes) : undefined;
                if (!bytes || !type) {
                    return undefined;
                }

                return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
            } catch {
                return undefined;
            }
        },
    };
}

/** A drawn card: its URL changes with what it draws, so caches may keep it long. */
export const CARD_CACHE_CONTROL = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
/** The default image, or a card drawn without the logo it should have: kept briefly, so a passing failure heals. */
export const FALLBACK_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

export interface TokenCardHandlerDeps {
    head: TokenHeadSource;
    art: TokenArtSources;
    logos: LogoLoader;
    renderer: CardRenderer;
    /** Where anything without a card goes: the site's versioned share image. */
    fallbackUrl: string;
}

/**
 * `GET /token/og?denom=`: the token's card as a PNG. A denom without a card (not a factory denom,
 * no bank metadata) and any failure redirect to the site's share image, never an error page. A logo
 * that cannot be fetched or drawn gives the monogram instead.
 */
export function createTokenCardHandler({head, art, logos, renderer, fallbackUrl}: TokenCardHandlerDeps): (request: Request) => Promise<Response> {
    // Relative on purpose: behind the proxy the request's own origin is not the public one.
    const fallback = () => new Response(null, {status: 302, headers: {Location: fallbackUrl, "Cache-Control": FALLBACK_CACHE_CONTROL}});

    const png = (bytes: ArrayBuffer, cacheControl: string) =>
        new Response(bytes, {status: 200, headers: {"Content-Type": "image/png", "Cache-Control": cacheControl}});

    return async (request) => {
        try {
            const card = await loadTokenCard(new URL(request.url).searchParams.get("denom"), head, art);
            if (!card) {
                return fallback();
            }

            const logo = card.logoUrl ? await settle(logos.load(card.logoUrl)) : undefined;
            if (logo) {
                try {
                    return png(await renderer.render(card, logo), CARD_CACHE_CONTROL);
                } catch {
                    // A logo the renderer chokes on: draw the monogram instead.
                }
            }

            return png(await renderer.render(card, undefined), card.logoUrl ? FALLBACK_CACHE_CONTROL : CARD_CACHE_CONTROL);
        } catch {
            return fallback();
        }
    };
}
