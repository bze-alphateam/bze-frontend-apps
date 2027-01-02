import {afterEach, describe, it, expect, vi} from "vitest";
import type {Metadata} from "next";
import type {DenomBranding} from "@bze/bze-ui-kit/server";

import {SITE_DESCRIPTION, SITE_OG_IMAGE, SITE_TITLE} from "@/lib/site-head";

import {restTokenHeadSource, type TokenHeadData, type TokenHeadSource, tokenPageMetadata, tokenPagePath} from "./metadata";
import type {TokenArtSources} from "./share-card";

const VDL = "factory/bze13gzq40che93tgfm9kzmkpjamah5nj0j73pyhqk/uvdl";
const VDL_URL = "/token?denom=factory%2Fbze13gzq40che93tgfm9kzmkpjamah5nj0j73pyhqk%2Fuvdl";

const source = (head?: TokenHeadData): TokenHeadSource & {get: ReturnType<typeof vi.fn>} => ({get: vi.fn().mockResolvedValue(head)});

const response = (status: number, body: unknown) => new Response(JSON.stringify(body), {status});

describe("tokenPagePath", () => {
    it("encodes the denom's slashes in the query value", () => {
        expect(tokenPagePath(VDL)).toBe(VDL_URL);
    });
});

describe("tokenPageMetadata", () => {
    it("gives a known token its own title, description and URL", async () => {
        const meta = await tokenPageMetadata(VDL, source({name: "Vidulum", ticker: "VDL", description: "Vidulum App Token"}));

        expect(meta.title).toBe("Vidulum (VDL) | BeeZee Communities");
        expect(meta.description).toBe("Vidulum App Token. Stake, earn and burn VDL on the BeeZee blockchain.");
        expect(meta.alternates?.canonical).toBe(VDL_URL);
        expect(meta.openGraph).toMatchObject({url: VDL_URL, title: meta.title, description: meta.description, images: [SITE_OG_IMAGE]});
        expect(meta.twitter).toMatchObject({title: meta.title, description: meta.description});
        expect(meta.robots).toBeUndefined();
    });

    it("writes a description when the token has none", async () => {
        const meta = await tokenPageMetadata(VDL, source({name: "Vidulum", ticker: "VDL", description: ""}));

        expect(meta.description).toBe("Vidulum (VDL) on BeeZee Communities. Stake, earn and burn VDL on the BeeZee blockchain.");
    });

    it("shortens a long description", async () => {
        const meta = await tokenPageMetadata(VDL, source({name: "Vidulum", ticker: "VDL", description: "word ".repeat(80)}));

        expect(meta.description).toHaveLength(200);
        expect(meta.description).toMatch(/…$/);
    });

    it("keeps the site-wide texts, with the page's own URL, when the token has no metadata", async () => {
        const meta = await tokenPageMetadata(VDL, source(undefined));

        expect(meta.title).toBeUndefined();
        expect(meta.alternates?.canonical).toBe(VDL_URL);
        expect(meta.openGraph).toMatchObject({url: VDL_URL, title: SITE_TITLE, description: SITE_DESCRIPTION, images: [SITE_OG_IMAGE]});
        expect(meta.robots).toBeUndefined();
    });

    it("keeps pages without a factory denom out of search, without asking the node", async () => {
        for (const denom of [undefined, "", "ubze", "ibc/ABC"]) {
            const src = source();
            expect(await tokenPageMetadata(denom, src)).toEqual({robots: {index: false, follow: true}});
            expect(src.get).not.toHaveBeenCalled();
        }
    });
});

