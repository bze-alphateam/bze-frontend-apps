// @vitest-environment jsdom
import {beforeEach, describe, expect, it, vi} from "vitest";
import {act, renderHook, waitFor} from "@testing-library/react";
import BigNumber from "bignumber.js";
import type {Dao} from "../../types/dao";
import {DEFAULT_DENOM_BRANDING} from "../../constants/branding";
import type {DenomBranding} from "../../types/branding";
import {loadTokenAuthorities, rememberAuthorities} from "../lib/dao-tokens";
import type {RelationDeps} from "../lib/propose/relations";
import {THIRD, tokenWith} from "../test/composer-fixtures";
import {pageDao} from "../test/dao-page-fixtures";

const tab = vi.hoisted(() => ({resume: () => {}}));
vi.mock("../../hooks/useTabResume", () => ({useTabResume: (onResume: () => void) => { tab.resume = onResume; }}));

import {useRelations} from "./useRelations";

const dao: Dao = pageDao();
const daosNominating = vi.fn(async () => []);

/** The chain as it is now; a part in `down` cannot be read. The tokens' admins are remembered like in the app. */
const setup = async () => {
    const now = {name: "AlphaTeam", admin: dao.address, mintable: true, supply: "1", transferFee: 0, kit: null as DenomBranding | null, down: new Set<string>()};
    const read = <T,>(part: string, value: () => T) => vi.fn(async (): Promise<T> => {
        if (now.down.has(part)) throw new Error("HTTP 500");
        return value();
    });
    const tokens = {
        allMetadata: read("list", () => [{...tokenWith().metadata, name: now.name}]),
        authority: read("list", () => ({admin: now.admin, mintable: now.mintable})),
        supply: read("supply", () => now.supply),
        fees: read("fees", () => ({communityPool: "", transferFee: new BigNumber(now.transferFee), gasSurcharge: new BigNumber(0)})),
        brandKit: read("brandKit", () => now.kit),
    };
    const deps: RelationDeps = {
        chain: {getDao: async () => null, getDaosByAdmin: async () => ({items: [], nextKey: null}), getBalances: async () => [], getStakeOptions: async () => []},
        scan: {daosNominating},
        tokens,
        authorities: rememberAuthorities(() => loadTokenAuthorities(tokens)),
    };
    const hook = renderHook(() => useRelations(deps, "4:0", dao));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    const token = () => hook.result.current.relations.tokens?.[0];
    expect(token()).toMatchObject({mintable: true, supply: "1"});
    return {now, tokens, hook, token, resume: () => act(async () => tab.resume()), reread: () => act(async () => hook.result.current.reread())};
};

beforeEach(() => {
    vi.clearAllMocks();
});

describe("useRelations", () => {
    it("reads everything again after a transaction, past the remembered admins", async () => {
        const {now, hook, token, reread} = await setup();
        Object.assign(now, {name: "Renamed", mintable: false, supply: "2"});
        await reread();
        expect(token()).toMatchObject({mintable: false, supply: "2", metadata: {name: "Renamed"}});
        expect(daosNominating).toHaveBeenCalledTimes(2);
        // what cannot be read after a transaction is unknown, not what it was
        now.down.add("list");
        await reread();
        expect(hook.result.current.relations.tokens).toBeNull();
    });

    it("reads the tokens again when the tab comes back, their admin, minting and metadata too", async () => {
        const {now, hook, token, resume} = await setup();
        Object.assign(now, {name: "Renamed", mintable: false, supply: "2"});
        await resume();
        await waitFor(() => expect(token()).toMatchObject({mintable: false, supply: "2", metadata: {name: "Renamed"}}));
        expect(daosNominating).toHaveBeenCalledTimes(1);
        now.admin = THIRD;
        await resume();
        await waitFor(() => expect(hook.result.current.relations.tokens).toEqual([]));
    });

    it("keeps what it knew of whatever that read does not answer", async () => {
        const {now, token, resume} = await setup();
        Object.assign(now, {supply: "2", transferFee: 0.05});
        now.down.add("fees");
        await resume();
        await waitFor(() => expect(token()?.supply).toBe("2"));
        expect(token()?.fees?.transferFee.toString()).toBe("0");
        now.kit = DEFAULT_DENOM_BRANDING;
        now.down = new Set(["supply"]);
        await resume();
        await waitFor(() => expect(token()?.fees?.transferFee.toString()).toBe("0.05"));
        expect(token()?.supply).toBe("2");
        expect(token()?.brandKit).toEqual({kit: DEFAULT_DENOM_BRANDING});
        now.kit = null;
        now.down = new Set(["brandKit"]);
        await resume();
        expect(token()?.brandKit).toEqual({kit: DEFAULT_DENOM_BRANDING});
        now.down = new Set(["list"]);
        await resume();
        expect(token()?.supply).toBe("2");
    });

    it("a read from before a transaction never replaces the one after it", async () => {
        const {now, tokens, token, resume, reread} = await setup();
        let late: (value: string) => void = () => {};
        tokens.supply.mockImplementationOnce(() => new Promise((resolve) => { late = resolve; }));
        await resume();
        now.supply = "3";
        await reread();
        await act(async () => late("2"));
        expect(token()?.supply).toBe("3");
    });
});
