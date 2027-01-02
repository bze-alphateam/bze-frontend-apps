/**
 * The unit of the fields that hold an amount as plain text or a plain number: the builder shows it next to the
 * field, so 100 is never read as 100 BZE. Keyed by `<message proto name>.<field>`. Every registered
 * string or integer field is either here or on the test's list of fields that hold no amount.
 */
const SMALLEST = "in the token's smallest unit, e.g. 1000000 for 1 BZE";
const COIN_TEXT = "an amount glued to its denom, in the token's smallest unit, e.g. 1000000ubze";
const PRICE = "a price in smallest units: the quote token's smallest unit per smallest unit of the base token";

const UNIT_HINTS: Record<string, string> = {
    'bze.burner.MsgFundBurner.amount': COIN_TEXT,
    'bze.burner.MsgStartRaffle.ticket_price': SMALLEST,
    'bze.burner.MsgStartRaffle.pot': SMALLEST,
    'bze.cointrunk.MsgPayPublisherRespect.amount': COIN_TEXT,
    'bze.rewards.MsgCreateDenomRewardSchedule.daily_amount': SMALLEST,
    'bze.rewards.MsgCreateStakingReward.prize_amount': SMALLEST,
    'bze.rewards.MsgCreateStakingReward.min_stake': SMALLEST,
    'bze.rewards.MsgCreateTradingReward.prize_amount': SMALLEST,
    'bze.rewards.MsgDistributeDenomRewards.amount': SMALLEST,
    'bze.rewards.MsgDistributeStakingRewards.amount': SMALLEST,
    'bze.rewards.MsgJoinDenomReward.amount': SMALLEST,
    'bze.rewards.MsgJoinStaking.amount': SMALLEST,
    'bze.rewards.Params.denomRewardMinStake': SMALLEST,
    'bze.tokenfactory.MsgBurn.coins': COIN_TEXT,
    'bze.tokenfactory.MsgMint.coins': COIN_TEXT,
    'bze.tradebin.FillOrderItem.price': PRICE,
    'bze.tradebin.FillOrderItem.amount': SMALLEST,
    'bze.tradebin.MsgAddLiquidity.base_amount': SMALLEST,
    'bze.tradebin.MsgAddLiquidity.quote_amount': SMALLEST,
    'bze.tradebin.MsgAddLiquidity.min_lp_tokens': SMALLEST,
    'bze.tradebin.MsgCreateOrder.amount': SMALLEST,
    'bze.tradebin.MsgCreateOrder.price': PRICE,
    'bze.tradebin.MsgCreateLiquidityPool.initial_base': SMALLEST,
    'bze.tradebin.MsgCreateLiquidityPool.initial_quote': SMALLEST,
    'bze.tradebin.MsgRemoveLiquidity.lp_tokens': SMALLEST,
    'bze.tradebin.MsgRemoveLiquidity.min_base': SMALLEST,
    'bze.tradebin.MsgRemoveLiquidity.min_quote': SMALLEST,
    'cosmos.base.v1beta1.Coin.amount': SMALLEST,
};

/** The unit of a field of a message, or undefined when it holds no amount. */
export const fieldUnitHint = (protoName: string | undefined, field: string): string | undefined => UNIT_HINTS[`${protoName ?? ''}.${field}`];
