import {type BrandingColors, DEFAULT_DENOM_BRANDING, type DenomBranding, readDenomBranding} from "@bze/bze-ui-kit/server";

import type {TokenHeadData, TokenHeadSource} from "@/lib/token-site/metadata";
import {isSafeSvg, MAX_SVG_BYTES} from "@/lib/token-site/safe-svg";

/**
 * The token page's share card (og:image, twitter:image): the token's logo, name and ticker in its
 * brand kit, drawn by the `/token/og?denom=&v=` route. Everything it reads comes in through the
 * interfaces below, so the route and the page head can be tested with mocks and no network.
 * Names, tickers and logos are set by token creators, so none of them is trusted.
 */

/** The card's size, as platforms want it for a large preview. */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** Share cards sit on dark feeds more often than light ones, so they use the kit's dark palette. */
const CARD_PALETTE = "dark" as const;

/** Bump when the card's layout changes, so platforms drop the cards they cached under the old one. */
const CARD_LAYOUT = "2";

/** What the card draws. `name` and `ticker` hold only characters the bundled font draws. */
export interface TokenCard {
    name: string;
    /** May be empty: a ticker with nothing the font draws is left off the card. */
    ticker: string;
    /** The registry logo, already checked as safe to fetch; `undefined` draws a monogram. */
    logoUrl?: string;
    colors: BrandingColors;
}

/** The token's registry logo URL: resolves `undefined` when it has none, rejects when the lookup fails. */
export interface TokenLogoSource {
    get(denom: string): Promise<string | undefined>;
}

/** The token's brand kit: resolves `undefined` when it has none, rejects when the lookup fails. */
export interface TokenBrandingSource {
    get(denom: string): Promise<DenomBranding | undefined>;
}

/** The sources the card needs besides the page head's bank metadata. */
export interface TokenArtSources {
    logo: TokenLogoSource;
    branding: TokenBrandingSource;
}

/**
 * Fetches a logo for the renderer: a `data:` URI of an image the renderer may draw, `undefined`
 * for a logo that is refused (format, size, dimensions, gone), and rejects when the fetch fails.
 */
export interface LogoLoader {
    load(url: string): Promise<string | undefined>;
}

/** Accepted logos kept between renders, as `data:` URIs by URL. */
export interface LogoCache {
    get(url: string): string | undefined;
    set(url: string, dataUri: string): void;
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
 * `raw` when it is a logo URL the server may fetch: https, a DNS host name (no IP address, no
 * localhost or internal name, trailing dots ignored), no credentials and no port. Anything else
 * is dropped and the card draws its monogram.
 */
function safeLogoUrl(raw: unknown): string | undefined {
    if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_LOGO_URL_LENGTH) {
        return undefined;
    }

    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return undefined;
    }

    const host = url.hostname.replace(/\.+$/, "");
    if (url.protocol !== "https:" || url.username || url.password || url.port || !host.includes(".")) {
        return undefined;
    }

    return BLOCKED_HOST.test(host) ? undefined : raw;
}

const trimBase = (url: string) => url.replace(/\/+$/, "");

/**
 * The logo BZE Scan's asset list gives the denom (GET /api/v1/registry/assets/{denom}), the same
 * list the apps build their assets from. Cached for `revalidate` seconds; a slow Scan gives up
 * after `timeoutMs`. An asset Scan does not know (404) or a logo that is null or unsafe is "no
 * logo"; any other failure rejects.
 */
export function scanTokenLogoSource(explorerUrl: string, {fetchFn = fetch, revalidate = 600, timeoutMs = 3000}: FetchOptions = {}): TokenLogoSource {
    const base = trimBase(explorerUrl);

    return {
        async get(denom) {
            if (!base || !isCardDenom(denom)) {
                return undefined;
            }

            const resp = await fetchFn(`${base}/api/v1/registry/assets/${encodeURIComponent(denom)}`, {
                next: {revalidate},
                signal: AbortSignal.timeout(timeoutMs),
            } as RequestInit);
            if (resp.status === 404) {
                return undefined;
            }
            if (!resp.ok) {
                throw new Error(`Scan answered ${resp.status}`);
            }

            return safeLogoUrl(((await resp.json()) as {logo?: unknown} | null)?.logo);
        },
    };
}

/**
 * The denom's brand kit from the chain (x/tokenfactory `denom_branding`, the route ui-kit's
 * `getDenomBranding` reads). No kit (404), a node without the route (501) and an invalid kit are
 * "no kit", drawn in the default colours; any other failure rejects.
 */
