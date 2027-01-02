import { describe, it, expect } from "vitest";
import { hallOfFameMemberLines, hallOfFameMissedText, hallOfFameRuleText, parseHallOfFame, type HallOfFameMember } from "./hall-of-fame";

// The explorer's crown-card sentence, used when `rules` holds nothing to word.
const FALLBACK = "Active validators that vote on the latest proposals and almost never miss a block.";

// Scan's answer as it is today: `rules` with every field.
const RULES = { proposals: 4, max_missed_blocks: 10, signed_blocks_window: 10000, max_seconds_back: 600, upgrade: { height: 4405155, name: "v8.3.0" } };

const member = (overrides: Partial<HallOfFameMember> = {}): HallOfFameMember => ({
    operator_address: "bzevaloper1alice",
    missed_blocks: 3,
    signed_blocks_window: 10000,
    recent_votes: { voted: 4, of: 4 },
    ...overrides,
});

const rule = (rules: unknown, items: unknown[] = [{ operator_address: "bzevaloper1alice", recent_votes: { voted: 4, of: 4 } }]) =>
    hallOfFameRuleText(parseHallOfFame({ items, next_cursor: null, rules }));

describe("parseHallOfFame", () => {
    it("keeps Scan's order and the fields it reads, and ignores fields it doesn't know", () => {
        const fame = parseHallOfFame({
            items: [
                { operator_address: "bzevaloper1b", moniker: "B", missed_blocks: 0, signed_blocks_window: 10000, recent_votes: { voted: 4, of: 4 }, new_field: 1 },
                { operator_address: "bzevaloper1a", missed_blocks: null, signed_blocks_window: null },
            ],
            next_cursor: null,
            rules: { ...RULES, not_slashed_since_upgrade: true },
        });

        expect(fame.items.map((m) => m.operator_address)).toEqual(["bzevaloper1b", "bzevaloper1a"]);
        expect(fame.items[1]).toEqual({ operator_address: "bzevaloper1a", missed_blocks: null, signed_blocks_window: null, recent_votes: null });
        expect(fame.rules).toEqual({ proposals: 4, max_missed_blocks: 10, signed_blocks_window: 10000, max_seconds_back: 600, upgrade: { name: "v8.3.0" } });
    });

    it("drops an item without an operator address, and reads a missing or broken rules object as empty", () => {
        const fame = parseHallOfFame({ items: [{ moniker: "nobody" }, null, { operator_address: "bzevaloper1a" }] });
        expect(fame.items.map((m) => m.operator_address)).toEqual(["bzevaloper1a"]);
        expect(fame.rules).toEqual({});
        expect(parseHallOfFame({ items: [], rules: "4 proposals" }).rules).toEqual({});
        expect(parseHallOfFame({ items: [], rules: { proposals: "4", upgrade: { height: 1 } } }).rules).toEqual({});
    });

    it("keeps each validator once, at its first place", () => {
        const fame = parseHallOfFame({
            items: [
                { operator_address: "bzevaloper1a", missed_blocks: 1 },
                { operator_address: "bzevaloper1b" },
                { operator_address: "bzevaloper1a", missed_blocks: 9 },
            ],
        });
        expect(fame.items.map((m) => m.operator_address)).toEqual(["bzevaloper1a", "bzevaloper1b"]);
        expect(fame.items[0].missed_blocks).toBe(1);
    });

    it("throws when Scan sends no list", () => {
        expect(() => parseHallOfFame(null)).toThrow();
        expect(() => parseHallOfFame({ error: "not found" })).toThrow();
        expect(() => parseHallOfFame({ items: "none" })).toThrow();
    });
});

