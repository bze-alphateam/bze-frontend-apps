import {beforeEach, describe, expect, it, vi} from "vitest";
import {DEFAULT_DENOM_BRANDING, type DenomBranding} from "@bze/bze-ui-kit/server";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import type {TokenHeadData, TokenHeadSource} from "./metadata";
import {
    type CardRenderer,
    createTokenCardHandler,
    httpLogoLoader,
    isCardDenom,
    type LogoLoader,
    memoryLogoCache,
    restTokenBrandingSource,
    scanTokenLogoSource,
    type TokenArtSources,
    tokenCard,
    tokenCardPath,
} from "./share-card";

forbidNetwork();

const VDL = "factory/bze13gzq40che93tgfm9kzmkpjamah5nj0j73pyhqk/uvdl";
const ENCODED = encodeURIComponent(VDL);
const LOGO = "https://raw.githubusercontent.com/cosmos/chain-registry/master/beezee/images/vdl.png";
const FALLBACK = "/images/og-image.png?v=0000000f";
const HEAD: TokenHeadData = {name: "Vidulum", ticker: "VDL", description: ""};
const KIT: DenomBranding = {
    font: "inter",
    light: {background: "#FFFFFF", text: "#000000", primary: "#123456", secondary: "#654321"},
    dark: {background: "#0A0A0A", text: "#FAFAFA", primary: "#ABCDEF", secondary: "#FEDCBA"},
};
const LONG_CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const SHORT_CACHE = "public, max-age=300, s-maxage=300";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {status});
const text = (value: string) => Uint8Array.from(Buffer.from(value));

/** A PNG header (signature + IHDR) of the given size; enough for the loader, which never decodes. */
function png(width: number, height: number, length = 33): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(length);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(b.buffer).setUint32(16, width);
    new DataView(b.buffer).setUint32(20, height);
    return b;
}

/** A JPEG with an APP0 segment, then a baseline SOF0 of the given size. */
function jpeg(width: number, height: number): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0, 0xff, 0xd9]);
    new DataView(b.buffer).setUint16(13, height);
    new DataView(b.buffer).setUint16(15, width);
    return b;
}

const dataUri = (type: string, body: Uint8Array) => `data:${type};base64,${Buffer.from(body).toString("base64")}`;

describe("isCardDenom", () => {
    it("takes factory denoms of a bze creator only", () => {
        expect(isCardDenom(VDL)).toBe(true);
        for (const denom of [undefined, null, "", "ubze", "ibc/ABC", "factory/cosmos1abc/uvdl", "factory/bze1abc/", `factory/bze1abc/${"u".repeat(200)}`, "factory/bze1abc/u?x=1"]) {
            expect(isCardDenom(denom)).toBe(false);
        }
    });
});

