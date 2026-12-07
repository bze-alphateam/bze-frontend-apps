import {msgValueToJson} from "@bze/bze-ui-kit";
import type {EncodeObject} from "@bze/bzejs/types";
import {describeProposal, type Part} from "@/lib/governance/describe";
import type {DenomResolver} from "@/lib/governance/details";

/** What the review step shows before the wallet opens. */
export interface MsgReview {
    typeUrl: string;
    /** The message as the chain reads it back from the signed bytes (snake_case). */
    json: Record<string, unknown>;
    /** The same words a governance proposal with this message shows. */
    sentence: string;
    details: string[];
}

const partsText = (parts: Part[], resolve?: DenomResolver): string =>
    parts.map((p) => (typeof p === "string" ? p : "denom" in p ? (resolve?.(p.denom)?.ticker ?? p.denom) : p.address)).join("");

/** The exact message and its description in plain words. */
export function reviewMsg(msg: EncodeObject, resolve?: DenomResolver): MsgReview {
    const json = msgValueToJson(msg.typeUrl, msg.value);
    const [action] = describeProposal({messages: [{"@type": msg.typeUrl, ...json}]} as Parameters<typeof describeProposal>[0]);
    const described = action?.type === "sentence"
        ? {sentence: partsText(action.title, resolve), details: action.details.map((d) => partsText(d, resolve))}
        : {sentence: msg.typeUrl, details: []};
    return {typeUrl: msg.typeUrl, json, ...described};
}
