import {beforeEach, describe, expect, it, vi} from "vitest";
import {DEFAULT_DENOM_BRANDING, type DenomBranding} from "@bze/bze-ui-kit/server";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import type {TokenHeadData, TokenHeadSource} from "./metadata";
import {
    CARD_CACHE_CONTROL,
    type CardRenderer,
    createTokenCardHandler,
    FALLBACK_CACHE_CONTROL,
    httpLogoLoader,
    isCardDenom,
    type LogoLoader,
    restTokenBrandingSource,
    safeLogoUrl,
    scanTokenLogoSource,
    type TokenArtSources,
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

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {status});
const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => Uint8Array.from(Buffer.from(value));
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
const SVG = text('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>');

describe("isCardDenom", () => {
    it("takes factory denoms of a bze creator only", () => {
        expect(isCardDenom(VDL)).toBe(true);
        for (const denom of [undefined, null, "", "ubze", "ibc/ABC", "factory/cosmos1abc/uvdl", "factory/bze1abc/", `factory/bze1abc/${"u".repeat(200)}`, "factory/bze1abc/u?x=1"]) {
            expect(isCardDenom(denom)).toBe(false);
        }
    });
});

describe("safeLogoUrl", () => {
    it("keeps http(s) logos on a DNS host", () => {
        expect(safeLogoUrl(LOGO)).toBe(LOGO);
        expect(safeLogoUrl("http://logos.example.com/a.png")).toBe("http://logos.example.com/a.png");
    });

    it("drops anything the server should not fetch", () => {
        for (const raw of [
            undefined, 42, "", "/images/token.svg", "file:///etc/passwd", "data:image/png;base64,AAAA", "ftp://logos.example.com/a.png",
            "http://localhost/a.png", "http://127.0.0.1/a.png", "http://10.0.0.1/a.png", "http://[::1]/a.png", "http://2130706433/a.png",
            "http://metadata.internal/a.png", "http://printer.local/a.png", "http://logos.example.com:8080/a.png",
            "https://user:pass@logos.example.com/a.png", "http://intranet/a.png", `https://logos.example.com/${"a".repeat(600)}.png`,
        ]) {
            expect(safeLogoUrl(raw)).toBeUndefined();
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

    it("gives no logo for a null, unsafe or unreadable answer, or a failure", async () => {
        const cases = [
            vi.fn().mockResolvedValue(json(200, {logo: null})),
            vi.fn().mockResolvedValue(json(200, {logo: "http://127.0.0.1/a.png"})),
            vi.fn().mockResolvedValue(json(404, {message: "no such asset"})),
            vi.fn().mockResolvedValue(new Response("not json", {status: 200})),
            vi.fn().mockRejectedValue(new Error("timeout")),
        ];

        for (const fetchFn of cases) {
            expect(await scanTokenLogoSource("https://scan.example", {fetchFn}).get(VDL)).toBeUndefined();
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

    it("gives no kit when there is none, the node lacks the route, the kit is invalid or the read fails", async () => {
        const cases = [
            vi.fn().mockResolvedValue(json(404, {code: 5, message: "not found"})),
            vi.fn().mockResolvedValue(json(501, {code: 12, message: "Not Implemented"})),
            vi.fn().mockResolvedValue(json(200, {branding: {...KIT, dark: {...KIT.dark, primary: "red; background: url(x)"}}})),
            vi.fn().mockRejectedValue(new Error("timeout")),
        ];

        for (const fetchFn of cases) {
            expect(await restTokenBrandingSource("https://rest.example", {fetchFn}).get(VDL)).toBeUndefined();
        }
    });

    it("never calls out without a REST endpoint", async () => {
        const fetchFn = vi.fn();

        expect(await restTokenBrandingSource("", {fetchFn}).get(VDL)).toBeUndefined();
        expect(fetchFn).not.toHaveBeenCalled();
    });
});

describe("httpLogoLoader", () => {
    it("hands PNG, JPEG and SVG logos over as data URIs, told by their bytes", async () => {
        const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0);
        const cases: Array<[Uint8Array<ArrayBuffer>, string]> = [[PNG, "image/png"], [jpeg, "image/jpeg"], [SVG, "image/svg+xml"]];

        for (const [body, type] of cases) {
            // raw GitHub sends every file as text/plain
            const fetchFn = vi.fn().mockResolvedValue(new Response(body, {headers: {"Content-Type": "text/plain"}}));
            expect(await httpLogoLoader({fetchFn}).load(LOGO)).toBe(`data:${type};base64,${Buffer.from(body).toString("base64")}`);
        }
    });

    it("fetches without following redirects, cached and with a timeout", async () => {
        const fetchFn = vi.fn().mockResolvedValue(new Response(PNG));

        await httpLogoLoader({fetchFn}).load(LOGO);
        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe(LOGO);
        expect(init.redirect).toBe("error");
        expect(init.next).toEqual({revalidate: 3600});
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("drops formats the renderer cannot draw", async () => {
        const webp = text("RIFF\0\0\0\0WEBPVP8 ");
        const html = text("<!doctype html><html></html>");

        for (const body of [webp, html, new Uint8Array(0)]) {
            expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(body))}).load(LOGO)).toBeUndefined();
        }
    });

    it("drops a logo over the size cap, declared or streamed", async () => {
        const big = new Uint8Array(64);
        big.set(PNG);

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

    it("gives nothing for a failed fetch, and never fetches an unsafe URL", async () => {
        expect(await httpLogoLoader({fetchFn: vi.fn().mockResolvedValue(new Response(PNG, {status: 404}))}).load(LOGO)).toBeUndefined();
        expect(await httpLogoLoader({fetchFn: vi.fn().mockRejectedValue(new TypeError("redirect"))}).load(LOGO)).toBeUndefined();

        const fetchFn = vi.fn();
        expect(await httpLogoLoader({fetchFn}).load("http://169.254.169.254/latest/meta-data")).toBeUndefined();
        expect(fetchFn).not.toHaveBeenCalled();
    });
});

describe("the /token/og handler", () => {
    const PNG_OUT = new Uint8Array([1, 2, 3]).buffer;
    let head: TokenHeadSource & {get: ReturnType<typeof vi.fn>};
    let art: TokenArtSources & {logo: {get: ReturnType<typeof vi.fn>}; branding: {get: ReturnType<typeof vi.fn>}};
    let logos: LogoLoader & {load: ReturnType<typeof vi.fn>};
    let renderer: CardRenderer & {render: ReturnType<typeof vi.fn>};

    const handler = () => createTokenCardHandler({head, art, logos, renderer, fallbackUrl: FALLBACK});
    const request = (denom?: string) => new Request(`http://0.0.0.0:3000/token/og${denom === undefined ? "" : `?denom=${encodeURIComponent(denom)}&v=1234abcd`}`);

    const expectFallback = (resp: Response) => {
        expect(resp.status).toBe(302);
        expect(resp.headers.get("Location")).toBe(FALLBACK);
        expect(resp.headers.get("Cache-Control")).toBe(FALLBACK_CACHE_CONTROL);
    };

    beforeEach(() => {
        head = {get: vi.fn().mockResolvedValue(HEAD)};
        art = {logo: {get: vi.fn().mockResolvedValue(LOGO)}, branding: {get: vi.fn().mockResolvedValue(KIT)}};
        logos = {load: vi.fn().mockResolvedValue("data:image/png;base64,AAAA")};
        renderer = {render: vi.fn().mockResolvedValue(PNG_OUT)};
    });

    it("draws a known token with its logo in its kit's colours, cached long", async () => {
        const resp = await handler()(request(VDL));

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Content-Type")).toBe("image/png");
        expect(resp.headers.get("Cache-Control")).toBe(CARD_CACHE_CONTROL);
        expect(new Uint8Array(await resp.arrayBuffer())).toEqual(new Uint8Array(PNG_OUT));
        expect(head.get).toHaveBeenCalledWith(VDL);
        expect(logos.load).toHaveBeenCalledWith(LOGO);
        expect(renderer.render).toHaveBeenCalledWith({name: "Vidulum", ticker: "VDL", logoUrl: LOGO, colors: KIT.dark}, "data:image/png;base64,AAAA");
    });

    it("draws a token without a kit in the default colours", async () => {
        art.branding.get.mockResolvedValue(undefined);

        expect((await handler()(request(VDL))).status).toBe(200);
        expect(renderer.render.mock.calls[0][0].colors).toEqual(DEFAULT_DENOM_BRANDING.dark);
    });

    it("draws the default colours when the kit read fails", async () => {
        art.branding.get.mockRejectedValue(new Error("501 Not Implemented"));

        expect((await handler()(request(VDL))).status).toBe(200);
        expect(renderer.render.mock.calls[0][0].colors).toEqual(DEFAULT_DENOM_BRANDING.dark);
    });

    it("draws the monogram for a token without a logo, cached long", async () => {
        art.logo.get.mockResolvedValue(undefined);

        const resp = await handler()(request(VDL));

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Cache-Control")).toBe(CARD_CACHE_CONTROL);
        expect(logos.load).not.toHaveBeenCalled();
        expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({logoUrl: undefined}), undefined);
    });

    it("draws the monogram, cached briefly, when the logo cannot be fetched", async () => {
        logos.load.mockResolvedValue(undefined);

        const resp = await handler()(request(VDL));

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Cache-Control")).toBe(FALLBACK_CACHE_CONTROL);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({logoUrl: LOGO}), undefined);
    });

    it("draws the monogram, cached briefly, when the renderer cannot draw the logo", async () => {
        renderer.render.mockRejectedValueOnce(new Error("unsupported image")).mockResolvedValueOnce(PNG_OUT);

        const resp = await handler()(request(VDL));

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Cache-Control")).toBe(FALLBACK_CACHE_CONTROL);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        expect(renderer.render.mock.calls[1][1]).toBeUndefined();
    });

    it("sends the site's share image when the card cannot be drawn at all", async () => {
        renderer.render.mockRejectedValue(new Error("no font"));

        expectFallback(await handler()(request(VDL)));
    });

    it("sends the site's share image for a factory token without metadata", async () => {
        head.get.mockResolvedValue(undefined);

        expectFallback(await handler()(request(VDL)));
        expect(renderer.render).not.toHaveBeenCalled();
    });

    it("sends the site's share image when the metadata read fails", async () => {
        head.get.mockRejectedValue(new Error("node down"));

        expectFallback(await handler()(request(VDL)));
    });

    it("sends the site's share image for a missing or non-factory denom, without reading anything", async () => {
        for (const denom of [undefined, "", "ubze", "ibc/ABC", "factory/../../internal"]) {
            expectFallback(await handler()(request(denom)));
        }
        expect(head.get).not.toHaveBeenCalled();
        expect(art.logo.get).not.toHaveBeenCalled();
        expect(art.branding.get).not.toHaveBeenCalled();
    });

    it("draws the same card whatever version the link carries", async () => {
        await handler()(new Request(`http://localhost/token/og?denom=${ENCODED}&v=ffffffff`));
        await handler()(new Request(`http://localhost/token/og?denom=${ENCODED}`));

        expect(renderer.render.mock.calls[0]).toEqual(renderer.render.mock.calls[1]);
    });
});
