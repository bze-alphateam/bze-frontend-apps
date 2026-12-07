import {describe, expect, it} from "vitest";
import {classifyFailure, fixedFee, fixedGas, isOutcomeUnknown} from "./outcome";

describe("classifyFailure", () => {
    it("tells a chain refusal in the simulation apart from a node that could not be reached", () => {
        expect(classifyFailure({stage: "prepare", rawLog: "ABCI query failed (code 5): channel not found: transfer/channel-77"}, "x")).toBe("refused");
        expect(classifyFailure({stage: "prepare", rawLog: "failed to execute message; message index: 0: unauthorized"}, "x")).toBe("refused");
        expect(classifyFailure({stage: "prepare", rawLog: "Request failed: fetch failed"}, "x")).toBe("unreachable");
        expect(classifyFailure({stage: "prepare", rawLog: "Request timed out after 10000ms"}, "x")).toBe("unreachable");
        expect(classifyFailure({stage: "prepare", rawLog: "HTTP 502: Bad Gateway"}, "x")).toBe("unreachable");
        expect(classifyFailure({stage: "prepare", rawLog: "Gas simulation returned 0"}, "x")).toBe("unreachable");
    });

    it("treats a refusal before anything was built as blocked", () => {
        expect(classifyFailure({stage: "prepare"}, "Please connect the wallet")).toBe("blocked");
    });

    it("labels a failure without a hash by what happened", () => {
        expect(classifyFailure({stage: "sign", rawLog: "Request rejected"}, "x")).toBe("rejected");
        expect(classifyFailure({stage: "sign", rawLog: "Broadcast failed: tx already in mempool"}, "x")).toBe("not-sent");
        expect(classifyFailure(undefined, "x")).toBe("not-sent");
    });

    it("treats a hash without the chain's answer as an unknown outcome", () => {
        expect(classifyFailure({stage: "timeout", txHash: "H"}, "x")).toBe("unknown");
        expect(classifyFailure({stage: "chain", txHash: "H", rawLog: "fetch failed"}, "x")).toBe("unknown");
        expect(classifyFailure({stage: "chain", txHash: "H", code: 4, rawLog: "unauthorized"}, "x")).toBe("chain-refused");
        expect(isOutcomeUnknown("unknown")).toBe(true);
        expect(isOutcomeUnknown("chain-refused")).toBe(false);
    });
});

describe("fixedFee", () => {
    it("pays a generous fixed gas, more for each listed denom or type URL", () => {
        const close = {typeUrl: "/bze.guardian.v1.MsgCloseChannel", value: {signer: "s", channelId: "channel-0"}};
        const halt = {typeUrl: "/bze.guardian.v1.MsgHaltTradingDenoms", value: {signer: "s", denoms: ["a", "b"]}};
        const disable = {typeUrl: "/bze.guardian.v1.MsgDisableMessages", value: {signer: "s", msgTypeUrls: ["/a.M", "/b.M", "/c.M"]}};
        expect(fixedGas(close)).toBe(400_000);
        expect(fixedGas(halt)).toBe(460_000);
        expect(fixedGas(disable)).toBe(490_000);
        // an undo proposal: more for each message it packs
        const proposal = {typeUrl: "/cosmos.gov.v1.MsgSubmitProposal", value: {proposer: "p", messages: [{}, {}]}};
        expect(fixedGas(proposal)).toBe(460_000);
        expect(fixedFee(close, 0.01, "ubze")).toEqual({amount: [{denom: "ubze", amount: "4000"}], gas: "400000"});
        expect(fixedFee(halt, 0.0125, "ubze").amount).toEqual([{denom: "ubze", amount: "5750"}]);
    });
});
