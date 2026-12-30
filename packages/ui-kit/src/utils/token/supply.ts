import BigNumber from 'bignumber.js'
import { amountToUAmount } from '../amount'
import { validateTokenAmount } from './identity'

/** Why a mint amount can't be sent, or '' when it can. */
export function mintAmountError(amount: string, decimals: number): string {
    return validateTokenAmount(amount, decimals)
}

/** The total supply after minting a valid display amount. */
export function newTotalSupply(current: BigNumber, amount: string): BigNumber {
    return current.plus(amount)
}

/** The `coins` field of MsgMint and MsgBurn: base units glued to the denom. */
export function supplyCoins(amount: string, decimals: number, denom: string): string {
    return `${amountToUAmount(amount.trim(), decimals)}${denom}`
}
