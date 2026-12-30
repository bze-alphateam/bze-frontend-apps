// @vitest-environment jsdom
import {describe, expect, it} from "vitest";
import {browserStorage, type KeyValueStorage, withPageMemory} from "./browser-storage";

describe("browserStorage", () => {
    it("is the browser's localStorage", () => {
        expect(browserStorage()).toBe(window.localStorage);
    });
});

describe("withPageMemory", () => {
    const fails = (): never => { throw new Error("full"); };
    const browserWith = (over: Partial<KeyValueStorage> = {}) => {
        const values = new Map<string, string>();
        const storage: KeyValueStorage = {
            getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => { values.set(key, value); },
            removeItem: (key) => { values.delete(key); },
            ...over,
        };
        return {values, storage};
    };

    it("writes to the browser and reads what another tab wrote there", () => {
        const {values, storage} = browserWith();
        const memory = withPageMemory(() => storage);
        memory.setItem("a", "1");
        expect(values.get("a")).toBe("1");
        values.set("a", "2");
        expect(memory.getItem("a")).toBe("2");
        memory.removeItem("a");
        expect([values.has("a"), memory.getItem("a")]).toEqual([false, null]);
    });

    it.each<[string, () => KeyValueStorage | null]>([
        ["is missing", () => null],
        ["throws on access", fails],
        ["is full", () => browserWith({setItem: fails}).storage],
        ["can't be read", () => browserWith({getItem: fails}).storage],
    ])("keeps the value in the page when the browser's storage %s", (_, browser) => {
        const memory = withPageMemory(browser);
        memory.setItem("a", "1");
        expect(memory.getItem("a")).toBe("1");
        memory.removeItem("a");
        expect(memory.getItem("a")).toBeNull();
    });

    it("answers with its own last change, not the old value the browser kept", () => {
        const {values, storage} = browserWith({setItem: fails, removeItem: fails});
        values.set("a", "old");
        const memory = withPageMemory(() => storage);
        expect(memory.getItem("a")).toBe("old");
        memory.setItem("a", "new");
        expect(memory.getItem("a")).toBe("new");
        memory.removeItem("a");
        expect(memory.getItem("a")).toBeNull();
    });
});