describe("hallOfFameRuleText", () => {
    it("words every condition Scan states", () => {
        expect(rule(RULES)).toBe(
            "Active validators that voted on every one of the last 4 proposals, whatever their vote, missed no more than 10 of the last 10,000 blocks and came back within 10 minutes of the v8.3.0 upgrade halt.",
        );
    });

    it("follows other values, so nothing is hardcoded", () => {
        expect(
            rule(
                { proposals: 7, max_missed_blocks: 25, signed_blocks_window: 30000, max_seconds_back: 1200, upgrade: { height: 9, name: "v9.0.0" } },
                [{ operator_address: "bzevaloper1a", recent_votes: { voted: 7, of: 7 } }],
            ),
        ).toBe(
            "Active validators that voted on every one of the last 7 proposals, whatever their vote, missed no more than 25 of the last 30,000 blocks and came back within 20 minutes of the v9.0.0 upgrade halt.",
        );
    });

    it("has no upgrade clause while Scan has decided no upgrade", () => {
        expect(rule({ ...RULES, upgrade: null })).toBe(
            "Active validators that voted on every one of the last 4 proposals, whatever their vote, missed no more than 10 of the last 10,000 blocks.",
        );
    });

    it("counts the proposals that have closed while fewer have than the rule asks", () => {
        expect(rule(RULES, [{ operator_address: "bzevaloper1a", recent_votes: { voted: 2, of: 2 } }])).toMatch(/^Active validators that voted on every one of the last 2 proposals/);
    });

    it("leaves out a condition whose value is missing, and never claims one Scan didn't state", () => {
        expect(rule({ proposals: 4, max_missed_blocks: 10, signed_blocks_window: null, upgrade: null })).toBe(
            "Active validators that voted on every one of the last 4 proposals, whatever their vote, missed no more than 10 blocks.",
        );
        // An upgrade without the seconds allowed back: no upgrade clause.
        expect(rule({ max_missed_blocks: 10, upgrade: { name: "v8.3.0" } })).toBe("Active validators that missed no more than 10 blocks.");
        expect(rule({ proposals: 4 })).toBe("Active validators that voted on every one of the last 4 proposals, whatever their vote.");
    });

    it("falls back to the explorer's general sentence when the rules say nothing", () => {
        expect(rule(undefined)).toBe(FALLBACK);
        expect(rule({ something_new: 1 })).toBe(FALLBACK);
    });

    it("words one proposal, one block and short waits in the singular, and odd waits in seconds", () => {
        expect(
            rule(
                { proposals: 1, max_missed_blocks: 1, signed_blocks_window: 10000, max_seconds_back: 60, upgrade: { name: "v8.3.0" } },
                [{ operator_address: "bzevaloper1a", recent_votes: { voted: 1, of: 1 } }],
            ),
        ).toBe(
            "Active validators that voted on the last proposal, whatever their vote, missed no more than 1 of the last 10,000 blocks and came back within 1 minute of the v8.3.0 upgrade halt.",
        );
        expect(rule({ ...RULES, max_seconds_back: 90 })).toMatch(/came back within 90 seconds of the v8\.3\.0 upgrade halt\.$/);
        expect(rule({ ...RULES, max_seconds_back: 30 })).toMatch(/came back within 30 seconds of/);
        expect(rule({ ...RULES, max_seconds_back: 1 })).toMatch(/came back within 1 second of/);
        expect(rule({ max_missed_blocks: 1 })).toBe("Active validators that missed no more than 1 block.");
    });

    it("never says 0 minutes, 0 proposals or no more than 0 blocks", () => {
        expect(rule({ ...RULES, max_seconds_back: 0 })).not.toMatch(/came back/);
        expect(rule({ ...RULES, max_missed_blocks: 0 })).toMatch(/, missed none of the last 10,000 blocks and came back/);
        expect(rule({ max_missed_blocks: 0 })).toBe("Active validators that missed no blocks.");
        // No proposal has closed yet: no votes clause.
        expect(rule({ ...RULES, upgrade: null }, [{ operator_address: "bzevaloper1a", recent_votes: { voted: 0, of: 0 } }])).toBe(
            "Active validators that missed no more than 10 of the last 10,000 blocks.",
        );
        expect(rule({ proposals: 0 })).toBe(FALLBACK);
    });
});

describe("a member's lines", () => {
    const rules = parseHallOfFame({ items: [], rules: RULES }).rules;

    it("states the missed blocks with the rule's allowance", () => {
        expect(hallOfFameMissedText(member(), rules)).toBe("Missed 3 of the last 10,000 blocks (10 allowed)");
        expect(hallOfFameMissedText(member({ missed_blocks: 0 }), rules)).toBe("Missed no blocks in the last 10,000 blocks (10 allowed)");
        expect(hallOfFameMissedText(member({ missed_blocks: 0, signed_blocks_window: 1 }), { max_missed_blocks: 1 })).toBe(
            "Missed no blocks in the last block (1 allowed)",
        );
        expect(hallOfFameMissedText(member({ missed_blocks: null }), rules)).toBe("Signing record not known yet (10 allowed)");
        expect(hallOfFameMissedText(member({ missed_blocks: 2, signed_blocks_window: null }), {})).toBe("Missed 2 of the window's blocks");
        expect(hallOfFameMissedText(member({ missed_blocks: 2, signed_blocks_window: 20000 }), { max_missed_blocks: 5 })).toBe(
            "Missed 2 of the last 20,000 blocks (5 allowed)",
        );
    });

    it("states the votes, then the signing line, and no votes line when Scan didn't count them", () => {
        const votes = (recent_votes: HallOfFameMember["recent_votes"]) => hallOfFameMemberLines(member({ recent_votes }), rules)[0];
        expect(hallOfFameMemberLines(member(), rules)).toEqual([
            "Voted on all of the last 4 proposals",
            "Missed 3 of the last 10,000 blocks (10 allowed)",
        ]);
        expect(votes({ voted: 1, of: 1 })).toBe("Voted on the last proposal");
        expect(votes({ voted: 2, of: 4 })).toBe("Voted on 2 of the last 4 proposals");
        expect(votes({ voted: 0, of: 0 })).toBe("No proposal has closed yet");
        expect(hallOfFameMemberLines(member({ recent_votes: null }), rules)).toEqual(["Missed 3 of the last 10,000 blocks (10 allowed)"]);
    });
});
