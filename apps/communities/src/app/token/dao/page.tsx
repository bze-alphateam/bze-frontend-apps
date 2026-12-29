import type {Metadata} from "next";

import {DaoPage} from "@/components/token-site/dao/dao-page";
import {isCommunitiesEnabled} from "@/lib/app-gate";
import {restTokenHeadSource, tokenPageMetadata} from "@/lib/token-site/metadata";

const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value) ?? "";

// The token page's head with the page's name before the token's; a hidden build keeps the site-wide head.
export async function generateMetadata({searchParams}: {searchParams: Promise<Partial<Record<"denom" | "dao" | "proposal", string | string[]>>>}): Promise<Metadata> {
    if (!isCommunitiesEnabled()) {
        return {};
    }

    const {denom, dao, proposal} = await searchParams;
    const first = one(denom);
    const id = one(dao);
    const proposalId = one(proposal);
    return tokenPageMetadata(
        first || undefined,
        restTokenHeadSource(process.env.NEXT_PUBLIC_REST_ENDPOINT ?? ""),
        {
            title: proposalId ? "Proposal" : "DAO",
            path: `/token/dao?${new URLSearchParams({denom: first, ...(id ? {dao: id} : {}), ...(proposalId ? {proposal: proposalId} : {})})}`,
        },
    );
}

export default function Page() {
    return <DaoPage/>;
}