describe("scanTokenLogoSource", () => {
    it("reads the denom's logo from Scan's asset list, encoded, cached and with a timeout", async () => {
        const fetchFn = vi.fn().mockResolvedValue(json(200, {denom: VDL, logo: LOGO}));

        expect(await scanTokenLogoSource("https://scan.example/", {fetchFn}).get(VDL)).toBe(LOGO);
        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe(`https://scan.example/api/v1/registry/assets/${ENCODED}`);
        expect(init.next).toEqual({revalidate: 600});
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("drops a logo the server must not fetch", async () => {
        for (const logo of [
            "/images/token.svg", "file:///etc/passwd", "data:image/png;base64,AAAA",
            "http://logos.example.com/a.png", "https://localhost/a.png", "https://localhost./a.png", "https://127.0.0.1/a.png",
            "https://10.0.0.1/a.png", "https://[::1]/a.png", "https://2130706433/a.png", "https://metadata.internal./a.png",
            "https://printer.local/a.png", "https://logos.example.com:8443/a.png", "https://user:pass@logos.example.com/a.png",
            "https://intranet/a.png", `https://logos.example.com/${"a".repeat(600)}.png`, 42,
        ]) {
            const fetchFn = vi.fn().mockResolvedValue(json(200, {logo}));
            expect(await scanTokenLogoSource("https://scan.example", {fetchFn}).get(VDL)).toBeUndefined();
        }
    });

    it("says there is no logo for an asset Scan does not know or one without a logo", async () => {
        for (const resp of [json(404, {message: "no such asset"}), json(200, {logo: null})]) {
            expect(await scanTokenLogoSource("https://scan.example", {fetchFn: vi.fn().mockResolvedValue(resp)}).get(VDL)).toBeUndefined();
        }
    });

    it("rejects when Scan fails, so a failure is never taken for 'no logo'", async () => {
        const cases = [
            vi.fn().mockResolvedValue(json(503, {})),
            vi.fn().mockResolvedValue(new Response("not json", {status: 200})),
            vi.fn().mockRejectedValue(new Error("timeout")),
        ];

        for (const fetchFn of cases) {
            await expect(scanTokenLogoSource("https://scan.example", {fetchFn}).get(VDL)).rejects.toThrow();
        }
    });

    it("never calls out without an explorer URL or for a denom that gets no card", async () => {
        const fetchFn = vi.fn();

        expect(await scanTokenLogoSource("", {fetchFn}).get(VDL)).toBeUndefined();
        expect(await scanTokenLogoSource("https://scan.example", {fetchFn}).get("ubze")).toBeUndefined();
        expect(fetchFn).not.toHaveBeenCalled();
    });
});

describe("restTokenBrandingSource", () => {
    it("reads the denom's kit by query string, cached and with a timeout", async () => {
        const fetchFn = vi.fn().mockResolvedValue(json(200, {branding: KIT}));

        expect(await restTokenBrandingSource("https://rest.example/", {fetchFn}).get(VDL)).toEqual(KIT);
        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe(`https://rest.example/bze/tokenfactory/denom_branding?denom=${ENCODED}`);
        expect(init.next).toEqual({revalidate: 300});
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("says there is no kit when there is none, the node lacks the route or the kit is invalid", async () => {
        const cases = [
            json(404, {code: 5, message: "not found"}),
            json(501, {code: 12, message: "Not Implemented"}),
            json(200, {branding: {...KIT, dark: {...KIT.dark, primary: "red; background: url(x)"}}}),
        ];

        for (const resp of cases) {
            expect(await restTokenBrandingSource("https://rest.example", {fetchFn: vi.fn().mockResolvedValue(resp)}).get(VDL)).toBeUndefined();
        }
    });

    it("rejects when the node fails", async () => {
        for (const fetchFn of [vi.fn().mockResolvedValue(json(500, {})), vi.fn().mockRejectedValue(new Error("timeout"))]) {
            await expect(restTokenBrandingSource("https://rest.example", {fetchFn}).get(VDL)).rejects.toThrow();
        }
    });

    it("never calls out without a REST endpoint", async () => {
        const fetchFn = vi.fn();

        expect(await restTokenBrandingSource("", {fetchFn}).get(VDL)).toBeUndefined();
        expect(fetchFn).not.toHaveBeenCalled();
    });
});

describe("httpLogoLoader", () => {
    it("hands PNG and JPEG logos over as data URIs, told by their bytes", async () => {
        const cases: Array<[Uint8Array<ArrayBuffer>, string]> = [[png(400, 400), "image/png"], [jpeg(1024, 1024), "image/jpeg"]];

        for (const [body, type] of cases) {
            // raw GitHub sends every file as text/plain
            const fetchFn = vi.fn().mockResolvedValue(new Response(body, {headers: {"Content-Type": "text/plain"}}));
            expect(await httpLogoLoader({fetchFn}).load(LOGO)).toBe(dataUri(type, body));
        }
    });

    it("fetches past Next's data cache, without following redirects and with a timeout", async () => {
        const fetchFn = vi.fn().mockResolvedValue(new Response(png(64, 64)));

        await httpLogoLoader({fetchFn}).load(LOGO);
        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe(LOGO);
        expect(init.cache).toBe("no-store");
        expect(init.next).toBeUndefined();
        expect(init.redirect).toBe("error");
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("keeps an accepted logo for its cache time, then fetches it again", async () => {
        let clock = 1_000;
        const fetchFn = vi.fn().mockImplementation(async () => new Response(png(64, 64)));
        const loader = httpLogoLoader({fetchFn, cache: memoryLogoCache({ttlMs: 60_000, now: () => clock})});

        const first = await loader.load(LOGO);
        clock += 59_000;
        expect(await loader.load(LOGO)).toBe(first);
        expect(fetchFn).toHaveBeenCalledTimes(1);

        clock += 2_000;
        expect(await loader.load(LOGO)).toBe(first);
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it("keeps no more logos than its cache allows, by count and by size", async () => {
        const fetchFn = vi.fn().mockImplementation(async () => new Response(png(64, 64)));
        const urls = ["a", "b", "c"].map((name) => `https://logos.example.com/${name}.png`);

        const byCount = httpLogoLoader({fetchFn, cache: memoryLogoCache({maxEntries: 2})});
        for (const url of urls) await byCount.load(url);
        await byCount.load(urls[0]); // the oldest was dropped
        await byCount.load(urls[2]); // the newest stayed
        expect(fetchFn).toHaveBeenCalledTimes(4);

        fetchFn.mockClear();
        const oneLogo = dataUri("image/png", png(64, 64)).length;
        const bySize = httpLogoLoader({fetchFn, cache: memoryLogoCache({maxChars: oneLogo * 2})});
        for (const url of urls) await bySize.load(url);
        await bySize.load(urls[0]);
        await bySize.load(urls[2]);
        expect(fetchFn).toHaveBeenCalledTimes(4);
    });

    it("drops formats it does not draw, SVG included", async () => {
        const svg = text('<svg xmlns="http://www.w3.org/2000/svg"><style>.a{fill:red}</style></svg>');
        const webp = text("RIFF\0\0\0\0WEBPVP8 ");
        const html = text("<!doctype html><html></html>");
        const brokenJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0x12, 0x34, 0, 0, 0, 0]);

        for (const body of [svg, webp, html, brokenJpeg, new Uint8Array(0)]) {
            expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(body))}).load(LOGO)).toBeUndefined();
        }
    });

    it("drops an image too large to draw, however small the file", async () => {
        for (const body of [png(2049, 100), png(100, 5000), jpeg(4096, 512), jpeg(512, 2049), png(0, 100)]) {
            expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(body))}).load(LOGO)).toBeUndefined();
        }
        expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(png(2048, 2048)))}).load(LOGO)).toBeDefined();
    });

    it("drops a logo over the size cap, declared or streamed", async () => {
        const big = png(64, 64, 64);

        const declared = vi.fn().mockResolvedValue(new Response(big, {headers: {"Content-Length": "64"}}));
        expect(await httpLogoLoader({fetchFn: declared, maxBytes: 32}).load(LOGO)).toBeUndefined();

        const stream = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(big.subarray(0, 24));
                controller.enqueue(big.subarray(24));
                controller.close();
            },
        });
        const streamed = vi.fn().mockResolvedValue(new Response(stream));
        expect(await httpLogoLoader({fetchFn: streamed, maxBytes: 32}).load(LOGO)).toBeUndefined();
    });

    it("says a gone logo is none, and rejects when the fetch fails", async () => {
        expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(null, {status: 404}))}).load(LOGO)).toBeUndefined();
        await expect(httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(null, {status: 502}))}).load(LOGO)).rejects.toThrow();
        await expect(httpLogoLoader({fetchFn: vi.fn().mockRejectedValue(new TypeError("redirect"))}).load(LOGO)).rejects.toThrow();
    });

    it("never fetches a URL that is not https on a public host", async () => {
        const fetchFn = vi.fn();
        for (const url of ["http://logos.example.com/a.png", "https://localhost./a.png", "https://169.254.169.254/latest/meta-data"]) {
            expect(await httpLogoLoader({fetchFn}).load(url)).toBeUndefined();
        }
        expect(fetchFn).not.toHaveBeenCalled();
    });
});

