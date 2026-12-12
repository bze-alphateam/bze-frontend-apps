import {msgValueToJson} from "@bze/bze-ui-kit";
import type {EncodeObject} from "@bze/bzejs/types";
import {describeProposal, type Action, type Part} from "@/lib/governance/describe";
import {coinText, type DenomResolver} from "@/lib/governance/details";
import {GOV_SUBMIT_PROPOSAL} from "./undo";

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

type Messages = Parameters<typeof describeProposal>[0]["messages"];

/** One action in a line: its sentence, or the type URL when no describer knows it. */
const actionLine = (action: Action, typeUrl: string, resolve?: DenomResolver): string =>
    action.type === "sentence" ? partsText(action.title, resolve) : typeUrl;

/** A gov proposal: its title, then each message it runs and the deposit. */
function reviewProposal(json: Record<string, unknown>, resolve?: DenomResolver): Pick<MsgReview, "sentence" | "details"> {
    const inner = (Array.isArray(json.messages) ? json.messages : []) as {"@type"?: string}[];
    const actions = inner.length > 0 ? describeProposal({messages: inner as Messages}) : [];
    const deposit = (Array.isArray(json.initial_deposit) ? json.initial_deposit : []) as {denom: string; amount: string}[];
    return {
        sentence: `Submit a governance proposal: ${String(json.title ?? "")}`,
        details: [
            ...actions.map((a, i) => `${i + 1}. ${actionLine(a, inner[i]?.["@type"] ?? "", resolve)}`),
            `Deposit: ${deposit.length > 0 ? deposit.map((c) => coinText(c, resolve)).join(", ") : "none"}`,
            ...(json.expedited === true ? ["Expedited: a shorter vote with a higher threshold."] : []),
        ],
    };
}

/** The exact message and its description in plain words. */
export function reviewMsg(msg: EncodeObject, resolve?: DenomResolver): MsgReview {
    const json = msgValueToJson(msg.typeUrl, msg.value);
    if (msg.typeUrl === GOV_SUBMIT_PROPOSAL) return {typeUrl: msg.typeUrl, json, ...reviewProposal(json, resolve)};
    const [action] = describeProposal({messages: [{"@type": msg.typeUrl, ...json}]} as Parameters<typeof describeProposal>[0]);
    const described = action?.type === "sentence"
        ? {sentence: partsText(action.title, resolve), details: action.details.map((d) => partsText(d, resolve))}
        : {sentence: msg.typeUrl, details: []};
    return {typeUrl: msg.typeUrl, json, ...described};
}