describe("tokenPageMetadata for a page under the token's site", () => {
    const ACTIVITY = {title: "Activity", path: "/token/activity?denom=factory%2Fbze13gzq40che93tgfm9kzmkpjamah5nj0j73pyhqk%2Fuvdl"};

    it("puts the page's name before the token's and uses the page's own URL", async () => {
        const meta = await tokenPageMetadata(VDL, source({name: "Vidulum", ticker: "VDL", description: "Vidulum App Token"}), ACTIVITY);

        expect(meta.title).toBe("Activity · Vidulum (VDL) | BeeZee Communities");
        expect(meta.description).toBe("Vidulum App Token. Stake, earn and burn VDL on the BeeZee blockchain.");
        expect(meta.alternates?.canonical).toBe(ACTIVITY.path);
        expect(meta.openGraph).toMatchObject({url: ACTIVITY.path, title: meta.title});
        expect(meta.twitter).toMatchObject({title: meta.title});
    });

    it("keeps the site-wide texts, with the page's own URL, when the token has no metadata", async () => {
        const meta = await tokenPageMetadata(VDL, source(undefined), ACTIVITY);

        expect(meta.title).toBeUndefined();
        expect(meta.alternates?.canonical).toBe(ACTIVITY.path);
    });

    it("keeps pages without a factory denom out of search, like the token page", async () => {
        const src = source();
        expect(await tokenPageMetadata("ibc/ABC", src, ACTIVITY)).toEqual({robots: {index: false, follow: true}});
        expect(src.get).not.toHaveBeenCalled();
    });
});

describe("tokenPageMetadata on a testnet build", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("keeps an unknown token's page noindex AND nofollow, never looser than the layout", async () => {
        vi.stubEnv("NEXT_PUBLIC_CHAIN_IS_TESTNET", "true");

        for (const denom of [undefined, "ubze", "ibc/ABC"]) {
            expect(await tokenPageMetadata(denom, source())).toEqual({robots: {index: false, follow: false}});
            expect(await tokenPageMetadata(denom, source(), {title: "Activity", path: "/token/activity"})).toEqual({robots: {index: false, follow: false}});
        }
    });

    it("sets no robots of its own for a known token, so the layout's testnet noindex, nofollow stays", async () => {
        vi.stubEnv("NEXT_PUBLIC_CHAIN_IS_TESTNET", "true");

        expect((await tokenPageMetadata(VDL, source({name: "Vidulum", ticker: "VDL", description: ""}))).robots).toBeUndefined();
        expect((await tokenPageMetadata(VDL, source(undefined))).robots).toBeUndefined();
    });
});