export function restTokenBrandingSource(restUrl: string, {fetchFn = fetch, revalidate = 300, timeoutMs = 3000}: FetchOptions = {}): TokenBrandingSource {
    const base = trimBase(restUrl);

    return {
        async get(denom) {
            if (!base || !isCardDenom(denom)) {
                return undefined;
            }

            const resp = await fetchFn(`${base}/bze/tokenfactory/denom_branding?denom=${encodeURIComponent(denom)}`, {
                next: {revalidate},
                signal: AbortSignal.timeout(timeoutMs),
            } as RequestInit);
            if (resp.status === 404 || resp.status === 501) {
                return undefined;
            }
            if (!resp.ok) {
                throw new Error(`the node answered ${resp.status}`);
            }

            return readDenomBranding(((await resp.json()) as {branding?: unknown} | null)?.branding) ?? undefined;
        },
    };
}

/** The production sources: the chain's REST endpoint for the kit, BZE Scan for the logo. */
export const restTokenArtSources = (restUrl: string, explorerUrl: string): TokenArtSources => ({
    logo: scanTokenLogoSource(explorerUrl),
    branding: restTokenBrandingSource(restUrl),
});

// The bundled font (next/og's Geist) draws printable ASCII, Latin-1 and Cyrillic. For any other
// character next/og would fetch a font or an emoji image from the internet, so the card never
// draws one: accented letters keep their base letter, everything else is dropped. The soft hyphen
// and the © ® signs (emoji to the renderer) are dropped too.
const DRAWABLE = /^[\u0020-\u007e\u00a0-\u00a8\u00aa-\u00ac\u00af-\u00ff\u0400-\u045f]$/u;

const drawableChar = (char: string): string =>
    DRAWABLE.test(char) ? char : Array.from(char.normalize("NFD")).filter((part) => DRAWABLE.test(part)).join("");

/** `text` with only what the bundled font draws, whitespace collapsed. */
const drawable = (text: string): string =>
    Array.from(text.replace(/\s+/gu, " "))
        .map(drawableChar)
        .join("")
        .replace(/ {2,}/g, " ")
        .trim();

/**
 * The monogram a card without a logo draws: up to three letters or digits of the ticker (else the
 * name), upper-cased first and then filtered, because upper-casing can leave the font (µ → Μ).
 */
export const cardMonogram = ({ticker, name}: TokenCard): string =>
    Array.from((ticker || name).toUpperCase())
        .filter((char) => /[\p{L}\p{N}]/u.test(char) && DRAWABLE.test(char))
        .slice(0, 3)
        .join("") || "?";

/** A card's texts: a name with nothing drawable falls back to the ticker, then to "Token". */
function cardTexts(head: TokenHeadData): {name: string; ticker: string} {
    const ticker = drawable(head.ticker);
    return {name: drawable(head.name) || ticker || "Token", ticker};
}

interface ReadCard {
    card: TokenCard;
    /** A lookup failed, so the card may differ from the token's real one. */
    degraded: boolean;
}

async function readLookup<T>(read: Promise<T | undefined>): Promise<{value?: T; failed: boolean}> {
    try {
        return {value: await read, failed: false};
    } catch {
        return {value: undefined, failed: true};
    }
}

async function readCard(denom: string, head: TokenHeadData, art: TokenArtSources): Promise<ReadCard> {
    const [logo, kit] = await Promise.all([readLookup(art.logo.get(denom)), readLookup(art.branding.get(denom))]);

    return {
        card: {
            ...cardTexts(head),
            logoUrl: safeLogoUrl(logo.value),
            colors: (kit.value ?? DEFAULT_DENOM_BRANDING)[CARD_PALETTE],
        },
        degraded: logo.failed || kit.failed,
    };
}

