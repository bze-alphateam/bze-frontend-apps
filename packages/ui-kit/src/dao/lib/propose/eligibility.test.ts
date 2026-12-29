import {describe, expect, it} from "vitest";
import type {DaoVotingPowerResponse} from "../../../types/dao";
import type {Part} from "../dao-view-loader";
import type {StakeSource} from "../dao-voters";
import {CONFIG, DAO, OTHER, PARAMS, STAKE_DAO, THIRD, WALLET} from "../../test/composer-fixtures";
import {proposeBlock, proposerStatus, type EligibilityInput} from "./eligibility";

const power = (current: string): Part<DaoVotingPowerResponse | null> => ({ok: true, value: {current, proposals: []}});
const source = (staked: string, own = "0"): StakeSource => ({kind: "sr", id: "17", stakingDenom: "ubze", lockDays: 7, staked, own});
const open = (dao: typeof DAO, on: boolean) => ({...dao, config: {...CONFIG, open_submission: on}});

const base = (over: Partial<EligibilityInput> = {}): EligibilityInput => ({
    dao: DAO, params: PARAMS, wallet: WALLET, power: power("0"), openCount: 0, sources: {ok: true, value: []}, ...over,
});

describe("proposerStatus", () => {
    describe("a member-list DAO", () => {
        it("a member may propose", () => {
            expect(proposerStatus(base())).toEqual({kind: "allowed"});
            expect(proposerStatus(base({wallet: WALLET.toUpperCase()}))).toMatchObject({kind: "allowed"});
        });
        it("someone else may not, unless the DAO is open", () => {
            expect(proposerStatus(base({wallet: THIRD}))).toMatchObject({kind: "not-a-voter", cause: "not-member"});
            expect(proposerStatus(base({dao: open(DAO, true), wallet: THIRD}))).toEqual({kind: "allowed"});
        });
        it("a DAO without members has no voters", () => {
            expect(proposerStatus(base({dao: {...DAO, members: []}}))).toMatchObject({kind: "blocked", cause: "no-voters"});
        });
    });

    describe("a stake DAO", () => {
        const stake = (over: Partial<EligibilityInput> = {}) => base({dao: STAKE_DAO, sources: {ok: true, value: [source("1000")]}, ...over});

        it("stake now is only a maybe: the join rule is the chain's to check", () => {
            expect(proposerStatus(stake({power: power("500")}))).toEqual({kind: "maybe"});
        });
        it("no stake at all is clearly not a voter", () => {
            expect(proposerStatus(stake({power: power("0")}))).toMatchObject({kind: "not-a-voter", cause: "no-stake"});
        });
        it("an open stake DAO takes anyone", () => {
            expect(proposerStatus(stake({dao: open(STAKE_DAO, true), power: power("0")}))).toMatchObject({kind: "allowed"});
        });
        it("a power the chain could not give leaves the decision to the chain", () => {
            expect(proposerStatus(stake({power: {ok: false}}))).toEqual({kind: "unknown"});
            expect(proposerStatus(stake({power: {ok: true, value: null}}))).toEqual({kind: "unknown"});
        });
        it("no stake in the sources, or only the DAO's own, means no voters", () => {
            expect(proposerStatus(stake({sources: {ok: true, value: [source("0")]}}))).toMatchObject({kind: "blocked"});
            expect(proposerStatus(stake({sources: {ok: true, value: [source("700", "700")]}}))).toMatchObject({kind: "blocked"});
            expect(proposerStatus(stake({sources: {ok: true, value: [source("700", "300")]}, power: power("1")}))).toMatchObject({kind: "maybe"});
        });
        it("sources that could not be read do not block", () => {
            expect(proposerStatus(stake({sources: {ok: false}, power: power("1")}))).toMatchObject({kind: "maybe"});
        });
        it("an electorate that is gone has no voters", () => {
            expect(proposerStatus(stake({dao: {...STAKE_DAO, electorate: null}}))).toMatchObject({kind: "blocked"});
        });
    });

    describe("open proposals", () => {
        it("blocks everyone at the limit", () => {
            const status = proposerStatus(base({openCount: 10}));
            expect(status).toMatchObject({kind: "blocked", cause: "full"});
            expect(proposerStatus(base({openCount: 10, dao: open(DAO, true)}))).toMatchObject({kind: "blocked"});
        });
        it("one below the limit is fine; an unknown count does not block", () => {
            expect(proposerStatus(base({openCount: 9}))).toMatchObject({kind: "allowed"});
            expect(proposerStatus(base({openCount: null}))).toMatchObject({kind: "allowed"});
        });
    });

    it("another wallet that is a member passes", () => {
        expect(proposerStatus(base({wallet: OTHER}))).toMatchObject({kind: "allowed"});
    });
});

describe("proposeBlock", () => {
    const stake = (over: Partial<EligibilityInput> = {}) => base({dao: STAKE_DAO, sources: {ok: true, value: [source("1000")]}, ...over});

    it("names each certain block with its short reason and what to do, in one sentence", () => {
        expect(proposeBlock(proposerStatus(base({wallet: THIRD})))).toEqual({
            cause: "not-member", title: "Only members can propose", message: "Ask a member to propose adding you.",
        });
        const noStake = proposerStatus(stake({power: power("0")}));
        expect(proposeBlock(noStake, "HONEY")).toEqual({
            cause: "no-stake", title: "Only stakers can propose", message: "Stake HONEY in one of its rewards on the DEX, then propose from the next block on.",
        });
        expect(proposeBlock(noStake)?.message).toBe("Stake in one of its rewards on the DEX, then propose from the next block on.");
        expect(proposeBlock(proposerStatus(base({dao: {...DAO, members: []}})))).toEqual({
            cause: "no-voters", title: "Nobody can vote here yet", message: "Its admin has to set up its voters first.",
        });
        expect(proposeBlock(proposerStatus(base({openCount: 10})))).toEqual({
            cause: "full", title: "Every proposal slot is in use", message: "Wait for one to be settled.",
        });
    });

    it("is null when the wallet may propose, might (some stake), or the status is not known", () => {
        expect(proposeBlock(proposerStatus(base()))).toBeNull();
        expect(proposeBlock(proposerStatus(stake({power: power("500")})))).toBeNull();
        expect(proposeBlock(proposerStatus(stake({power: {ok: false}})))).toBeNull();
        expect(proposeBlock(null)).toBeNull();
    });
});
