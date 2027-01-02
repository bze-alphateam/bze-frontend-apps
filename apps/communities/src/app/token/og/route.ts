import {isCommunitiesEnabled} from "@/lib/app-gate";
import {SITE_OG_IMAGE} from "@/lib/site-head";
import {restTokenHeadSource} from "@/lib/token-site/metadata";
import {createTokenCardHandler, httpLogoLoader, restTokenArtSources} from "@/lib/token-site/share-card";
import {ogCardRenderer} from "@/lib/token-site/share-card-render";

// Reads its query string on every request; the upstream reads and the answer carry their own caching.
export const dynamic = "force-dynamic";

const restUrl = process.env.NEXT_PUBLIC_REST_ENDPOINT ?? "";

const handler = createTokenCardHandler({
    head: restTokenHeadSource(restUrl),
    art: restTokenArtSources(restUrl, process.env.NEXT_PUBLIC_EXPLORER_URL ?? ""),
    logos: httpLogoLoader(),
    renderer: ogCardRenderer,
    fallbackUrl: SITE_OG_IMAGE.url,
});

/** The token page's share card. A hidden build has no token pages, so no cards either (404, like the Skip proxy). */
export async function GET(request: Request): Promise<Response> {
    if (!isCommunitiesEnabled()) {
        return new Response(null, {status: 404});
    }

    return handler(request);
}
