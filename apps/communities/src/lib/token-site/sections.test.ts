import {describe, expect, it} from "vitest";

import {siteSections} from "./sections";

const DENOM = "factory/bze1owner/upage";
const ENCODED = "factory%2Fbze1owner%2Fupage";

describe("siteSections", () => {
    it("puts Activity between Burn and Token, Earn and Trade only when they exist", () => {
        expect(siteSections({denom: DENOM, hasDao: false, hasEarn: true, hasTrade: true, page: "main"}).map((s) => s.label))
            .toEqual(["Stake", "Earn", "Trade", "Burn", "Activity", "Token"]);
        expect(siteSections({denom: DENOM, hasDao: false, hasEarn: false, hasTrade: false, page: "main"}).map((s) => s.label))
            .toEqual(["Stake", "Burn", "Activity", "Token"]);
    });

    it("puts DAO right after Stake for a token with a DAO, scrolling on the token page and opening the DAO page elsewhere", () => {
        const main = siteSections({denom: DENOM, hasDao: true, hasEarn: true, hasTrade: false, page: "main"});
        const inner = siteSections({denom: DENOM, hasDao: true, hasEarn: true, hasTrade: false, page: "inner"});

        expect(main.map((s) => s.label)).toEqual(["Stake", "DAO", "Earn", "Burn", "Activity", "Token"]);
        expect(main[1]).toEqual({id: "dao", label: "DAO"});
        expect(inner[1].href).toBe(`/token/dao?denom=${ENCODED}`);
    });

    it("scrolls to the sections on the token page, Activity to the snippet", () => {
        const sections = siteSections({denom: DENOM, hasDao: false, hasEarn: false, hasTrade: false, page: "main"});

        expect(sections.every((s) => s.href === undefined)).toBe(true);
        expect(sections.find((s) => s.label === "Activity")?.id).toBe("activity");
    });

    it("links back to the token page from an inner page, Activity to its own page", () => {
        const sections = siteSections({denom: DENOM, hasDao: false, hasEarn: false, hasTrade: false, page: "inner"});

        expect(sections.map((s) => s.href)).toEqual([
            `/token?denom=${ENCODED}#stake`,
            `/token?denom=${ENCODED}#burn`,
            `/token/activity?denom=${ENCODED}`,
            `/token?denom=${ENCODED}#details`,
        ]);
    });
});
