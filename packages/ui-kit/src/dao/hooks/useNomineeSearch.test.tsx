// @vitest-environment jsdom
import {useState} from "react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {act, renderHook} from "@testing-library/react";
import type {DaoSearchClient, FoundDao} from "../lib/dao-search";
import {OTHER, THIRD} from "../test/composer-fixtures";
import {useNomineeSearch} from "./useNomineeSearch";

const HIVE: FoundDao = {id: "9", name: "Hive Council", address: OTHER, governed: "Governed by a member list"};
const client = (over: Partial<DaoSearchClient> = {}): DaoSearchClient => ({
    search: vi.fn(async () => ({state: "ok" as const, items: [HIVE]})),
    byAddress: vi.fn(async (address: string) => (address === OTHER ? HIVE : null)),
    ...over,
});
const setup = (search: DaoSearchClient | null, noLookup: string[] = []) => renderHook(() => {
    const [value, setValue] = useState("");
    return {value, field: useNomineeSearch({value, onChange: setValue, search, noLookup})};
});

describe("useNomineeSearch", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

    it("a name is never the nominee: it searches once the typing stops, and a pick gives the address", async () => {
        const search = client();
        const {result} = setup(search);
        act(() => result.current.field.type("hi"));
        act(() => result.current.field.type("hive"));
        expect(result.current.value).toBe("");
        await settle();
        expect(search.search).toHaveBeenCalledTimes(1);
        expect(result.current.field.answer).toEqual({state: "ok", items: [HIVE]});
        act(() => result.current.field.pick(OTHER));
        await settle();
        expect(result.current.value).toBe(OTHER);
        expect(result.current.field.picked?.name).toBe("Hive Council");
        act(() => result.current.field.clear());
        expect(result.current.value).toBe("");
        expect(result.current.field.picked).toBeNull();
    });

    it("a pasted address is taken as it is, without a search", async () => {
        const search = client();
        const {result} = setup(search);
        act(() => result.current.field.type(THIRD));
        await settle();
        expect(result.current.value).toBe(THIRD);
        expect(search.search).not.toHaveBeenCalled();
        expect(result.current.field.picked).toBeNull();
    });

    it("the DAO itself is neither looked up nor listed", async () => {
        const search = client();
        const {result} = setup(search, [OTHER]);
        act(() => result.current.field.type("hive"));
        await settle();
        expect(result.current.field.answer).toEqual({state: "ok", items: []});
        act(() => result.current.field.type(OTHER));
        await settle();
        expect(search.byAddress).not.toHaveBeenCalled();
    });

    it("says when the search is not available, and without one takes only what is pasted", async () => {
        const {result} = setup(client({search: async () => ({state: "unavailable"})}));
        act(() => result.current.field.type("hive"));
        await settle();
        expect(result.current.field.answer).toEqual({state: "unavailable"});
        const plain = setup(null);
        act(() => plain.result.current.field.type(THIRD));
        expect(plain.result.current.value).toBe(THIRD);
        expect(plain.result.current.field.answer).toBeUndefined();
    });
});
