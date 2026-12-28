import {describe, expect, it} from "vitest";
import type {DaoControllerResponse} from "@bze/bze-ui-kit";
import {describeControl, type KnownDao} from "./dao-control";

const DAO = "bze1dao";
const dao = (over: Partial<{admin: string; pending_admin: string}> = {}) => ({address: DAO, admin: "bze1person", pending_admin: "", ...over});
const known = (entries: Record<string, KnownDao> = {}) => new Map<string, KnownDao>([[DAO, {id: "1", name: "Mine"}], ...Object.entries(entries)]);
const walk = (end_reason: DaoControllerResponse["end_reason"], path: string[], controller: string): DaoControllerResponse => ({controller, end_reason, path});

describe("describeControl", () => {
    it("a self-owned DAO has no admin", () => {
        const state = describeControl(dao({admin: DAO}), walk("SELF_OWNED", [DAO], DAO), known());
        expect(state).toMatchObject({kind: "self-owned", headline: "Nobody", externalAccount: false, steps: []});
    });

    it("an account admin", () => {
        const state = describeControl(dao(), walk("ACCOUNT", [DAO], "bze1person"), known());
        expect(state.kind).toBe("account");
        expect(state.headline).toBe("Admin is an account");
    });

    it("an admin that is another DAO: the chain ends at its voters", () => {
        const state = describeControl(dao({admin: "bze1b"}), walk("SELF_OWNED", [DAO, "bze1b"], "bze1b"), known({bze1b: {id: "2", name: "B"}}));
        expect(state.kind).toBe("dao");
        expect(state.headline).toBe("Admin is the DAO B");
        expect(state.steps.map((s) => s.kind)).toEqual(["dao", "dao", "voters"]);
    });

    describe("externalAccount: a plain account, not a vote, ends up in control", () => {
        const b = known({bze1b: {id: "2", name: "B"}});
        const viaB = dao({admin: "bze1b"});

        it.each<[string, boolean, ReturnType<typeof describeControl>]>([
            ["the admin is an account", true, describeControl(dao(), walk("ACCOUNT", [DAO], "bze1person"), known())],
            ["the admin is an account and the walk failed", true, describeControl(dao(), null, known())],
            ["the admin DAO is run by an account", true, describeControl(viaB, walk("ACCOUNT", [DAO, "bze1b"], "bze1boss"), b)],
            ["the DAO is its own admin", false, describeControl(dao({admin: DAO}), walk("SELF_OWNED", [DAO], DAO), known())],
            ["the admin DAO is run by its voters", false, describeControl(viaB, walk("SELF_OWNED", [DAO, "bze1b"], "bze1b"), b)],
            ["the chain loops", false, describeControl(viaB, walk("CYCLE", [DAO, "bze1b"], DAO), b)],
            ["the chain is too long", false, describeControl(viaB, walk("DEPTH_CAP", [DAO, "bze1b"], "bze1b"), b)],
            ["the admin DAO's own chain could not be read", false, describeControl(viaB, null, b)],
            ["the admin could not be checked", false, describeControl(dao(), null, known(), new Set(["bze1person"]))],
        ])("%s: %s", (_name, expected, state) => {
            expect(state.externalAccount).toBe(expected);
            // the fact is data: the card has the words, and the old warning sentence is gone
            expect(state).not.toHaveProperty("warning");
            expect(JSON.stringify(state)).not.toMatch(/run any message as the DAO|without a vote|spending its treasury/);
        });
    });

    it("an admin DAO controlled by an account ends at that account", () => {
        const state = describeControl(dao({admin: "bze1b"}), walk("ACCOUNT", [DAO, "bze1b"], "bze1boss"), known({bze1b: {id: "2", name: "B"}}));
        expect(state.steps.at(-1)).toEqual({kind: "account", address: "bze1boss"});
    });

    it("a CYCLE walk names the DAO it loops back to and says control stays with these DAOs", () => {
        const state = describeControl(dao({admin: "bze1b"}), walk("CYCLE", [DAO, "bze1b"], DAO), known({bze1b: {id: "2", name: "B"}}));
        expect(state.note).toBe("The admin chain loops back to Mine, so control stays with these DAOs.");
        expect(state.steps.at(-1)).toEqual({kind: "loop", address: DAO, dao: {id: "1", name: "Mine"}});
    });

    it("a DEPTH_CAP walk ends on the 16th DAO", () => {
        const state = describeControl(dao({admin: "bze1b"}), walk("DEPTH_CAP", [DAO, "bze1b"], "bze1b"), known({bze1b: {id: "2", name: "B"}}));
        expect(state.note).toMatch(/16th DAO/);
        expect(state.steps.at(-1)).toMatchObject({kind: "cap", address: "bze1b"});
    });

    it("an admin DAO is still named when the controller query failed", () => {
        const state = describeControl(dao({admin: "bze1b"}), null, known({bze1b: {id: "2", name: "B"}}));
        expect(state.kind).toBe("dao");
        expect(state.steps).toHaveLength(2);
    });

    it("a pending nomination names the nominee", () => {
        const state = describeControl(dao({pending_admin: "bze1next"}), walk("ACCOUNT", [DAO], "bze1person"), known());
        expect(state.pending).toMatchObject({nominee: "bze1next"});
        expect(state.pending?.text).toBe("bze1next is nominated as the new admin.");
    });

    it("a nominee that is a DAO is shown by name", () => {
        const state = describeControl(dao({pending_admin: "bze1n"}), null, known({bze1n: {id: "7", name: "Nominee DAO"}}));
        expect(state.pending?.text).toMatch(/^Nominee DAO is nominated/);
    });

    it("an admin whose type could not be checked is not called an account", () => {
        const state = describeControl(dao(), null, known(), new Set(["bze1person"]));
        expect(state).toMatchObject({kind: "unknown", headline: "Admin (could not check whether it is an account or a DAO)"});
    });

    it("a controller answer settles the admin even when the by-address lookup failed", () => {
        const state = describeControl(dao(), walk("ACCOUNT", [DAO], "bze1person"), known(), new Set(["bze1person"]));
        expect(state.kind).toBe("account");
    });
});
