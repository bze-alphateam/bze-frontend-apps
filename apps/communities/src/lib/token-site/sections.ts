import {ACTIVITY_SECTION_ID, DAO_SECTION_ID, tokenActivityPath, tokenDaoPath, tokenSectionPath} from "@/lib/token-activity/routes";

/** A link of the token site's header: a section of the token page, or a page of its own. */
export interface SiteSection {
    id: string;
    label: string;
    /** Where it goes; `#<id>` (a section on this page) when absent. */
    href?: string;
}

export interface SiteSectionsInput {
    denom: string;
    /** The token has a DAO its stakers vote in. */
    hasDao: boolean;
    /** Something pays the token (R7). */
    hasEarn: boolean;
    /** The token sits in a pool (R8). */
    hasTrade: boolean;
    /**
     * `main`: the token page, every link scrolls to its section ("Activity" to the snippet).
     * `inner`: the Activity, holder, transaction and DAO pages, the links go back to the token page,
     * "DAO" opens the DAO page and "Activity" the Activity page.
     */
    page: "main" | "inner";
}

/** The header links: Stake, DAO, Earn, Trade, Burn, Activity, Token (DAO, Earn and Trade only when they exist). */
export function siteSections({denom, hasDao, hasEarn, hasTrade, page}: SiteSectionsInput): SiteSection[] {
    const sections: SiteSection[] = [
        {id: "stake", label: "Stake"},
        ...(hasDao ? [{id: DAO_SECTION_ID, label: "DAO"}] : []),
        ...(hasEarn ? [{id: "earn", label: "Earn"}] : []),
        ...(hasTrade ? [{id: "trade", label: "Trade"}] : []),
        {id: "burn", label: "Burn"},
        {id: ACTIVITY_SECTION_ID, label: "Activity"},
        {id: "details", label: "Token"},
    ];
    if (page === "main") return sections;

    const ownPages: Record<string, string> = {[ACTIVITY_SECTION_ID]: tokenActivityPath(denom), [DAO_SECTION_ID]: tokenDaoPath(denom)};
    return sections.map((section) => ({...section, href: ownPages[section.id] ?? tokenSectionPath(denom, section.id)}));
}
