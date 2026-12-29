import {beforeEach, describe, expect, it, vi} from "vitest";

const {stakingReward} = vi.hoisted(() => ({stakingReward: vi.fn()}));
vi.mock("./client", () => ({
    getRestClient: async () => ({bze: {rewards: {stakingReward}}}),
}));

import {getStakingRewardDenom} from "./staking_reward_denom";

beforeEach(() => stakingReward.mockReset());

describe("getStakingRewardDenom", () => {
    it("reads the reward by id and gives its staking denom", async () => {
        stakingReward.mockResolvedValue({staking_reward: {reward_id: "000000000007", staking_denom: "factory/bze1a/honey"}});
        expect(await getStakingRewardDenom("000000000007")).toBe("factory/bze1a/honey");
        expect(stakingReward).toHaveBeenCalledWith({rewardId: "000000000007"});
    });

    it("throws when the read fails or the answer has no reward", async () => {
        stakingReward.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({});
        await expect(getStakingRewardDenom("1")).rejects.toThrow("down");
        await expect(getStakingRewardDenom("1")).rejects.toThrow("without the staking denom");
    });
});
