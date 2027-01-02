import type {Metadata} from "next";

import {DaoPage} from "@/components/token-site/dao/dao-page";
import {isCommunitiesEnabled} from "@/lib/app-gate";
import {restTokenHeadSource, tokenPageMetadata} from "@/lib/token-site/metadata";
import {restTokenArtSources} from "@/lib/token-site/share-card";

const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value) ?? "";

// The token page's head with the page's name before the token's; a hidden build keeps the site-wide head.
export async function generateMetadata({searchParams}: {searchParams: Promise<Partial<Record<"denom" | "dao" | "proposal" | "propose" | "create", string | string[]>>>}): Promise<Metadata> {
    if (!isCommunitiesEnabled()) {
        return {};
    }

    const {denom, dao, proposal, propose, create} = await searchParams;
    const first = one(denom);
    const creating = Boolean(one(create));
    const id = creating ? "" : one(dao);
    const proposalId = creating ? "" : one(proposal);
    const proposing = !creating && !proposalId && Boolean(one(propose));
    return tokenPageMetadata(
        first || undefined,
        restTokenHeadSource(process.env.NEXT_PUBLIC_REST_ENDPOINT ?? ""),
        {
            title: creating ? "Create a DAO" : proposalId ? "Proposal" : proposing ? "New proposal" : "DAO",
            path: `/token/dao?${new URLSearchParams({denom: first, ...(id ? {dao: id} : {}), ...(proposalId ? {proposal: proposalId} : {}), ...(proposing ? {propose: "new"} : {}), ...(creating ? {create: "new"} : {})})}`,
        },
        restTokenArtSources(process.env.NEXT_PUBLIC_REST_ENDPOINT ?? "", process.env.NEXT_PUBLIC_EXPLORER_URL ?? ""),
    );
}

export default function Page() {
    return <DaoPage/>;
}
