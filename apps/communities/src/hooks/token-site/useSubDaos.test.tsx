import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";
import {act, renderHook, waitFor} from "@testing-library/react";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {forbidNetwork} from "@bze/vitest-preset/no-network";
import type {Dao, DirectSubDaosServices} from "@bze/bze-ui-kit";

import {useSubDaos} from "./useSubDaos";

forbidNetwork();

const PARENT = {address: "bze1parent"};
const CHILD = {id: "8", address: "bze1child", admin: PARENT.address, type: "DAO_TYPE_STATIC_LIST"} as unknown as Dao;

const wrapper = () => {
    const client = new QueryClient({defaultOptions: {queries: {retryDelay: 0}}});
    return function Wrapper({children}: {children: ReactNode}) {
        return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    };
};

describe("useSubDaos", () => {
    it("gives the direct sub-DAOs, read once for a new but equal DAO object", async () => {
        const services: DirectSubDaosServices = {daosByAdmin: vi.fn(async () => ({items: [CHILD], nextKey: null}))};
        const {result, rerender} = renderHook(() => useSubDaos({...PARENT}, services), {wrapper: wrapper()});

        expect(result.current).toMatchObject({subDaos: undefined, isLoading: true, isError: false});
        await waitFor(() => expect(result.current.subDaos).toEqual([CHILD]));
        rerender();
        expect(services.daosByAdmin).toHaveBeenCalledTimes(1);
    });

    it("asks nothing without a DAO, also on reload", async () => {
        const services: DirectSubDaosServices = {daosByAdmin: vi.fn()};
        const {result} = renderHook(() => useSubDaos(undefined, services), {wrapper: wrapper()});
        await act(() => result.current.reload());

        expect(result.current).toMatchObject({subDaos: undefined, isLoading: false, isError: false});
        expect(services.daosByAdmin).not.toHaveBeenCalled();
    });

    it("reload starts a new read while the first is on its way, and the new answer wins", async () => {
        let answerOld: (page: {items: Dao[]; nextKey: null}) => void = () => {};
        const daosByAdmin = vi.fn<DirectSubDaosServices["daosByAdmin"]>()
            .mockReturnValueOnce(new Promise((resolve) => { answerOld = resolve; }))
            .mockResolvedValue({items: [CHILD], nextKey: null});
        const services: DirectSubDaosServices = {daosByAdmin};
        const {result} = renderHook(() => useSubDaos(PARENT, services), {wrapper: wrapper()});
        await waitFor(() => expect(daosByAdmin).toHaveBeenCalledTimes(1));

        await act(() => result.current.reload());
        await waitFor(() => expect(result.current.subDaos).toEqual([CHILD]));
        expect(daosByAdmin).toHaveBeenCalledTimes(2);

        await act(async () => answerOld({items: [], nextKey: null}));
        expect(result.current.subDaos).toEqual([CHILD]);
    });

    it("a failed read is an error, never an empty list, and reload asks again", async () => {
        const daosByAdmin = vi.fn<DirectSubDaosServices["daosByAdmin"]>().mockRejectedValue(new Error("down"));
        const services: DirectSubDaosServices = {daosByAdmin};
        const {result} = renderHook(() => useSubDaos(PARENT, services), {wrapper: wrapper()});
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.subDaos).toBeUndefined();

        daosByAdmin.mockResolvedValue({items: [CHILD], nextKey: null});
        await act(() => result.current.reload());
        await waitFor(() => expect(result.current).toMatchObject({subDaos: [CHILD], isError: false}));
    });
});
