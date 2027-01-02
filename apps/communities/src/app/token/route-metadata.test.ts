import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import type {Metadata} from "next";

import type {TokenHeadSource} from "@/lib/token-site/metadata";

// The pages themselves have their own tests; only their heads matter here.
vi.mock("@/components/token-site/activity/activity-page", () => ({ActivityPage: () => null}));
vi.mock("@/components/token-site/activity/tx-page", () => ({TxPage: () => null}));
vi.mock("@/components/token-site/activity/holder-page", () => ({HolderPage: () => null}));
vi.mock("@/components/token-site/dao/dao-page", () => ({DaoPage: () => null}));

let enabled = true;
vi.mock("@/lib/app-gate", () => ({isCommunitiesEnabled: () => enabled}));

const get = vi.fn<TokenHeadSource["get"]>();
vi.mock("@/lib/token-site/metadata", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/token-site/metadata")>()),
    restTokenHeadSource: (): TokenHeadSource => ({get}),
}));

// The share card's sources: no kit and no logo, so the card is the default-coloured monogram.
vi.mock("@/lib/token-site/share-card", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/token-site/share-card")>()),
    restTokenArtSources: () => ({logo: {get: async () => undefined}, branding: {get: async () => undefined}}),
}));

import {generateMetadata as activityMetadata} from "./activity/page";
import {generateMetadata as daoMetadata} from "./dao/page";
import {generateMetadata as txMetadata} from "./tx/page";
import {generateMetadata as holderMetadata} from "./holder/page";

const CTR = "factory/bze1owner/uctr";

const ENCODED = "factory%2Fbze1owner%2Fuctr";

type GenerateMetadata = (props: {searchParams: Promise<Record<string, string | string[]>>}) => Promise<Metadata>;

const routes: Array<{route: string; generate: GenerateMetadata; extra: Record<string, string>; title: string; url: string}> = [
    {route: "/token/activity", generate: activityMetadata, extra: {}, title: "Activity · CoinTrunk (CTR) | BeeZee Communities", url: `/token/activity?denom=${ENCODED}`},
    {route: "/token/tx", generate: txMetadata, extra: {hash: "ABC123"}, title: "Transaction · CoinTrunk (CTR) | BeeZee Communities", url: `/token/tx?denom=${ENCODED}&hash=ABC123`},
    {route: "/token/holder", generate: holderMetadata, extra: {address: "bze1holder"}, title: "Holder · CoinTrunk (CTR) | BeeZee Communities", url: `/token/holder?denom=${ENCODED}&address=bze1holder`},
    {route: "/token/dao", generate: daoMetadata, extra: {}, title: "DAO · CoinTrunk (CTR) | BeeZee Communities", url: `/token/dao?denom=${ENCODED}`},
    {route: "/token/dao (a SubDAO)", generate: daoMetadata, extra: {dao: "8"}, title: "DAO · CoinTrunk (CTR) | BeeZee Communities", url: `/token/dao?denom=${ENCODED}&dao=8`},
    {
        route: "/token/dao (a new proposal)", generate: daoMetadata, extra: {dao: "8", propose: "payment"},
        title: "New proposal · CoinTrunk (CTR) | BeeZee Communities", url: `/token/dao?denom=${ENCODED}&dao=8&propose=new`,
    },
];

beforeEach(() => {
    enabled = true;
    get.mockReset().mockResolvedValue({name: "CoinTrunk", ticker: "CTR", description: ""});
});

afterEach(() => vi.unstubAllEnvs());

describe.each(routes)("the $route tab title", ({generate, extra, title, url}) => {
    it("names the page and its token, with the page's own URL", async () => {
        const metadata = await generate({searchParams: Promise.resolve({denom: CTR, ...extra})});

        expect(metadata.title).toBe(title);
        expect(metadata.alternates?.canonical).toBe(url);
        expect(metadata.openGraph).toMatchObject({title, url});
        expect(get).toHaveBeenCalledWith(CTR);
    });

    it("shares the token's own card", async () => {
        const metadata = await generate({searchParams: Promise.resolve({denom: CTR, ...extra})});

        const card = {url: expect.stringMatching(new RegExp(`^/token/og\\?denom=${ENCODED}&v=[0-9a-f]{8}$`)), width: 1200, height: 630, alt: "CoinTrunk (CTR) on BeeZee Communities"};
        expect(metadata.openGraph?.images).toEqual([card]);
        expect(metadata.twitter?.images).toEqual([card.url]);
    });

    it("reads the first denom when the link repeats it", async () => {
        expect((await generate({searchParams: Promise.resolve({denom: [CTR, "factory/bze1other/uoth"], ...extra})})).title).toBe(title);
        expect(get).toHaveBeenCalledWith(CTR);
    });

    it("keeps a page without a factory denom out of search, like the token page", async () => {
        expect(await generate({searchParams: Promise.resolve({denom: "ibc/ABC", ...extra})})).toEqual({robots: {index: false, follow: true}});
        expect(get).not.toHaveBeenCalled();
    });

    it("keeps a page without a factory denom noindex, nofollow on testnet", async () => {
        vi.stubEnv("NEXT_PUBLIC_CHAIN_IS_TESTNET", "true");

        expect(await generate({searchParams: Promise.resolve({denom: "ibc/ABC", ...extra})})).toEqual({robots: {index: false, follow: false}});
    });

    it("keeps the site-wide head on a hidden build, without asking the node", async () => {
        enabled = false;

        expect(await generate({searchParams: Promise.resolve({denom: CTR})})).toEqual({});
        expect(get).not.toHaveBeenCalled();
    });
});