describe("the /token/og handler", () => {
    const PNG_OUT = new Uint8Array([1, 2, 3]).buffer;
    const LOGO_URI = "data:image/png;base64,AAAA";
    let head: TokenHeadSource & {get: ReturnType<typeof vi.fn>};
    let art: TokenArtSources & {logo: {get: ReturnType<typeof vi.fn>}; branding: {get: ReturnType<typeof vi.fn>}};
    let logos: LogoLoader & {load: ReturnType<typeof vi.fn>};
    let renderer: CardRenderer & {render: ReturnType<typeof vi.fn>};

    const handler = () => createTokenCardHandler({head, art, logos, renderer, fallbackUrl: FALLBACK});
    const get = (path: string) => handler()(new Request(`http://0.0.0.0:3000${path}`));
    /** The card's own URL for the sources as they stand. */
    const cardPath = async (denom = VDL) => tokenCardPath(denom, await tokenCard(denom, (await head.get(denom)) as TokenHeadData, art));
    const drawn = () => renderer.render.mock.calls[0][0];

    const expectRedirect = (resp: Response, location: string) => {
        expect(resp.status).toBe(302);
        expect(resp.headers.get("Location")).toBe(location);
        expect(resp.headers.get("Cache-Control")).toBe(SHORT_CACHE);
    };

    beforeEach(() => {
        head = {get: vi.fn().mockResolvedValue(HEAD)};
        art = {logo: {get: vi.fn().mockResolvedValue(LOGO)}, branding: {get: vi.fn().mockResolvedValue(KIT)}};
        logos = {load: vi.fn().mockResolvedValue(LOGO_URI)};
        renderer = {render: vi.fn().mockResolvedValue(PNG_OUT)};
    });

    it("draws a known token at its own URL, with its logo in its kit's colours, cached long", async () => {
        const resp = await get(await cardPath());

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Content-Type")).toBe("image/png");
        expect(resp.headers.get("Cache-Control")).toBe(LONG_CACHE);
        expect(new Uint8Array(await resp.arrayBuffer())).toEqual(new Uint8Array(PNG_OUT));
        expect(logos.load).toHaveBeenCalledWith(LOGO);
        expect(renderer.render).toHaveBeenCalledWith({name: "Vidulum", ticker: "VDL", logoUrl: LOGO, colors: KIT.dark}, LOGO_URI);
    });

    it("redirects a missing or other version, or any other parameter, to the card's own URL without drawing", async () => {
        const own = await cardPath();

        for (const path of [`/token/og?denom=${ENCODED}`, `/token/og?denom=${ENCODED}&v=ffffffff`, `${own}&x=1`, `${own}&v=ffffffff`, `/token/og?v=1&denom=${ENCODED}&utm=a`]) {
            expectRedirect(await get(path), own);
        }
        expect(renderer.render).not.toHaveBeenCalled();
    });

    it("draws at the URL it redirects to, so the redirect cannot loop", async () => {
        const location = (await get(`/token/og?denom=${ENCODED}&v=ffffffff`)).headers.get("Location")!;

        expect((await get(location)).status).toBe(200);
    });

    it("draws a token without a kit in the default colours, cached long", async () => {
        art.branding.get.mockResolvedValue(undefined);

        const resp = await get(await cardPath());

        expect(resp.headers.get("Cache-Control")).toBe(LONG_CACHE);
        expect(drawn().colors).toEqual(DEFAULT_DENOM_BRANDING.dark);
    });

    it("draws the default colours, cached briefly, when the kit read fails", async () => {
        art.branding.get.mockRejectedValue(new Error("node down"));

        const resp = await get(await cardPath());

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Cache-Control")).toBe(SHORT_CACHE);
        expect(drawn().colors).toEqual(DEFAULT_DENOM_BRANDING.dark);
    });

    it("draws the monogram for a token without a logo, cached long", async () => {
        art.logo.get.mockResolvedValue(undefined);

        const resp = await get(await cardPath());

        expect(resp.headers.get("Cache-Control")).toBe(LONG_CACHE);
        expect(logos.load).not.toHaveBeenCalled();
        expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({logoUrl: undefined}), undefined);
    });

    it("draws the monogram, cached briefly, when the logo lookup fails", async () => {
        art.logo.get.mockRejectedValue(new Error("scan down"));

        const resp = await get(await cardPath());

        expect(resp.headers.get("Cache-Control")).toBe(SHORT_CACHE);
        expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({logoUrl: undefined}), undefined);
    });

    it("draws the monogram, cached long, for a logo refused for its format or size", async () => {
        logos.load.mockResolvedValue(undefined);

        const resp = await get(await cardPath());

        expect(resp.headers.get("Cache-Control")).toBe(LONG_CACHE);
        expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({logoUrl: LOGO}), undefined);
    });

    it("draws the monogram, cached briefly, when the logo cannot be fetched", async () => {
        logos.load.mockRejectedValue(new Error("timeout"));

        const resp = await get(await cardPath());

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Cache-Control")).toBe(SHORT_CACHE);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({logoUrl: LOGO}), undefined);
    });

    it("draws the monogram, cached briefly, when the renderer cannot draw the logo", async () => {
        renderer.render.mockRejectedValueOnce(new Error("unsupported image")).mockResolvedValueOnce(PNG_OUT);

        const resp = await get(await cardPath());

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Cache-Control")).toBe(SHORT_CACHE);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        expect(renderer.render.mock.calls[1][1]).toBeUndefined();
    });

    it("sends the site's share image when the card cannot be drawn at all", async () => {
        renderer.render.mockRejectedValue(new Error("no font"));

        expectRedirect(await get(await cardPath()), FALLBACK);
    });

    it("sends the site's share image for a factory token without metadata, or when that read fails", async () => {
        head.get.mockResolvedValue(undefined);
        expectRedirect(await get(`/token/og?denom=${ENCODED}&v=12345678`), FALLBACK);

        head.get.mockRejectedValue(new Error("node down"));
        expectRedirect(await get(`/token/og?denom=${ENCODED}&v=12345678`), FALLBACK);
        expect(renderer.render).not.toHaveBeenCalled();
    });

    it("sends the site's share image for a missing, repeated or non-factory denom, without reading anything", async () => {
        for (const path of ["/token/og", "/token/og?denom=", "/token/og?denom=ubze", "/token/og?denom=ibc%2FABC", "/token/og?denom=factory%2F..%2Finternal", `/token/og?denom=${ENCODED}&denom=${ENCODED}`]) {
            expectRedirect(await get(path), FALLBACK);
        }
        expect(head.get).not.toHaveBeenCalled();
        expect(art.logo.get).not.toHaveBeenCalled();
        expect(art.branding.get).not.toHaveBeenCalled();
    });

    it("draws only what the bundled font can: emoji and other scripts are dropped, accents keep their letter", async () => {
        const cases: Array<[TokenHeadData, {name: string; ticker: string}]> = [
            [{name: "Vidulum 🚀🚀", ticker: "VDL🔥", description: ""}, {name: "Vidulum", ticker: "VDL"}],
            [{name: "Видулум", ticker: "ВДЛ", description: ""}, {name: "Видулум", ticker: "ВДЛ"}],
            [{name: "维杜伦", ticker: "VDL", description: ""}, {name: "VDL", ticker: "VDL"}],
            [{name: "Crème Ťoken ©", ticker: "ŤOK", description: ""}, {name: "Crème Token", ticker: "TOK"}],
            [{name: "🚀", ticker: "🔥", description: ""}, {name: "Token", ticker: ""}],
        ];

        for (const [data, expected] of cases) {
            head.get.mockResolvedValue(data);
            renderer.render.mockClear();

            expect((await get(await cardPath())).status).toBe(200);
            expect(drawn()).toMatchObject(expected);
        }
    });
});
