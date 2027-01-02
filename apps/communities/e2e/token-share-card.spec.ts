import {expect, test} from "./support/mock-network";

// The token page's share card (/token/og), drawn by the real next/og in the production build.
// The server reads the head, the kit and the logo itself, answered from e2e/fixtures/server/
// (support/server-fetch.mjs): NoAdminToken has a brand kit and no logo.

const NOADMIN = "factory/bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l/noadmin";
const CARD_URL = new RegExp(`/token/og\\?denom=${encodeURIComponent(NOADMIN)}&v=[0-9a-f]{8}$`);

/** The og:image of a page's HTML, as the platforms read it. */
function ogImage(html: string): string | undefined {
    const content = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    return content?.replaceAll("&amp;", "&");
}

test("a token page shares its own card, a 1200×630 PNG", async ({request}) => {
    const page = await request.get(`/token?denom=${encodeURIComponent(NOADMIN)}`);
    expect(page.status()).toBe(200);

    const image = ogImage(await page.text());
    expect(image).toMatch(CARD_URL);

    const url = new URL(image!, "http://localhost");
    const card = await request.get(`${url.pathname}${url.search}`, {maxRedirects: 0});
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
    expect(card.headers()["cache-control"]).toContain("s-maxage=86400");

    const body = await card.body();
    expect(body.readUInt32BE(0)).toBe(0x89504e47);
    expect({width: body.readUInt32BE(16), height: body.readUInt32BE(20)}).toEqual({width: 1200, height: 630});
});

test("a card link with another version redirects to the card's own URL", async ({request}) => {
    const resp = await request.get(`/token/og?denom=${encodeURIComponent(NOADMIN)}&v=00000000`, {maxRedirects: 0});

    expect(resp.status()).toBe(302);
    expect(resp.headers()["location"]).toMatch(new RegExp(`^${CARD_URL.source}`));
});

test("an unknown denom gets the site's share image", async ({request}) => {
    const resp = await request.get(`/token/og?denom=${encodeURIComponent("factory/bze1nobody/unknown")}&v=00000000`, {maxRedirects: 0});

    expect(resp.status()).toBe(302);
    expect(resp.headers()["location"]).toMatch(/^\/images\/og-image\.png\?v=[0-9a-f]+$/);
});
