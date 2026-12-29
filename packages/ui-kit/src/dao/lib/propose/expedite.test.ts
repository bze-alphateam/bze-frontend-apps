import {describe, expect, it} from "vitest";
import {CONFIG, DAO, STAKE_DAO} from "../../test/composer-fixtures";
import {expeditedLines, expeditedText} from "./expedite";

const texts = (...args: Parameters<typeof expeditedLines>) => expeditedLines(...args).map((l) => l.text);

describe("expeditedLines", () => {
    it("a member list: its own period and bars, against all its members, and no delay", () => {
        expect(texts(DAO, "43200s")).toEqual(["Voting time: 1 day", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all members"]);
        expect(texts({...DAO, config: {...CONFIG, expedited_period: "5400s"}}, "0s")[0]).toBe("Voting time: 1 hour 30 minutes");
    });

    it("a stake DAO counts voting power and adds the earliest settle", () => {
        expect(texts(STAKE_DAO, "43200s")).toEqual([
            "Voting time: 1 day", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all voting power", "Earliest settle: 12 hours after submission",
        ]);
    });

    it("a stake DAO without a delay has no earliest settle", () => {
        expect(texts(STAKE_DAO, "0s")).toEqual(["Voting time: 1 day", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all voting power"]);
    });

    it("only the line above the bars is a caption, and the text for the switch reads on from it", () => {
        const lines = expeditedLines(DAO, "0s");
        expect(lines.filter((l) => l.caption).map((l) => l.text)).toEqual(["Settles early when"]);
        expect(expeditedText(lines)).toBe("Voting time: 1 day. Settles early when: Turnout: 60%. Yes: more than 70% of all members.");
    });

    it("a duration that cannot be read has no line", () => {
        expect(texts({...STAKE_DAO, config: {...CONFIG, expedited_period: "?"}}, "?")).toEqual(["Settles early when", "Turnout: 60%", "Yes: more than 70% of all voting power"]);
    });

    it("a stake DAO whose expedited vote ends before the delay can't settle early, so its expedited bars are not shown", () => {
        // 6 hours expedited, 12 hours delay
        const six = {...CONFIG, expedited_period: "21600s"};
        expect(texts({...STAKE_DAO, config: six}, "43200s")).toEqual(["Voting time: 6 hours", "Can't settle early: the normal turnout and yes apply"]);
        // a member list has no delay
        expect(texts({...DAO, config: six}, "43200s")).toEqual(["Voting time: 6 hours", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all members"]);
        // exactly the delay can settle early
        expect(texts({...STAKE_DAO, config: {...CONFIG, expedited_period: "43200s"}}, "43200s")).toContain("Earliest settle: 12 hours after submission");
    });
});
