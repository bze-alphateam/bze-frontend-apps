import BigNumber from "bignumber.js";
import {prettyAmount, uAmountToAmount, uAmountToBigNumberAmount} from "@bze/bze-ui-kit";

/** A micro-unit amount in the short display form, without the ticker. */
export const displayAmount = (uAmount: BigNumber, decimals: number): string =>
    prettyAmount(uAmountToAmount(uAmount.toFixed(0), decimals));

/**
 * "4 of 10": a part of an order next to the whole. When the short form rounds both to the same
 * text ("4 of 4" for 4 of 4.000001), both show every digit instead.
 */
export const partOfWhole = (uPart: BigNumber, uWhole: BigNumber, decimals: number): string => {
    const part = displayAmount(uPart, decimals);
    const whole = displayAmount(uWhole, decimals);
    if (part !== whole) return `${part} of ${whole}`;
    const exact = (u: BigNumber) => uAmountToBigNumberAmount(u.toFixed(0), decimals).toFormat();

    return `${exact(uPart)} of ${exact(uWhole)}`;
}
