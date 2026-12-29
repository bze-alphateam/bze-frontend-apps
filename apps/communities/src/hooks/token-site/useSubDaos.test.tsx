import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";
import {act, renderHook, waitFor} from "@testing-library/react";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {forbidNetwork} from "@bze/vitest-preset/no-network";
import type {ConsentedSubDaosServices, Dao} from "@bze/bze-ui-kit";

import {useLineageConsent, useSubDaos} from "./useSubDaos";

forbidNetwork();

const PARENT = {address: "bze1parent"};
const CHILD = {id: "8", address: "bze1child", admin: PARENT.address, type: "DAO_TYPE_STATIC_LIST"} as unknown as Dao;
const consent = async () => true;

const newClient = () => new QueryClient({defaultOptions: {queries: {retryDelay: 0}}});
const wrapper = (client = newClient()) => {
    return function Wrapper({children}: {children: ReactNode}) {
        return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    };
};

describe("useSubDaos", () => {
    it("gives the direct sub-DAOs, read once for a new but equal DAO object", async () => {
        const services: ConsentedSubDaosServices = {daosByAdmin: vi.fn(async () => ({items: [CHILD], nextKey: null})), consent};
        const {result, rerender} = renderHook(() => useSubDaos({...PARENT}, services), {wrapper: wrapper()});

        expect(result.current).toMatchObject({subDaos: undefined, isLoading: true, isError: false});
        await waitFor(() => expect(result.current.subDaos).toEqual([CHILD]));
        rerender();
        expect(services.daosByAdmin).toHaveBeenCalledTimes(1);
    });

    it("asks nothing without a DAO, also on reload", async () => {
        const services: ConsentedSubDaosServices = {daosByAdmin: vi.fn(), consent};
        const {result} = renderHook(() => useSubDaos(undefined, services), {wrapper: wrapper()});
        await act(() => result.current.reload());

        expect(result.current).toMatchObject({subDaos: undefined, isLoading: false, isError: false});
        expect(services.daosByAdmin).not.toHaveBeenCalled();
    });

    it("reload starts a new read while the first is on its way, and the new answer wins", async () => {
        let answerOld: (page: {items: Dao[]; nextKey: null}) => void = () => {};
        const daosByAdmin = vi.fn<ConsentedSubDaosServices["daosByAdmin"]>()
            .mockReturnValueOnce(new Promise((resolve) => { answerOld = resolve; }))
            .mockResolvedValue({items: [CHILD], nextKey: null});
        const services: ConsentedSubDaosServices = {daosByAdmin, consent};
        const {result} = renderHook(() => useSubDaos(PARENT, services), {wrapper: wrapper()});
        await waitFor(() => expect(daosByAdmin).toHaveBeenCalledTimes(1));

        await act(() => result.current.reload());
        await waitFor(() => expect(result.current.subDaos).toEqual([CHILD]));
        expect(daosByAdmin).toHaveBeenCalledTimes(2);

        await act(async () => answerOld({items: [], nextKey: null}));
        expect(result.current.subDaos).toEqual([CHILD]);
    });

    it("a failed read is an error, never an empty list, and reload asks again", async () => {
        const daosByAdmin = vi.fn<ConsentedSubDaosServices["daosByAdmin"]>().mockRejectedValue(new Error("down"));
        const services: ConsentedSubDaosServices = {daosByAdmin, consent};
        const {result} = renderHook(() => useSubDaos(PARENT, services), {wrapper: wrapper()});
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.subDaos).toBeUndefined();

        daosByAdmin.mockResolvedValue({items: [CHILD], nextKey: null});
        await act(() => result.current.reload());
        await waitFor(() => expect(result.current).toMatchObject({subDaos: [CHILD], isError: false}));
    });

    it("leaves out a DAO the parent neither created nor accepted, and is an error while that can't be told", async () => {
        const daosByAdmin = async () => ({items: [CHILD, {...CHILD, id: "9", address: "bze1claims"}], nextKey: null});
        const {result} = renderHook(() => useSubDaos(PARENT, {daosByAdmin, consent: async (dao) => dao.id === "8"}), {wrapper: wrapper()});
        await waitFor(() => expect(result.current.subDaos).toEqual([CHILD]));

        const down = async () => { throw new Error("down"); };
        const {result: failed} = renderHook(() => useSubDaos(PARENT, {daosByAdmin, consent: down}), {wrapper: wrapper()});
        await waitFor(() => expect(failed.current.isError).toBe(true));
        expect(failed.current.subDaos).toBeUndefined();
    });
});

describe("useLineageConsent", () => {
    const getDaoByAddress = async () => CHILD;

    it("tells whether the DAOs above agreed", async () => {
        const lineage = [CHILD.address, PARENT.address];
        const {result} = renderHook(() => useLineageConsent(lineage, {getDaoByAddress, consent: async () => false}), {wrapper: wrapper()});
        expect(result.current.consented).toBeUndefined();
        await waitFor(() => expect(result.current.consented).toBe(false));
    });

    it("asks nothing without a lineage, and at once with one", async () => {
        const client = newClient();
        const {result, rerender} = renderHook(
            ({lineage}: {lineage?: string[]}) => useLineageConsent(lineage, {getDaoByAddress, consent}),
            {wrapper: wrapper(client), initialProps: {}},
        );
        expect(client.isFetching()).toBe(0);

        rerender({lineage: [CHILD.address, PARENT.address]});
        expect(client.isFetching()).toBe(1);
        await waitFor(() => expect(result.current.consented).toBe(true));
    });

    it("a failed check is an error, never an answer, and reload checks again", async () => {
        const check = vi.fn(consent).mockRejectedValue(new Error("down"));
        const {result} = renderHook(() => useLineageConsent([CHILD.address, PARENT.address], {getDaoByAddress, consent: check}), {wrapper: wrapper()});
        await waitFor(() => expect(result.current).toMatchObject({consented: undefined, isError: true}));

        check.mockResolvedValue(true);
        act(() => result.current.reload());
        await waitFor(() => expect(result.current).toMatchObject({consented: true, isError: false}));
    });
});