/** The card of a token whose head is known; a missing logo or kit (or a failed read) only changes how it is drawn. */
export async function tokenCard(denom: string, head: TokenHeadData, art: TokenArtSources): Promise<TokenCard> {
    return (await readCard(denom, head, art)).card;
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

/** The card's version, built from everything it draws: platforms cache a share image by its URL. */
function cardVersion({name, ticker, logoUrl, colors}: TokenCard): string {
    return fnv1a([CARD_LAYOUT, name, ticker, logoUrl ?? "", colors.background, colors.text, colors.primary, colors.secondary].join("\n"));
}

/** The card's URL, relative to `metadataBase`: the only URL the route draws the card at. */
export const tokenCardPath = (denom: string, card: TokenCard) =>
    `/token/og?denom=${encodeURIComponent(denom)}&v=${cardVersion(card)}`;

/**
 * Accepted logos in memory, bounded by entry count and total size (oldest out first), each kept
 * for `ttlMs`. Logos are fetched with `no-store` (Next's data cache would read a whole body before
 * the size cap applies), so this is their only cache.
 */
export function memoryLogoCache({maxEntries = 64, maxChars = 4 * 1024 * 1024, ttlMs = 60 * 60 * 1000, now = Date.now}: {
    maxEntries?: number;
    maxChars?: number;
    ttlMs?: number;
    now?: () => number;
} = {}): LogoCache {
    const entries = new Map<string, {dataUri: string; expires: number}>();
    let size = 0;

    const drop = (url: string) => {
        const entry = entries.get(url);
        if (entry) {
            size -= entry.dataUri.length;
            entries.delete(url);
        }
    };

    return {
        get(url) {
            const entry = entries.get(url);
            if (!entry) {
                return undefined;
            }
            if (entry.expires <= now()) {
                drop(url);
                return undefined;
            }
            return entry.dataUri;
        },
        set(url, dataUri) {
            drop(url);
            if (dataUri.length > maxChars) {
                return;
            }
            entries.set(url, {dataUri, expires: now() + ttlMs});
            size += dataUri.length;
            for (const oldest of entries.keys()) {
                if (entries.size <= maxEntries && size <= maxChars) {
                    break;
                }
                drop(oldest);
            }
        },
    };
}

const MAX_LOGO_BYTES = 512 * 1024;
/** Registry logos are at most 1024 px a side today; anything far bigger costs too much to draw. */
const MAX_LOGO_SIDE = 2048;

type ImageInfo = {type: "image/png" | "image/jpeg"; width: number; height: number} | {type: "image/svg+xml"};

const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

// Start-of-frame markers, which carry a JPEG's size (not DHT C4, JPG C8 or DAC CC).
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function jpegSize(b: Uint8Array): {width: number; height: number} | undefined {
    let i = 2;
    while (i + 9 < b.length) {
        if (b[i] !== 0xff) {
            return undefined;
        }
        const marker = b[i + 1];
        if (marker === 0xff) {
            i++;
            continue;
        }
        if (JPEG_SOF.has(marker)) {
            return {height: u16(b, i + 5), width: u16(b, i + 7)};
        }
        // End of image, start of scan, or a marker that has no length (TEM, RSTn, a second SOI)
        // before the frame: not a JPEG we read the size of, so it is refused.
        if (marker === 0xd9 || marker === 0xda || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
            return undefined;
        }
        const length = u16(b, i + 2);
        if (length < 2) {
            return undefined;
        }
        i += 2 + length;
    }
    return undefined;
}

/**
 * The image's type (and a raster's size), told by its bytes: hosts like raw GitHub send images as
 * text/plain. PNG and JPEG, and SVG only inside the allow-list of `isSafeSvg` (the registry's VDL
 * logo is one).
 */
function imageInfo(b: Uint8Array): ImageInfo | undefined {
    if (b.length >= 24 && u32(b, 0) === 0x89504e47 && u32(b, 4) === 0x0d0a1a0a && u32(b, 12) === 0x49484452) {
        return {type: "image/png", width: u32(b, 16), height: u32(b, 20)};
    }
    if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
        const size = jpegSize(b);
        return size && {type: "image/jpeg", ...size};
    }
    if (b.length <= MAX_SVG_BYTES) {
        let text: string;
        try {
            text = new TextDecoder("utf-8", {fatal: true}).decode(b);
        } catch {
            return undefined;
        }
        return isSafeSvg(text) ? {type: "image/svg+xml"} : undefined;
    }
    return undefined;
}

