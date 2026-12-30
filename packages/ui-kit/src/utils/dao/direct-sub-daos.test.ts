import {describe, expect, it, vi} from "vitest";
import type {Dao, DaoPage} from "../../types/dao";
import {loadDirectSubDaos, type DirectSubDaosServices} from "./direct-sub-daos";

const PARENT = {address: "bze1parent"};
const dao = (id: string, over: Partial<Dao> = {}): Dao =>
    ({id, name: `DAO ${id}`, address: `bze1dao${id}`, admin: PARENT.address, type: "DAO_TYPE_STATIC_LIST", ...over}) as unknown as Dao;

/** Pages answered in order, whatever is asked. */
const pages = (...answers: DaoPage<Dao>[]) => {
    const daosByAdmin = vi.fn<DirectSubDaosServices["daosByAdmin"]>();
    for (const answer of answers) daosByAdmin.mockResolvedValueOnce(answer);
    return {daosByAdmin};
};

describe("loadDirectSubDaos", () => {
    it("reads every page by the chain's next key and keeps every voter type", async () => {
        const second = dao("2", {type: "DAO_TYPE_STAKE"});
        const services = pages({items: [dao("1")], nextKey: "k1"}, {items: [second], nextKey: "k2"}, {items: [dao("3")], nextKey: null});

        expect(await loadDirectSubDaos(PARENT, services)).toEqual([dao("1"), second, dao("3")]);
        expect(services.daosByAdmin.mock.calls.map(([admin, page]) => [admin, page.key])).toEqual([
            [PARENT.address, undefined], [PARENT.address, "k1"], [PARENT.address, "k2"],
        ]);
    });

    it("leaves out the DAO itself and a row a page repeats", async () => {
        const self = dao("9", {address: PARENT.address});
        const services = pages({items: [self, dao("1")], nextKey: "k1"}, {items: [dao("1"), dao("2")], nextKey: null});
        expect((await loadDirectSubDaos(PARENT, services)).map((d) => d.id)).toEqual(["1", "2"]);
    });

    it("leaves out a DAO whose admin is another account", async () => {
        const services = pages({items: [dao("1"), dao("2", {admin: "bze1someoneelse"})], nextKey: null});
        expect((await loadDirectSubDaos(PARENT, services)).map((d) => d.id)).toEqual(["1"]);
    });

    it("is empty for a DAO that administers none", async () => {
        expect(await loadDirectSubDaos(PARENT, pages({items: [], nextKey: null}))).toEqual([]);
    });

    it("throws when the first page fails, never an empty list", async () => {
        const daosByAdmin = vi.fn<DirectSubDaosServices["daosByAdmin"]>().mockRejectedValue(new Error("down"));
        await expect(loadDirectSubDaos(PARENT, {daosByAdmin})).rejects.toThrow("down");
    });

    it("throws when a later page fails, never a partial list", async () => {
        const daosByAdmin = vi.fn().mockResolvedValueOnce({items: [dao("1")], nextKey: "k1"}).mockRejectedValueOnce(new Error("down"));
        await expect(loadDirectSubDaos(PARENT, {daosByAdmin})).rejects.toThrow("down");
    });

    it("throws on a node that repeats a page key instead of reading for ever", async () => {
        const daosByAdmin = vi.fn(async () => ({items: [dao("1")], nextKey: "k1"}));
        await expect(loadDirectSubDaos(PARENT, {daosByAdmin})).rejects.toThrow("repeats a page");
        expect(daosByAdmin).toHaveBeenCalledTimes(2);
    });
});
