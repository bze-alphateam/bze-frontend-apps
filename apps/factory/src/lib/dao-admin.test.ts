import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Dao } from "@bze/bze-ui-kit";
import {
    daoHandoverNote, daoLabel, daoPageHref, daoTypeLine, lookupDaoAdmin, type DaoAdminServices,
} from "./dao-admin";

const ADDRESS = "bze1sx6ep2vtlzsdj73tseeq3ydahqyt0ey2gs3tg0";
const DAO = { id: "7", name: "Honey Guild", type: "DAO_TYPE_STATIC_LIST", electorate: null } as unknown as Dao;

const services = (over: Partial<DaoAdminServices> = {}): DaoAdminServices => ({
    isSupported: vi.fn(async () => true),
    byAddress: vi.fn(async () => DAO),
    controller: vi.fn(async () => null),
    ...over,
});

beforeEach(() => localStorage.clear());

describe("lookupDaoAdmin", () => {
    it("finds the DAO behind an address", async () => {
        expect(await lookupDaoAdmin(ADDRESS, services())).toEqual({ status: "dao", dao: DAO });
    });

    it("a plain address (the chain's 404 → null) is none", async () => {
        expect(await lookupDaoAdmin(ADDRESS, services({ byAddress: async () => null }))).toEqual({ status: "none" });
    });

    it("a node without x/dao (501) is unsupported and is not asked for the address", async () => {
        const s = services({ isSupported: async () => false });
        expect(await lookupDaoAdmin(ADDRESS, s)).toEqual({ status: "unsupported" });
        expect(s.byAddress).not.toHaveBeenCalled();
    });

    it("a network error is failed, and is not cached", async () => {
        const byAddress = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(DAO);
        const s = services({ byAddress });
        expect(await lookupDaoAdmin(ADDRESS, s)).toEqual({ status: "failed" });
        expect(await lookupDaoAdmin(ADDRESS, s)).toEqual({ status: "dao", dao: DAO });
    });

    it("answers a repeat for a DAO from the cache", async () => {
        const s = services();
        await lookupDaoAdmin(ADDRESS, s);
        await lookupDaoAdmin(ADDRESS, s);
        expect(s.byAddress).toHaveBeenCalledTimes(1);
    });

    it("never caches 'not a DAO': the address may become one a moment later", async () => {
        const byAddress = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(DAO);
        const s = services({ byAddress });
        expect(await lookupDaoAdmin(ADDRESS, s)).toEqual({ status: "none" });
        expect(await lookupDaoAdmin(ADDRESS, s)).toEqual({ status: "dao", dao: DAO });
    });

    it("forgets the answer after five minutes", async () => {
        vi.useFakeTimers();
        try {
            const s = services();
            await lookupDaoAdmin(ADDRESS, s);
            vi.advanceTimersByTime(5 * 60 * 1000 + 1000);
            await lookupDaoAdmin(ADDRESS, s);
            expect(s.byAddress).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("wording", () => {
    it("names the DAO", () => expect(daoLabel(DAO)).toBe("DAO Honey Guild (#7)"));

    it("says who votes", () => {
        expect(daoTypeLine(DAO)).toBe("Voted by its members");
        const stake = { type: "DAO_TYPE_STAKE", electorate: { sr_ids: [], dr_denom: "factory/x/u" } } as unknown as Dao;
        expect(daoTypeLine(stake, () => "HONEY")).toBe("Voted by the stakers of HONEY");
        expect(daoTypeLine(stake)).toBe("Voted by the stakers of its staking rewards");
    });

    describe("handover note", () => {
        const ALPHA = "bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l";

        it("a DAO with no admin above it: only its voters", () => {
            expect(daoHandoverNote("HONEY", { address: ADDRESS, admin: ADDRESS }))
                .toBe("From now on, changes to HONEY need this DAO: a proposal its voters pass.");
        });

        it("a DAO with an admin above it names that admin", () => {
            expect(daoHandoverNote("HONEY", { address: ADDRESS, admin: ALPHA }, { id: "1", name: "BZE Alpha Team" }))
                .toBe("From now on, changes to HONEY need this DAO: a proposal its voters pass, or its admin, DAO BZE Alpha Team (#1).");
            expect(daoHandoverNote("HONEY", { address: ADDRESS, admin: ALPHA }))
                .toBe("From now on, changes to HONEY need this DAO: a proposal its voters pass, or its admin, bze1z3…qwg3l.");
        });
    });

    it("links the DAO's page without a double slash", () => {
        expect(daoPageHref("https://dao.getbze.com/", "7")).toBe("https://dao.getbze.com/dao/7");
    });
});
