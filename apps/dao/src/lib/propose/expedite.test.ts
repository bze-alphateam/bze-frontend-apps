import {describe, expect, it} from "vitest";
import {CONFIG, DAO, STAKE_DAO} from "@/test/composer-fixtures";
import {expeditedLines} from "./expedite";

describe("expeditedLines", () => {
    it("a member list: its own period and bars, against all its members, and no delay", () => {
        expect(expeditedLines(DAO, "43200s")).toEqual(["Voting time: 1 day", "Turnout: 60%", "Yes: more than 70% of all members"]);
        expect(expeditedLines({...DAO, config: {...CONFIG, expedited_period: "5400s"}}, "0s")[0]).toBe("Voting time: 1 hour 30 minutes");
    });

    it("a stake DAO counts voting power and adds the earliest settle", () => {
        expect(expeditedLines(STAKE_DAO, "43200s")).toEqual([
            "Voting time: 1 day", "Turnout: 60%", "Yes: more than 70% of all voting power", "Earliest settle: 12 hours after submission",
        ]);
    });

    it("a stake DAO without a delay has no earliest settle", () => {
        expect(expeditedLines(STAKE_DAO, "0s")).toEqual(["Voting time: 1 day", "Turnout: 60%", "Yes: more than 70% of all voting power"]);
    });

    it("a duration that cannot be read has no line", () => {
        expect(expeditedLines({...STAKE_DAO, config: {...CONFIG, expedited_period: "?"}}, "?")).toEqual(["Turnout: 60%", "Yes: more than 70% of all voting power"]);
    });

    it("a stake DAO whose expedited vote ends before the delay can't settle early, so its expedited bars are not shown", () => {
        // 6 hours expedited, 12 hours delay
        const six = {...CONFIG, expedited_period: "21600s"};
        expect(expeditedLines({...STAKE_DAO, config: six}, "43200s")).toEqual(["Voting time: 6 hours", "Can't settle early: the normal turnout and yes apply"]);
        // a member list has no delay
        expect(expeditedLines({...DAO, config: six}, "43200s")).toEqual(["Voting time: 6 hours", "Turnout: 60%", "Yes: more than 70% of all members"]);
        // exactly the delay can settle early
        expect(expeditedLines({...STAKE_DAO, config: {...CONFIG, expedited_period: "43200s"}}, "43200s")).toContain("Earliest settle: 12 hours after submission");
    });
});