describe("restTokenHeadSource", () => {
    it("reads bank metadata by query string, cached", async () => {
        const fetchFn = vi.fn().mockResolvedValue(response(200, {
            metadata: {name: "Vidulum", symbol: "VDL", display: "VDL", description: "Vidulum App Token"},
        }));

        const head = await restTokenHeadSource("https://rest.example/", {fetchFn}).get(VDL);

        expect(head).toEqual({name: "Vidulum", ticker: "VDL", description: "Vidulum App Token"});
        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe(`https://rest.example/cosmos/bank/v1beta1/denoms_metadata_by_query_string?denom=${encodeURIComponent(VDL)}`);
        expect(init.next).toEqual({revalidate: 300});
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("falls back to the display unit for the ticker", async () => {
        const fetchFn = vi.fn().mockResolvedValue(response(200, {metadata: {name: "Page", symbol: "", display: "page"}}));

        expect(await restTokenHeadSource("https://rest.example", {fetchFn}).get(VDL)).toEqual({name: "Page", ticker: "PAGE", description: ""});
    });

    it("returns nothing when the node has no usable metadata or fails", async () => {
        const cases = [
            vi.fn().mockResolvedValue(response(404, {code: 5})),
            vi.fn().mockResolvedValue(response(200, {metadata: {name: "", symbol: "", display: ""}})),
            vi.fn().mockRejectedValue(new Error("timeout")),
        ];

        for (const fetchFn of cases) {
            expect(await restTokenHeadSource("https://rest.example", {fetchFn}).get(VDL)).toBeUndefined();
        }
    });

    it("never calls out without a REST endpoint", async () => {
        const fetchFn = vi.fn();

        expect(await restTokenHeadSource("", {fetchFn}).get(VDL)).toBeUndefined();
        expect(fetchFn).not.toHaveBeenCalled();
    });
});

describe("tokenPageMetadata with the token's share card", () => {
    const KIT: DenomBranding = {
        font: "inter",
        light: {background: "#FFFFFF", text: "#000000", primary: "#123456", secondary: "#654321"},
        dark: {background: "#0A0A0A", text: "#FAFAFA", primary: "#ABCDEF", secondary: "#FEDCBA"},
    };
    const HEAD = {name: "Vidulum", ticker: "VDL", description: ""};
    const LOGO = "https://raw.githubusercontent.com/cosmos/chain-registry/master/beezee/images/vdl.svg";
    const CARD_URL = new RegExp(`^/token/og\\?denom=${encodeURIComponent(VDL)}&v=([0-9a-f]{8})$`);

    const art = (logo?: string, kit?: DenomBranding): TokenArtSources => ({
        logo: {get: vi.fn().mockResolvedValue(logo)},
        branding: {get: vi.fn().mockResolvedValue(kit)},
    });
    const imageOf = (meta: Metadata) => (meta.openGraph?.images as Array<{url: string}>)[0];
    const versionOf = async (a: TokenArtSources, head = HEAD) => imageOf(await tokenPageMetadata(VDL, source(head), undefined, a)).url.match(CARD_URL)?.[1];

    it("points a known token's OG and Twitter image at its own versioned card", async () => {
        const meta = await tokenPageMetadata(VDL, source(HEAD), undefined, art(LOGO, KIT));

        expect(meta.openGraph?.images).toEqual([{url: expect.stringMatching(CARD_URL), width: 1200, height: 630, alt: "Vidulum (VDL) on BeeZee Communities"}]);
        expect(meta.twitter?.images).toEqual([imageOf(meta).url]);
    });

    it("keeps the card's version while nothing drawn changes", async () => {
        expect(await versionOf(art(LOGO, KIT))).toBe(await versionOf(art(LOGO, KIT)));
        // the description is not drawn
        expect(await versionOf(art(LOGO, KIT), {...HEAD, description: "new words"})).toBe(await versionOf(art(LOGO, KIT)));
    });

    const recolour = (key: keyof DenomBranding["dark"]): DenomBranding => ({...KIT, dark: {...KIT.dark, [key]: "#010203"}});

    it.each<[string, () => Promise<string | undefined>]>([
        ["name", () => versionOf(art(LOGO, KIT), {...HEAD, name: "Vidulum 2"})],
        ["ticker", () => versionOf(art(LOGO, KIT), {...HEAD, ticker: "VDL2"})],
        ["logo URL", () => versionOf(art(`${LOGO}?2`, KIT))],
        ["logo URL (none)", () => versionOf(art(undefined, KIT))],
        ["background colour", () => versionOf(art(LOGO, recolour("background")))],
        ["text colour", () => versionOf(art(LOGO, recolour("text")))],
        ["primary colour", () => versionOf(art(LOGO, recolour("primary")))],
        ["secondary colour", () => versionOf(art(LOGO, recolour("secondary")))],
    ])("changes the card's version with its %s", async (_field, changed) => {
        const base = await versionOf(art(LOGO, KIT));

        expect(base).toMatch(/^[0-9a-f]{8}$/);
        expect(await changed()).toMatch(/^[0-9a-f]{8}$/);
        expect(await changed()).not.toBe(base);
    });

    it("still shares the card, in the default colours without a logo, when the kit and logo reads fail", async () => {
        const failing: TokenArtSources = {
            logo: {get: vi.fn().mockRejectedValue(new Error("scan down"))},
            branding: {get: vi.fn().mockRejectedValue(new Error("501"))},
        };

        expect(await versionOf(failing)).toBe(await versionOf(art(undefined, undefined)));
    });

    it("keeps the site's share image for a token without metadata", async () => {
        const meta = await tokenPageMetadata(VDL, source(undefined), undefined, art(LOGO, KIT));

        expect(meta.openGraph?.images).toEqual([SITE_OG_IMAGE]);
        expect(meta.twitter).toBeUndefined();
    });

    it("keeps the site's share image for a factory denom the card route does not draw", async () => {
        const meta = await tokenPageMetadata("factory/notbze/uvdl", source(HEAD), undefined, art(LOGO, KIT));

        expect(meta.openGraph?.images).toEqual([SITE_OG_IMAGE]);
        expect(meta.twitter?.images).toEqual([SITE_OG_IMAGE.url]);
    });
});
