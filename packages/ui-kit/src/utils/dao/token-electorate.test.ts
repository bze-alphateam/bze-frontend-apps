import {describe, expect, it} from "vitest";
import {pickTokenElectorate} from "./token-electorate";

const DENOM = "factory/bze1owner/uhoney";
const PARAMS = {max_sr_per_dao: "2", min_electorate_lock_days: 5};
const sr = (id: number, lock: number, staked_amount: string, staking_denom = DENOM) => ({reward_id: String(id), staking_denom, lock, staked_amount});

describe("pickTokenElectorate", () => {
    it("takes the token's own rewards with a long enough lock, the most staked first, up to the chain's cap", () => {
        const e = pickTokenElectorate({
            denom: DENOM,
            rewards: [sr(1, 10, "5"), sr(2, 4, "900"), sr(3, 10, "7"), sr(4, 10, "7"), sr(5, 30, "900", "ulp_1")],
            denomReward: {staking_denom: DENOM, lock: 7, staked_amount: "0"},
            params: PARAMS,
        });
        expect(e.electorate).toEqual({sr_ids: ["3", "4"], dr_denom: DENOM});
        expect(e.leftOut).toBe(1);
        expect(e.live).toBe(true);
        expect(e.ineligible).toEqual([{label: "Simple reward #2", reason: "lock 4 days, needs 5"}]);
    });

    it("is not live while nobody stakes, and has no sources without a reward", () => {
        expect(pickTokenElectorate({denom: DENOM, rewards: [sr(1, 7, "0")], params: PARAMS})).toMatchObject({hasSources: true, live: false});
        expect(pickTokenElectorate({denom: DENOM, rewards: [], params: PARAMS})).toMatchObject({hasSources: false, live: false});
    });
});
