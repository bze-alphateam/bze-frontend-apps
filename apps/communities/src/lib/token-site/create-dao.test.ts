import {describe, expect, it} from "vitest";
import type {DaoConfig, DaoStakeSource} from "@bze/bze-ui-kit";

import {ALPHA, PARAMS, ROOT, STAKING} from "@/test-support/dao";

import {longEnough, rulesPresets, rulesRows, startingVoters, voterOptions, votersNames} from "./create-dao";

const ofAlpha = STAKING.filter((source) => source.stakingDenom === ALPHA);
const prizeOf = (id: string) => ({"0012": "BZE", "0013": "TUSDC"})[id];
const options = (sources: DaoStakeSource[], electorate = {sr_ids: ["0012"], dr_denom: ALPHA}, params = PARAMS) =>
    voterOptions({sources, params, electorate, denom: ALPHA, ticker: "ALPHA", prizeOf});

describe("the voters of a new DAO", () => {
    it("start with every source that locks long enough and has stake", () => {
        const start = (sources: DaoStakeSource[]) => startingVoters(ALPHA, {sources, params: PARAMS});
        expect(start(ofAlpha)).toEqual({electorate: {sr_ids: [], dr_denom: ALPHA}, hasSources: true, live: true});
        expect(start([ofAlpha[0], {...ofAlpha[1], staked: "1"}, ofAlpha[2]]).electorate).toEqual({sr_ids: ["0012"], dr_denom: ALPHA});
        expect(startingVoters(ALPHA, {sources: [ofAlpha[2]], params: PARAMS}).hasSources).toBe(false);
        expect(startingVoters(ALPHA, {sources: [ofAlpha[1]], params: PARAMS})).toEqual({electorate: {sr_ids: [], dr_denom: ""}, hasSources: true, live: false});
    });

    it("are offered by what they are, the ones that can't vote last with why", () => {
        expect(options([ofAlpha[2], ofAlpha[1], ofAlpha[0]]).map(({title, sub, selected, disabled}) => [title, sub, selected, disabled])).toEqual([
            ["Holders pool", "7 days to unlock", true, false],
            ["Fixed-term program, pays BZE", "14 days to unlock", true, false],
            ["Fixed-term program, pays TUSDC", "Unlocks in 3 days. A DAO needs 5 or more.", false, true],
        ]);
    });

    it("stop at the most programs a DAO can have", () => {
        const second: DaoStakeSource = {...ofAlpha[1], id: "0020"};
        const [, first, other] = options([...ofAlpha.slice(0, 2), second], undefined, {...PARAMS, max_sr_per_dao: "1"});
        expect(first).toMatchObject({selected: true, disabled: false});
        expect(other).toMatchObject({disabled: true, sub: "A DAO can vote with at most 1 program."});
    });

    it("are named in one line", () => {
        expect(votersNames(ofAlpha, {sr_ids: ["0012"], dr_denom: ALPHA}, prizeOf)).toBe("Holders pool, Fixed-term program (BZE)");
        expect(longEnough(5)).toBe("5 days or more");
        expect(longEnough(1)).toBe("1 day or more");
    });
});

describe("the rules of a new DAO", () => {
    it("start from three presets, the one for a token first with its deposit", () => {
        const presets = rulesPresets(ALPHA, () => "20000000");
        expect(presets.map(({name, line}) => [name, line])).toEqual([
            ["Token community", "For many voters"], ["Simple majority", "Calm and predictable"], ["Small council", "3-15 people who act fast"],
        ]);
        expect(presets[0].rules).toMatchObject({depositAmount: "1000", depositDenom: ALPHA});
    });

    it("are read back a row each", () => {
        const config: DaoConfig = {
            ...ROOT.config, voting_period: "604800s", proposal_deposit: {denom: ALPHA, amount: "10000000"}, deposit_refund_policy: "ONLY_PASSED",
        };
        const rows = (over: Partial<DaoConfig> = {}) => rulesRows({...config, ...over}, ({amount}) => `${Number(amount) / 1_000_000} ALPHA`).map(({label, value, sub}) => [label, value, sub]);
        expect(rows()).toEqual([
            ["Turnout", "33.4%", undefined],
            ["Yes", "More than 50% of voters", undefined],
            ["Voting time", "7 days", undefined],
            ["Expedited", "1 day", "Early with more than 66.7% of all voting power"],
            ["Who can propose", "Only stakers", undefined],
            ["Proposal cost", "None", undefined],
            ["Proposal deposit", "10 ALPHA", "Back only if it passes"],
        ]);
        const other = rows({allow_expedite: false, open_submission: true, proposal_cost: {denom: ALPHA, amount: "1000000"}, cost_destination: "BURN", proposal_deposit: null});
        expect(other.slice(3)).toEqual([
            ["Expedited", "Not allowed", undefined], ["Who can propose", "Anyone", undefined], ["Proposal cost", "1 ALPHA", "Burned"], ["Proposal deposit", "None", undefined],
        ]);
    });
});
