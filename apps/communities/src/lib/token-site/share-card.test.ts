import {readFileSync} from "node:fs";
import {join} from "node:path";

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

    it("drops formats it does not draw", async () => {
        const webp = text("RIFF\0\0\0\0WEBPVP8 ");
        const html = text("<!doctype html><html></html>");
        const brokenJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0x12, 0x34, 0, 0, 0, 0]);
        const notUtf8 = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0xff, 0xfe]);

        for (const body of [webp, html, brokenJpeg, notUtf8, new Uint8Array(0)]) {
            expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(body))}).load(LOGO)).toBeUndefined();
        }
    });

    it("refuses a JPEG with a marker that has no length, or a length below 2, before its frame", async () => {
        // SOI, then RST0 (no length) whose next bytes would read as a 4-byte segment, then a small fake frame.
        const rst = new Uint8Array([0xff, 0xd8, 0xff, 0xd0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 16, 0, 16, 1, 1, 0x11, 0, 0xff, 0xd9]);
        const tem = new Uint8Array([0xff, 0xd8, 0xff, 0x01, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 16, 0, 16, 1, 1, 0x11, 0, 0xff, 0xd9]);
        const secondSoi = new Uint8Array([0xff, 0xd8, 0xff, 0xd8, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 16, 0, 16, 1, 1, 0x11, 0, 0xff, 0xd9]);
        const shortSegment = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1, 0xff, 0xc0, 0, 11, 8, 0, 16, 0, 16, 1, 1, 0x11, 0, 0xff, 0xd9, 0, 0]);

        for (const body of [rst, tem, secondSoi, shortSegment]) {
            expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(body))}).load(LOGO)).toBeUndefined();
        }
        expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(jpeg(16, 16)))}).load(LOGO)).toBeDefined();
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

