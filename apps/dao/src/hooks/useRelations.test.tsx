import {beforeEach, describe, expect, it, vi} from "vitest";
import {act, renderHook, waitFor} from "@testing-library/react";
import type {Dao, RelationDeps} from "@bze/bze-ui-kit";
import {ALPHA, tokenWith} from "@/test/composer-fixtures";
import {pageDao} from "@/test/dao-page-fixtures";

const tab = vi.hoisted(() => ({resume: () => {}}));
vi.mock("@bze/bze-ui-kit", async (importActual) => ({
    ...(await importActual<typeof import("@bze/bze-ui-kit")>()),
    useTabResume: (onResume: () => void) => { tab.resume = onResume; },
}));

import {useRelations} from "./useRelations";

const dao: Dao = pageDao();
const {metadata} = tokenWith();
const load = vi.fn(async () => [{denom: ALPHA, admin: dao.address, mintable: true, metadata}]);
const invalidate = vi.fn();
const supply = vi.fn(async () => "1");
const daosNominating = vi.fn(async () => []);
const deps: RelationDeps = {
    chain: {getDao: async () => null, getDaosByAdmin: async () => ({items: [], nextKey: null}), getBalances: async () => [], getStakeOptions: async () => []},
    scan: {daosNominating},
    tokens: {allMetadata: async () => [metadata], authority: async () => ({admin: dao.address, mintable: true}), supply, fees: async () => tokenWith().fees!, brandKit: async () => null},
    authorities: {load, invalidate},
};

const open = async () => {
    const hook = renderHook(() => useRelations(deps, "4:0", dao));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return {hook, supplyNow: () => hook.result.current.relations.tokens?.[0]?.supply};
};

beforeEach(() => {
    vi.clearAllMocks();
    supply.mockImplementation(async () => "1");
});

describe("useRelations", () => {
    it("reads everything again after a transaction, past the remembered admins", async () => {
        const {hook, supplyNow} = await open();
        expect(supplyNow()).toBe("1");
        supply.mockImplementation(async () => "2");
        await act(async () => hook.result.current.reread());
        expect(invalidate).toHaveBeenCalledTimes(1);
        expect(daosNominating).toHaveBeenCalledTimes(2);
        expect(supplyNow()).toBe("2");
        // what cannot be read after a transaction is unknown, not what it was
        load.mockRejectedValueOnce(new Error("HTTP 500"));
        await act(async () => hook.result.current.reread());
        expect(hook.result.current.relations.tokens).toBeNull();
    });

    it("reads the tokens again when the tab comes back, and keeps them when that fails", async () => {
        const {supplyNow} = await open();
        supply.mockImplementation(async () => "2");
        await act(async () => tab.resume());
        await waitFor(() => expect(supplyNow()).toBe("2"));
        expect(daosNominating).toHaveBeenCalledTimes(1);
        load.mockRejectedValueOnce(new Error("HTTP 500"));
        await act(async () => tab.resume());
        expect(supplyNow()).toBe("2");
    });

    it("a read from before a transaction never replaces the one after it", async () => {
        const {hook, supplyNow} = await open();
        let late: (value: string) => void = () => {};
        supply.mockImplementationOnce(() => new Promise((resolve) => { late = resolve; }));
        await act(async () => tab.resume());
        supply.mockImplementation(async () => "3");
        await act(async () => hook.result.current.reread());
        await act(async () => late("2"));
        expect(supplyNow()).toBe("3");
    });
});