async function readCapped(resp: Response, maxBytes: number): Promise<Uint8Array | undefined> {
    const declared = Number(resp.headers.get("content-length"));
    if (declared > maxBytes || !resp.body) {
        await resp.body?.cancel();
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
 * Fetches a logo for the renderer: https only, `no-store` (so nothing but this code reads the
 * body, and the size cap holds), no redirects (one could point anywhere), capped in time, bytes and
 * pixels. PNG, JPEG and allow-listed SVG are drawn. The renderer gets the bytes as a `data:` URI, so it never
 * fetches anything itself. Accepted logos are kept in `cache`.
 */
export function httpLogoLoader({
    fetchFn = fetch,
    timeoutMs = 3000,
    maxBytes = MAX_LOGO_BYTES,
    maxSide = MAX_LOGO_SIDE,
    cache = memoryLogoCache(),
}: Omit<FetchOptions, "revalidate"> & {maxBytes?: number; maxSide?: number; cache?: LogoCache} = {}): LogoLoader {
    return {
        async load(raw) {
            const url = safeLogoUrl(raw);
            if (!url) {
                return undefined;
            }

            const cached = cache.get(url);
            if (cached) {
                return cached;
            }

            const resp = await fetchFn(url, {cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs)});
            if (resp.status === 404 || resp.status === 410) {
                await resp.body?.cancel();
                return undefined;
            }
            if (!resp.ok) {
                await resp.body?.cancel();
                throw new Error(`the logo host answered ${resp.status}`);
            }

            const bytes = await readCapped(resp, maxBytes);
            const info = bytes && imageInfo(bytes);
            if (!bytes || !info || (info.type !== "image/svg+xml" && (info.width < 1 || info.height < 1 || info.width > maxSide || info.height > maxSide))) {
                return undefined;
            }

            const dataUri = `data:${info.type};base64,${Buffer.from(bytes).toString("base64")}`;
            cache.set(url, dataUri);
            return dataUri;
        },
    };
}

/** A drawn card at its own versioned URL: the URL changes with what it draws, so caches may keep it long. */
const CARD_CACHE_CONTROL = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
/** Redirects, the default image and cards drawn after a failed lookup: kept briefly, so a passing failure heals. */
const SHORT_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

export interface TokenCardHandlerDeps {
    head: TokenHeadSource;
    art: TokenArtSources;
    logos: LogoLoader;
    renderer: CardRenderer;
    /** Where anything without a card goes: the site's versioned share image. */
    fallbackUrl: string;
}

const safely = async <T>(read: Promise<T | undefined>): Promise<T | undefined> => {
    try {
        return await read;
    } catch {
        return undefined;
    }
};

/**
 * `GET /token/og?denom=&v=`: the token's card as a PNG, drawn only at its own URL (`tokenCardPath`).
 * Any other `v`, a missing one or any other parameter redirects there, so made-up URLs never cost a
 * render. A denom without a card (not a factory denom, no bank metadata) and any failure redirect
 * to the site's share image, never an error page. A logo that cannot be fetched or drawn gives the
 * monogram. Only a card drawn with every lookup answered is cached long.
 */
export function createTokenCardHandler({head, art, logos, renderer, fallbackUrl}: TokenCardHandlerDeps): (request: Request) => Promise<Response> {
    // Relative on purpose: behind the proxy the request's own origin is not the public one.
    const redirect = (location: string) => new Response(null, {status: 302, headers: {Location: location, "Cache-Control": SHORT_CACHE_CONTROL}});

    const png = (bytes: ArrayBuffer, cacheControl: string) =>
        new Response(bytes, {status: 200, headers: {"Content-Type": "image/png", "Cache-Control": cacheControl}});

    return async (request) => {
        try {
            const params = new URL(request.url).searchParams;
            const denoms = params.getAll("denom");
            const denom = denoms.length === 1 ? denoms[0] : undefined;
            if (!isCardDenom(denom)) {
                return redirect(fallbackUrl);
            }

            const data = await safely(head.get(denom));
            if (!data) {
                return redirect(fallbackUrl);
            }

            const {card, degraded} = await readCard(denom, data, art);
            // Exactly `denom` and the current `v`, as tokenCardPath writes them, or a redirect there.
            // Only a card read with every lookup answered is redirected: a failed lookup gives another
            // version for a while, so redirecting then would send the good URL to the degraded one and,
            // once it heals, back again, both cached. A degraded card is drawn wherever it is asked
            // for, cached briefly, so no two URLs ever redirect to each other.
            const versions = params.getAll("v");
            if (!degraded && ([...params.keys()].length !== 2 || versions.length !== 1 || versions[0] !== cardVersion(card))) {
                return redirect(tokenCardPath(denom, card));
            }

            let logo: string | undefined;
            let logoFailed = false;
            if (card.logoUrl) {
                try {
                    logo = await logos.load(card.logoUrl);
                } catch {
                    logoFailed = true;
                }
            }

            if (logo) {
                try {
                    return png(await renderer.render(card, logo), degraded ? SHORT_CACHE_CONTROL : CARD_CACHE_CONTROL);
                } catch {
                    // A logo the renderer chokes on: draw the monogram instead, cached briefly.
                    logoFailed = true;
                }
            }

            return png(await renderer.render(card, undefined), degraded || logoFailed ? SHORT_CACHE_CONTROL : CARD_CACHE_CONTROL);
        } catch {
            return redirect(fallbackUrl);
        }
    };
}
