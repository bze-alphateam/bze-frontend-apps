import {describe, expect, it} from "vitest";
import type {Dao, DaoVotingPowerResponse, ProposalRow, StakeSource} from "@bze/bze-ui-kit";

import {
    activityWords, closedOrEnds, featuredRow, hasNoVoters, lineageTo, myVoteOn, openRows, parseDaoTab, powerShare, proposalLine, shareLine, sourceTitles, treasuryText, votersText,
} from "./dao";
import {proposal} from "@/test-support/dao";

const NOW = Date.parse("2026-12-29T10:00:00Z");
const at = (iso: string) => String(Date.parse(iso) / 1000);
const row = (over: Partial<ProposalRow> = {}): ProposalRow => ({
    id: "20", title: "Sell", status: "VOTING", proposer: "bze1a", votingEnd: "2026-12-30T00:00:00Z", expedited: false,
    tally: {denominator: "12500", yes: "5000", no: "1000", abstain: "0"} as ProposalRow["tally"], ...over,
});
const voters = (over: object) => ({type: "DAO_TYPE_STAKE", members: [], electorate: {sr_ids: [], dr_denom: ""}, ...over}) as unknown as Dao;

describe("closedOrEnds", () => {
    const closed = (over: Partial<ProposalRow>, times: Record<string, string> | "loading" = {}) => closedOrEnds(row({votingEnd: "2026-12-02T10:00:00Z", ...over}), NOW, times);

    it("tells when a vote ends, and only the day once it is over", () => {
        expect(closed({votingEnd: "2026-12-30T00:30:00Z"})).toBe("Ends in 14 hours");
        expect(closed({status: "EXECUTED"})).toBe("2 Dec 2026");
        expect(closed({status: "REJECTED"}, "loading")).toBe("2 Dec 2026");
        expect(closed({status: "EXECUTED", expedited: true}, {20: "2026-12-01T10:00:00Z"})).toBe("1 Dec 2026");
        expect(closed({status: "CANCELLED"}, {20: "2026-11-20T10:00:00Z"})).toBe("20 Nov 2026");
    });

    it("never shows a planned end as the day it closed", () => {
        expect(closed({status: "CANCELLED"}, "loading")).toBe("");
        expect(closed({status: "CANCELLED"})).toBe("");
        expect(closed({status: "EXECUTED", votingEnd: "2026-12-30T00:00:00Z"})).toBe("");
        // Expedited: it may have settled before the planned end, which has passed.
        expect(closed({status: "EXECUTED", expedited: true, settledHeight: 500})).toBe("");
        expect(closed({status: "EXECUTED", expedited: true, settledHeight: 500}, "loading")).toBe("");
        expect(closed({status: "EXECUTED", expedited: true})).toBe("");
    });
});

describe("parseDaoTab", () => {
    it.each([["proposals", "proposals"], ["treasury", "treasury"], ["subdaos", "subdaos"], ["nope", "overview"], [null, "overview"]])("reads %s as %s", (value, tab) => {
        expect(parseDaoTab(value)).toBe(tab);
    });
});

describe("lineageTo", () => {
    it("gives the DAOs from one up to the token's own", () => {
        expect(lineageTo(["c", "b", "root", "account"], "root")).toEqual(["c", "b", "root"]);
    });

    it("stops at the first pass of the token's DAO, and is null for a DAO outside its tree", () => {
        expect(lineageTo(["b", "root", "b"], "root")).toEqual(["b", "root"]);
        expect(lineageTo(["x", "y"], "root")).toBeNull();
    });
});

describe("the voters", () => {
    it("tells a DAO nobody votes in", () => {
        expect(hasNoVoters(voters({}))).toBe(true);
        expect(hasNoVoters(voters({electorate: null}))).toBe(true);
        expect(hasNoVoters(voters({type: "DAO_TYPE_STATIC_LIST"}))).toBe(true);
        expect(hasNoVoters(voters({electorate: {sr_ids: ["7"], dr_denom: ""}}))).toBe(false);
        expect(hasNoVoters(voters({type: "DAO_TYPE_STATIC_LIST", members: ["a"]}))).toBe(false);
    });

    it("names the members or whose stakers", () => {
        expect(votersText(voters({type: "DAO_TYPE_STATIC_LIST", members: ["a", "b", "c"]}), [])).toBe("3 members");
        expect(votersText(voters({}), ["ALPHA", "ALPHA"])).toBe("ALPHA stakers");
        expect(votersText(voters({}), [])).toBe("Stakers");
    });
});

