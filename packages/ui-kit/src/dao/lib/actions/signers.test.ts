import {describe, expect, it} from "vitest";
import {signersOf} from "./signers";

describe("signersOf", () => {
    it("reads the field the type names", () => {
        expect(signersOf("/cosmos.bank.v1beta1.MsgSend", {from_address: "a"})).toEqual({field: "from_address", addresses: ["a"]});
        expect(signersOf("/bze.dao.MsgUpdateMembers", {authority: "a"})).toEqual({field: "authority", addresses: ["a"]});
        expect(signersOf("/bze.cointrunk.MsgAddArticle", {publisher: "a"})).toEqual({field: "publisher", addresses: ["a"]});
    });

    it("names the proto's signer for the registered types that do not sign as `creator`", () => {
        expect(signersOf("/bze.rewards.MsgUpdateParams", {authority: "a"})?.field).toBe("authority");
        expect(signersOf("/bze.tradebin.MsgUnhaltDenoms", {authority: "a"})?.field).toBe("authority");
        expect(signersOf("/bze.guardian.v1.MsgHaltChain", {signer: "a"})).toEqual({field: "signer", addresses: ["a"]});
        expect(signersOf("/bze.guardian.v1.MsgUnblockDenom", {authority: "a"})?.field).toBe("authority");
        expect(signersOf("/cosmos.circuit.v1.MsgResetCircuitBreaker", {authority: "a"})?.field).toBe("authority");
        expect(signersOf("/ratelimit.v1.MsgUpdateRateLimit", {authority: "a"})?.field).toBe("authority");
    });

    it("takes `creator` for the other BZE modules", () => {
        expect(signersOf("/bze.tradebin.MsgCreateOrder", {creator: "a"})).toEqual({field: "creator", addresses: ["a"]});
    });

    it("reads every input of a multi-send", () => {
        expect(signersOf("/cosmos.bank.v1beta1.MsgMultiSend", {inputs: [{address: "a"}, {address: "b"}, 3]})?.addresses).toEqual(["a", "b"]);
    });

    it("has no signer when the field is empty or missing, and no answer for an unknown type", () => {
        expect(signersOf("/cosmos.bank.v1beta1.MsgSend", {from_address: ""})?.addresses).toEqual([]);
        expect(signersOf("/cosmos.bank.v1beta1.MsgSend", {from_address: 5})?.addresses).toEqual([]);
        expect(signersOf("/other.v1.MsgX", {})).toBeNull();
    });
});
