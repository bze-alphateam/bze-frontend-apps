import {describe, expect, it} from "vitest";
import {registeredMsgTypeUrls} from "../../../utils/signing_client_setup";
import {builderTypeOptions, msgTypeName, searchTypeOptions} from "./catalog";
import {MSG_DESCRIPTORS} from "./descriptors.generated";

const options = builderTypeOptions(MSG_DESCRIPTORS, registeredMsgTypeUrls());

describe("the builder's message types", () => {
    it("offers every registered type but the settle message, common ones first", () => {
        expect(options.map((o) => o.typeUrl).sort()).toEqual(registeredMsgTypeUrls().filter((u) => u !== "/bze.dao.MsgSettleProposal").sort());
        expect(options[0]).toEqual({typeUrl: "/cosmos.bank.v1beta1.MsgSend", name: "Bank: send tokens", module: "Bank", common: true});
        const firstRare = options.findIndex((o) => !o.common);
        expect(options.slice(firstRare).every((o) => !o.common)).toBe(true);
        expect(options.slice(firstRare).map((o) => o.name)).toEqual([...options.slice(firstRare).map((o) => o.name)].sort((a, b) => a.localeCompare(b)));
    });

    it("never offers a type the signing client cannot encode", () => {
        expect(builderTypeOptions(MSG_DESCRIPTORS, ["/bze.tokenfactory.MsgChangeAdmin"]).map((o) => o.typeUrl)).toEqual(["/bze.tokenfactory.MsgChangeAdmin"]);
        expect(builderTypeOptions(MSG_DESCRIPTORS, ["/x.y.MsgUnknown"])).toEqual([]);
    });

    it.each([
        ["/bze.tokenfactory.MsgChangeAdmin", "Token factory: change admin"],
        ["/bze.tokenfactory.MsgSetDenomMetadata", "Token factory: set denom metadata"],
        ["/bze.guardian.v1.MsgHaltChain", "Guardian: halt chain"],
        ["/cosmos.feegrant.v1beta1.MsgGrantAllowance", "Fee grant: grant allowance"],
        ["/ratelimit.v1.MsgUpdateRateLimit", "Rate limit: update rate limit"],
        ["/bze.rewards.MsgUpdateParams", "Rewards: update params"],
    ])("names %s readably", (typeUrl, name) => {
        expect(msgTypeName(typeUrl)).toBe(name);
    });

    it("is searched by readable name and by type URL, every word", () => {
        expect(searchTypeOptions(options, "token factory admin").map((o) => o.typeUrl)).toEqual(["/bze.tokenfactory.MsgChangeAdmin"]);
        expect(searchTypeOptions(options, "MsgChangeAdmin").map((o) => o.typeUrl)).toEqual(["/bze.tokenfactory.MsgChangeAdmin"]);
        expect(searchTypeOptions(options, "/cosmos.bank.").map((o) => o.typeUrl)).toEqual(["/cosmos.bank.v1beta1.MsgSend", "/cosmos.bank.v1beta1.MsgMultiSend"]);
        expect(searchTypeOptions(options, "  ")).toBe(options);
        expect(searchTypeOptions(options, "nothing like this")).toEqual([]);
    });
});
