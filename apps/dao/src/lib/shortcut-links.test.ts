import {describe, expect, it} from "vitest";
import {composerLinkOf} from "@bze/bze-ui-kit";
import {acceptShortcutHref, shortcutHref} from "./shortcut-links";

const linkOf = (href: string) => composerLinkOf(new URL(href, "https://dao.example").search);

describe("the composer links", () => {
    it("links from the DAO page to the composer", () => {
        expect(shortcutHref("4", "join")).toBe("/dao/4/propose?shortcut=join");
        expect(shortcutHref("4", "leave")).toBe("/dao/4/propose?shortcut=leave");
        expect(acceptShortcutHref("4", "9")).toBe("/dao/4/propose?shortcut=accept&dao=9");
    });

    it("the composer reads them back", () => {
        expect(linkOf(shortcutHref("4", "join"))).toEqual({kind: "shortcut", shortcut: "join"});
        expect(linkOf(acceptShortcutHref("4", "9"))).toEqual({kind: "accept", daoId: "9"});
    });
});
