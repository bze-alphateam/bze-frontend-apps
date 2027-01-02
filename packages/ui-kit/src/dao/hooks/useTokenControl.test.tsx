// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";
import {act, renderHook, waitFor} from "@testing-library/react";
import type {Dao} from "../../types/dao";
import type {TokenControlChain} from "../lib/token-control";
import {useDaoAdminControl, useTokenControl} from "./useTokenControl";

const chain = (over: Partial<TokenControlChain> = {}): TokenControlChain => ({
    authority: vi.fn(async () => ({admin: "bze1person", mintable: true})),
    daoByAddress: vi.fn(async () => null),
    controller: vi.fn(async () => null),
    granterGrants: vi.fn(async () => []),
    stakingDenom: vi.fn(async () => "ubze"),
    ...over,
});

describe("useTokenControl", () => {
    it("reads nothing without a denom", () => {
        const c = chain();
        const {result} = renderHook(() => useTokenControl(undefined, c));
        expect(result.current).toMatchObject({control: undefined, loading: false});
        expect(c.authority).not.toHaveBeenCalled();
    });

    it("classifies the token, and a retry reads the chain again", async () => {
        const authority = vi.fn()
            .mockRejectedValueOnce(new Error("node down"))
            .mockResolvedValue({admin: "bze1person", mintable: true});
        const c = chain({authority});
        const {result} = renderHook(() => useTokenControl("factory/bze1x/utok", c));
        await waitFor(() => expect(result.current.control).toEqual({kind: "unknown"}));

        act(() => result.current.retry());
        await waitFor(() => expect(result.current.control).toEqual({kind: "wallet", admin: "bze1person", mintable: true}));
        expect(authority).toHaveBeenCalledTimes(2);
    });
});

describe("useDaoAdminControl", () => {
    it("classifies a DAO that is not the admin yet", async () => {
        const dao = {id: "3", address: "bze1dao3", admin: "bze1boss", pending_admin: "", type: "DAO_TYPE_STAKE", name: "D3", members: [], electorate: {sr_ids: [], dr_denom: "ubze"}} as unknown as Dao;
        const c = chain({
            daoByAddress: vi.fn(async (a: string) => (a === "bze1dao3" ? dao : null)),
            controller: vi.fn(async () => ({controller: "bze1boss", end_reason: "ACCOUNT" as const, path: ["bze1dao3"]})),
        });
        const {result} = renderHook(() => useDaoAdminControl(dao, false, c));
        await waitFor(() => expect(result.current.control).toMatchObject({kind: "one-address", reason: {kind: "admin-account", account: "bze1boss"}}));
    });
});
