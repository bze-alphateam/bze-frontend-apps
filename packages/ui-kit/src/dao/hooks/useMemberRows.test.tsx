// @vitest-environment jsdom
import {useState} from "react";
import {describe, expect, it} from "vitest";
import {act, renderHook} from "@testing-library/react";
import {ctxWith, OTHER, THIRD, WALLET} from "../test/composer-fixtures";
import {useMemberRows} from "./useMemberRows";

const setup = (remove = "") => renderHook(() => {
    const [fields, setFields] = useState<Record<string, string>>({add: "", remove});
    return {fields, setFields, members: useMemberRows(fields, setFields, ctxWith())};
});

describe("useMemberRows", () => {
    it("a new row is empty and leaves the list as it is until it has an address", () => {
        const {result} = setup();
        act(() => result.current.members.add());
        expect(result.current.members.rows).toHaveLength(1);
        expect(result.current.fields.remove).toBe("");
        act(() => result.current.members.change(0, OTHER));
        expect(result.current.fields.remove).toBe(OTHER);
        expect(result.current.members.errors[0]).toBeUndefined();
    });

    it("a pasted list becomes one row each; a single address is left to the field", () => {
        const {result} = setup();
        act(() => result.current.members.add());
        let taken = true;
        act(() => { taken = result.current.members.paste(0, WALLET); });
        expect(taken).toBe(false);
        act(() => { taken = result.current.members.paste(0, `${WALLET}, ${OTHER}`); });
        expect(taken).toBe(true);
        expect(result.current.members.rows.map((r) => r.address)).toEqual([WALLET, OTHER]);
    });

    it("a removed row never hands its key on, and an address that is no member says so", () => {
        const {result} = setup();
        act(() => { result.current.members.add(); });
        act(() => { result.current.members.paste(0, `${WALLET} ${THIRD}`); });
        const second = result.current.members.rows[1].id;
        expect(result.current.members.errors[1]).toBeTruthy();
        act(() => result.current.members.remove(0));
        expect(result.current.members.rows.map((r) => r.id)).toEqual([second]);
    });

    it("reads the rows again when the fields change elsewhere", () => {
        const {result} = setup(WALLET);
        expect(result.current.members.rows.map((r) => r.address)).toEqual([WALLET]);
        act(() => result.current.setFields({add: "", remove: OTHER}));
        expect(result.current.members.rows.map((r) => r.address)).toEqual([OTHER]);
    });
});