describe("the open proposals", () => {
    it("lists the soonest end first and features the next one still in voting", () => {
        const rows = openRows([
            proposal({id: "3", voting_end: at("2026-12-31T00:00:00Z")}),
            proposal({id: "1", voting_end: at("2026-12-28T00:00:00Z")}),
            proposal({id: "2", voting_end: at("2026-12-30T00:00:00Z")}),
        ]);

        expect(rows.map((item) => item.id)).toEqual(["1", "2", "3"]);
        expect(featuredRow(rows, NOW)?.id).toBe("2");
        expect(featuredRow(rows.slice(0, 1), NOW)?.id).toBe("1");
        expect(featuredRow([], NOW)).toBeUndefined();
    });

    it("says when it ends and how the vote stands", () => {
        expect(proposalLine(row(), "DAO_TYPE_STAKE", NOW)).toBe("Ends in 14 hours · 83.3% yes · 48% turnout");
        expect(proposalLine(row({votingEnd: "2026-12-29T09:00:00Z"}), "DAO_TYPE_STAKE", NOW)).toMatch(/^Voting ended · /);
    });

    it("gives the list its shares, and a dash without a tally", () => {
        expect(shareLine(row().tally)).toBe("83.3% · 48%");
        expect(shareLine(null)).toBe("—");
    });

    it("leaves the yes share out before any yes or no, and counts the votes of a member list", () => {
        const none = {denominator: "3", yes: "0", no: "0", abstain: "0"} as ProposalRow["tally"];
        const one = {denominator: "3", yes: "0", no: "0", abstain: "1"} as ProposalRow["tally"];

        expect(proposalLine(row({tally: none}), "DAO_TYPE_STAKE", NOW)).toBe("Ends in 14 hours · 0% turnout");
        expect(proposalLine(row({tally: one}), "DAO_TYPE_STATIC_LIST", NOW)).toBe("Ends in 14 hours · 1 of 3 voted");
    });
});

describe("myVoteOn", () => {
    const dao = {type: "DAO_TYPE_STAKE", name: "Council"} as const;
    const power = (weight: string) => ({current: "5", proposals: [{proposal_id: "20", eligible_weight: weight}]}) as DaoVotingPowerResponse;

    it("tells a vote, a vote still to cast and one that can't be cast", () => {
        expect(myVoteOn(dao, "20", power("5"), "YES")).toEqual({kind: "voted", text: "Voted yes"});
        expect(myVoteOn(dao, "20", power("5"), null)).toEqual({kind: "not-voted", text: "Not voted"});
        expect(myVoteOn(dao, "20", power("0"), null)).toEqual({kind: "cannot", text: "Can't vote"});
    });

    it("says nothing about what could not be read", () => {
        expect(myVoteOn(dao, "20", power("5"), undefined)).toEqual({kind: "unknown"});
        expect(myVoteOn(dao, "20", undefined, null)).toEqual({kind: "unknown"});
    });
});

describe("the words of the numbers", () => {
    it("writes a treasury in one value", () => {
        const coin = (ticker: string) => ({denom: ticker, ticker, amount: "2,000"}) as never;

        expect(treasuryText({rows: [], total: ""})).toBe("Empty");
        expect(treasuryText({rows: [coin("BZE")], total: "≈ $3,193"})).toBe("≈ $3,193");
        expect(treasuryText({rows: [coin("ALPHA")], total: ""})).toBe("2,000 ALPHA");
        expect(treasuryText({rows: [coin("ALPHA"), coin("BETA")], total: ""})).toBe("2 tokens");
    });

    it("gives the share of the voting power, and none of nothing", () => {
        expect(powerShare("2500", "12500")).toBe("20%");
        expect(powerShare("0", "0")).toBeUndefined();
    });

    it.each([["1", "3", "33.3%"], ["8309", "10000", "83%"], ["9999", "10000", "99.9%"], ["5", "10000", "0.05%"], ["1", "1", "100%"]])("writes %s of %s as %s", (part, whole, share) => {
        expect(powerShare(part, whole)).toBe(share);
    });

    it("names the voting sources as the Stake section does, a program by what it pays", () => {
        const pool: StakeSource = {kind: "dr", stakingDenom: "a", lockDays: 7, staked: "1", own: "0"};
        const program = (id: string): StakeSource => ({kind: "sr", id, stakingDenom: "a", lockDays: 7, staked: "1", own: "0"});
        const prizes: Record<string, string> = {"0007": "BZE", "0012": "BZE", "0013": "ALPHA"};
        const prizeOf = (id: string): string | undefined => prizes[id];

        expect(sourceTitles([pool, program("0007")])).toEqual(["Holders pool", "Fixed-term program #7"]);
        expect(sourceTitles([program("0007"), pool, program("0013")], prizeOf)).toEqual(["Fixed-term program (BZE)", "Holders pool", "Fixed-term program (ALPHA)"]);
        expect(sourceTitles([program("0007"), program("0012")], prizeOf)).toEqual(["Fixed-term program (BZE) #7", "Fixed-term program (BZE) #12"]);
    });

    it("says what moved and who was on the other side", () => {
        const who = {address: "bze1known", label: null, moniker: null};

        expect(activityWords({category: "received", counterparty: who}, () => "Alpha Dev Crew")).toEqual({title: "Received from", who: "Alpha Dev Crew"});
        expect(activityWords({category: "sent", counterparty: {...who, moniker: "Val"}}, () => undefined)).toEqual({title: "Sent to", who: "Val"});
        expect(activityWords({category: "burner", counterparty: null}, () => undefined)).toEqual({title: "Burner"});
    });
});