describe("httpLogoLoader with SVG logos", () => {
    // The registry's VDL logo, as raw GitHub serves it: svg, g, path and a <style> of two fill classes.
    const VDL_SVG = Uint8Array.from(readFileSync(join(process.cwd(), "src/lib/token-site/fixtures/vdl.svg")));
    const NS = 'xmlns="http://www.w3.org/2000/svg"';
    const svg = (inner: string, attributes = "") => `<svg ${NS}${attributes} viewBox="0 0 10 10">${inner}</svg>`;
    const load = (body: string | Uint8Array<ArrayBuffer>) =>
        httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(typeof body === "string" ? text(body) : body))}).load(LOGO);

    it("draws the registry's VDL logo", async () => {
        expect(await load(VDL_SVG)).toBe(dataUri("image/svg+xml", VDL_SVG));
    });

    it("draws plain shapes, groups, gradients, comments and an XML declaration", async () => {
        const drawing = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- made by hand -->\n${svg(
            '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" style="stop-color:#000"/></linearGradient>' +
            '<radialGradient id="h" xlink:href="#g"/></defs>' +
            '<g transform="translate(1 1) rotate(45)"><circle cx="5" cy="5" r="4" fill="url(#g)"/><rect x="1" y="1" width="2" height="2" rx="0.5" stroke="#123" stroke-width="0.2"/>' +
            '<ellipse cx="5" cy="5" rx="2" ry="1"/><line x1="0" y1="0" x2="1" y2="1"/><polyline points="0,0 1,1"/><polygon points="0,0 1,1 1,0" fill-rule="evenodd"/></g>',
            ' xmlns:xlink="http://www.w3.org/1999/xlink"',
        )}`;

        expect(await load(drawing)).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it.each<[string, string]>([
        ["over the byte cap", svg(`<path d="M0 0${" L1 1".repeat(7000)}"/>`)],
        ["over the element cap", svg('<path d="M0 0"/>'.repeat(501))],
        ["an image", svg('<image href="https://logos.example.com/a.png" width="10" height="10"/>')],
        ["a use", svg('<use href="#a"/>')],
        ["a foreignObject", svg("<foreignObject></foreignObject>")],
        ["a script", svg("<script></script>")],
        ["a filter", svg('<filter id="f"></filter><path d="M0 0" filter="url(#f)"/>')],
        ["a mask", svg('<mask id="m"></mask>')],
        ["a pattern", svg('<pattern id="p"></pattern>')],
        ["text", svg("<text>hello</text>")],
        ["text content", svg("hello")],
        ["an animation", svg('<path d="M0 0"><animate attributeName="d"/></path>')],
        ["a set", svg('<path d="M0 0"><set attributeName="fill" to="red"/></path>')],
        ["a DOCTYPE", `<!DOCTYPE svg [<!ENTITY a "b">]>${svg('<path d="M0 0"/>')}`],
        ["an entity in an attribute", svg('<path d="M0 0" id="&a;"/>')],
        ["an entity in text", svg("&a;")],
        ["a CDATA section", svg("<![CDATA[x]]>")],
        ["a processing instruction inside", svg('<?php echo 1 ?><path d="M0 0"/>')],
        ["an event attribute", svg('<path d="M0 0" onclick="alert(1)"/>', ' onload="alert(1)"')],
        ["an external gradient href", svg('<linearGradient id="g" xlink:href="https://logos.example.com/g.svg#x"/>', ' xmlns:xlink="http://www.w3.org/1999/xlink"')],
        ["an href on a shape", svg('<path d="M0 0" href="#a"/>')],
        ["an external paint", svg('<path d="M0 0" fill="url(https://logos.example.com/p.svg#p)"/>')],
        ["another namespace", `<svg xmlns="http://www.w3.org/1999/xhtml" viewBox="0 0 10 10"><path d="M0 0"/></svg>`],
        ["a style @ rule", svg('<style>@import url(https://logos.example.com/a.css);</style>')],
        ["a style url", svg("<style>.a{fill:url(https://logos.example.com/p.svg#p)}</style>")],
        ["a style on an element selector", svg("<style>path{fill:red}</style>")],
        ["a style property that is not paint", svg("<style>.a{display:none}</style>")],
        ["a style comment", svg("<style>/* x */.a{fill:red}</style>")],
        ["a style escape", svg("<style>.a{fill:\\75rl(x)}</style>")],
        ["a style= url", svg('<path d="M0 0" style="fill:url(https://logos.example.com/p.svg#p)"/>')],
        ["a style= property that is not paint", svg('<path d="M0 0" style="background-image:none"/>')],
        ["an attribute outside the list", svg('<path d="M0 0" clip-path="url(#c)"/>')],
        ["a root that is not svg", '<g xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></g>'],
        ["two roots", `${svg('<path d="M0 0"/>')}${svg('<path d="M0 0"/>')}`],
        ["a nested svg", svg(svg('<path d="M0 0"/>'))],
        ["an unclosed element", `<svg ${NS}><g><path d="M0 0"/></svg>`],
    ])("refuses an SVG with %s", async (_rule, body) => {
        expect(await load(body)).toBeUndefined();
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

    it("draws a card read after a failed lookup wherever it is asked, then redirects again once the lookup heals", async () => {
        const good = await cardPath();
        art.branding.get.mockRejectedValue(new Error("node down"));
        const degraded = await cardPath();
        expect(degraded).not.toBe(good);

        // While the kit read fails: no redirect between the two URLs, only short-cached cards.
        for (const path of [good, degraded, `/token/og?denom=${ENCODED}`]) {
            const resp = await get(path);
            expect(resp.status).toBe(200);
            expect(resp.headers.get("Cache-Control")).toBe(SHORT_CACHE);
        }

        // Once it answers again, the good URL is drawn and cached long; the other one points to it.
        art.branding.get.mockResolvedValue(KIT);
        const healed = await get(good);
        expect(healed.status).toBe(200);
        expect(healed.headers.get("Cache-Control")).toBe(LONG_CACHE);
        expectRedirect(await get(degraded), good);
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
