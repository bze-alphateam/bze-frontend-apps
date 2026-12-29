import type {Metadata} from "next";

import {DaoPage} from "@/components/token-site/dao/dao-page";
import {isCommunitiesEnabled} from "@/lib/app-gate";
import {restTokenHeadSource, tokenPageMetadata} from "@/lib/token-site/metadata";

const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value) ?? "";

// The token page's head with the page's name before the token's; a hidden build keeps the site-wide head.
export async function generateMetadata({searchParams}: {searchParams: Promise<{denom?: string | string[]; dao?: string | string[]}>}): Promise<Metadata> {
    if (!isCommunitiesEnabled()) {
        return {};
    }

    const {denom, dao} = await searchParams;
    const first = one(denom);
    const id = one(dao);
    return tokenPageMetadata(
        first || undefined,
        restTokenHeadSource(process.env.NEXT_PUBLIC_REST_ENDPOINT ?? ""),
        {title: "DAO", path: `/token/dao?${new URLSearchParams({denom: first, ...(id ? {dao: id} : {})})}`},
    );
}

export default function Page() {
    return <DaoPage/>;
}
