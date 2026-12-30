import {getRestClient} from "./client";

/**
 * The denom a staking reward stakes, read by reward id. Throws when the reward cannot be read, so
 * an outage never looks like a program of another token.
 */
export async function getStakingRewardDenom(rewardId: string): Promise<string> {
    const client = await getRestClient();
    const {staking_reward: reward} = await client.bze.rewards.stakingReward({rewardId});
    if (!reward?.staking_denom) {
        throw new Error(`the node answered without the staking denom of reward ${rewardId}`);
    }

    return reward.staking_denom;
}
