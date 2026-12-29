import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";
import {act, renderHook, waitFor} from "@testing-library/react";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {forbidNetwork} from "@bze/vitest-preset/no-network";
import type {Dao, TokenDaoServices} from "@bze/bze-ui-kit";

const getFactoryDenomAuthority = vi.fn();
vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    getFactoryDenomAuthority: (denom: string) => getFactoryDenomAuthority(denom),
}));

import {useDenomAuthority} from "./useDenomAuthority";
import {tokenDaoServices, useTokenDao} from "./useTokenDao";

forbidNetwork();

const DENOM = "factory/bze1creator/honey";
const DAO = {id: "7", address: "bze1dao", type: "DAO_TYPE_STAKE", electorate: {sr_ids: [], dr_denom: DENOM}} as unknown as Dao;

const make = (over: Partial<TokenDaoServices> = {}): TokenDaoServices => ({
    denomAdmin: vi.fn(async () => "bze1dao"),
    daoByAddress: vi.fn(async () => DAO),
    stakingRewardDenom: vi.fn(async () => DENOM),
    ...over,
});

const wrapper = () => {
    const client = new QueryClient({defaultOptions: {queries: {retryDelay: 0}}});
    return function Wrapper({children}: {children: ReactNode}) {
        return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    };
};

describe("useTokenDao", () => {
    it("is loading, then gives the token's DAO", async () => {
        const {result} = renderHook(() => useTokenDao(DENOM, make()), {wrapper: wrapper()});

        expect(result.current).toMatchObject({tokenDao: undefined, isLoading: true});
        await waitFor(() => expect(result.current.tokenDao).toEqual({status: "qualifies", dao: DAO}));
        expect(result.current.isLoading).toBe(false);
    });

    it("asks nothing without a denom, also on reload", async () => {
        const services = make();
        const {result} = renderHook(() => useTokenDao(undefined, services), {wrapper: wrapper()});
        await act(() => result.current.reload());

        expect(result.current).toMatchObject({tokenDao: undefined, isLoading: false});
        expect(services.denomAdmin).not.toHaveBeenCalled();
    });

    it("reads once for several users and re-renders", async () => {
        const denomAdmin = vi.fn(async () => "bze1dao");
        const {result, rerender} = renderHook(() => [useTokenDao(DENOM, make({denomAdmin})), useTokenDao(DENOM, make({denomAdmin}))], {wrapper: wrapper()});
        await waitFor(() => expect(result.current[1].tokenDao?.status).toBe("qualifies"));
        rerender();

        expect(result.current[0].tokenDao).toEqual(result.current[1].tokenDao);
        expect(denomAdmin).toHaveBeenCalledTimes(1);
    });

    it("retries a failed read, then says unknown", async () => {
        const denomAdmin = vi.fn(async () => undefined);
        const {result} = renderHook(() => useTokenDao(DENOM, make({denomAdmin})), {wrapper: wrapper()});

        await waitFor(() => expect(result.current.tokenDao).toEqual({status: "unknown", reason: "admin-unread"}));
        expect(denomAdmin).toHaveBeenCalledTimes(3);
    });

    it("keeps the DAO it found when a reload fails", async () => {
        const denomAdmin = vi.fn<TokenDaoServices["denomAdmin"]>().mockResolvedValueOnce("bze1dao").mockResolvedValue(undefined);
        const services = make({denomAdmin});
        const {result} = renderHook(() => useTokenDao(DENOM, services), {wrapper: wrapper()});
        await waitFor(() => expect(result.current.tokenDao?.status).toBe("qualifies"));
        await act(() => result.current.reload());

        expect(denomAdmin).toHaveBeenCalledTimes(4);
        expect(result.current.tokenDao?.status).toBe("qualifies");
    });

    it("does not repeat an old 'none' when a reload fails", async () => {
        const denomAdmin = vi.fn<TokenDaoServices["denomAdmin"]>().mockResolvedValueOnce("").mockResolvedValue(undefined);
        const services = make({denomAdmin});
        const {result} = renderHook(() => useTokenDao(DENOM, services), {wrapper: wrapper()});
        await waitFor(() => expect(result.current.tokenDao).toEqual({status: "none", reason: "no-admin"}));
        await act(() => result.current.reload());

        await waitFor(() => expect(result.current.tokenDao).toEqual({status: "unknown", reason: "admin-unread"}));
    });

    it("shares the admin read the token page makes at the same time", async () => {
        let answer: (authority: unknown) => void = () => {};
        getFactoryDenomAuthority.mockReset().mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        const {result} = renderHook(() => ({authority: useDenomAuthority(DENOM), dao: useTokenDao(DENOM, tokenDaoServices)}), {wrapper: wrapper()});
        await act(async () => { await Promise.resolve(); });
        await act(async () => answer({admin: "", mintable: false, mintableKnown: true}));

        await waitFor(() => expect(result.current.dao.tokenDao).toEqual({status: "none", reason: "no-admin"}));
        await waitFor(() => expect(result.current.authority?.admin).toBe(""));
        expect(getFactoryDenomAuthority).toHaveBeenCalledTimes(1);
    });

    it("reload starts a new read while one is on its way, and the new answer wins", async () => {
        let answerOld: (authority: unknown) => void = () => {};
        getFactoryDenomAuthority.mockReset()
            .mockReturnValueOnce(new Promise((resolve) => { answerOld = resolve; }))
            .mockResolvedValue({admin: "bze1dao", mintable: true, mintableKnown: true});
        const services = make({denomAdmin: tokenDaoServices.denomAdmin});
        const {result} = renderHook(() => useTokenDao(DENOM, services), {wrapper: wrapper()});
        await waitFor(() => expect(getFactoryDenomAuthority).toHaveBeenCalledTimes(1));

        await act(() => result.current.reload());
        await waitFor(() => expect(result.current.tokenDao).toEqual({status: "qualifies", dao: DAO}));
        expect(getFactoryDenomAuthority).toHaveBeenCalledTimes(2);

        await act(async () => answerOld({admin: "", mintable: false, mintableKnown: true}));
        expect(result.current.tokenDao).toEqual({status: "qualifies", dao: DAO});
    });
});
