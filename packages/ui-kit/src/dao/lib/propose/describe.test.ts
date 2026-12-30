import {describe, expect, it} from "vitest";
import {packDaoMsgs} from "../../../utils/dao/msgs";
import {buildUpdateDaoConfigMsg, buildUpdateDaoMembersMsg} from "../../../utils/dao/msgs";
import {CONFIG, DAO, DAO_ADDRESS, OTHER, tokenWith} from "../../test/composer-fixtures";
import {payEntry} from "../actions/pay";
import {customEntry} from "../actions/custom";
import {ctxWith} from "../../test/composer-fixtures";
import {describeAll, describeBuilt, tryDescribe} from "./describe";

const fmt = (c: {denom: string; amount: string}) => `${c.amount} ${c.denom}`;

describe("describeBuilt", () => {
    it("reads a payment as the proposal page will: from the DAO, to the recipient, the exact amount", () => {
        const msg = payEntry.build({denom: "ubze", amount: "1.123456", to: OTHER}, ctxWith());
        expect(describeBuilt(msg, DAO, fmt)).toEqual({
            type: "send", from: DAO_ADDRESS, to: OTHER, amount: [{denom: "ubze", amount: "1123456"}], fromDao: true, subDao: null,
        });
    });

    it("reads a config update against the DAO's rules, with ratios and periods in words, not as codec integers", () => {
        const msg = buildUpdateDaoConfigMsg({daoAddress: DAO_ADDRESS, daoId: "4", config: {...CONFIG, min_quorum: "0.5", voting_period: "172800s", deposit_refund_policy: "NEVER"}});
        const action = describeBuilt(msg, DAO, fmt);
        expect(action).toMatchObject({type: "update_config", unchanged: false});
        if (action.type !== "update_config") return;
        expect(action.changes.map((c) => [c.field, c.before, c.after])).toEqual([
            ["min_quorum", "40%", "50%"],
            ["voting_period", "3 days", "2 days"],
            ["deposit_refund_policy", "refunded only when the proposal passes", "never refunded"],
        ]);
    });

    it("reads a member change", () => {
        const msg = buildUpdateDaoMembersMsg({daoAddress: DAO_ADDRESS, daoId: "4", add: [OTHER]});
        expect(describeBuilt(msg, DAO, fmt)).toEqual({type: "update_members", add: [OTHER], remove: []});
    });

    it("tryDescribe reports a message it cannot read back instead of throwing", () => {
        expect(tryDescribe({typeUrl: "/nope.Msg", value: {}}, DAO, fmt)).toEqual({ok: false, error: expect.stringContaining("no decoder")});
        const ok = tryDescribe(payEntry.build({denom: "ubze", amount: "1", to: OTHER}, ctxWith()), DAO, fmt);
        expect(ok.ok).toBe(true);
        expect(packDaoMsgs([payEntry.build({denom: "ubze", amount: "1", to: OTHER}, ctxWith())])).toHaveLength(1);
    });

    describe("describeAll shows every message that would be signed", () => {
        const good = () => payEntry.build({denom: "ubze", amount: "1", to: OTHER}, ctxWith());
        const unreadable = {typeUrl: "/nope.Msg", value: {big: 12345678901234567890n}};

        it("describes them all, in order", () => {
            const {actions, unreadable: count} = describeAll([good(), good()], DAO, fmt);
            expect(count).toBe(0);
            expect(actions.map((a) => a.type)).toEqual(["send", "send"]);
        });

        it("keeps a message it cannot read back as a raw JSON row and counts it, never dropping it", () => {
            const result = describeAll([good(), unreadable, good()], DAO, fmt);
            expect(result.actions).toHaveLength(3);
            expect(result.unreadable).toBe(1);
            expect(result.actions[1]).toMatchObject({type: "other", typeUrl: "/nope.Msg", json: expect.stringContaining("12345678901234567890")});
        });
    });
});

describe("a SubDAO built by the composer", () => {
    it("reads back as the proposal page will: Create a SubDAO with its summary", async () => {
        const {buildCreateDaoMsg} = await import("../../../utils/dao/msgs");
        const msg = buildCreateDaoMsg({
            creator: DAO_ADDRESS, admin: DAO_ADDRESS, type: "DAO_TYPE_STAKE", name: "Bounty Board", description: "",
            config: {...CONFIG, min_quorum: "0.400000000000000000", threshold: "0.500000000000000000", voting_period: "604800s", allow_expedite: false},
            members: [], electorate: {sr_ids: [], dr_denom: ""},
        });
        expect(describeBuilt(msg, DAO, fmt)).toEqual({type: "create_sub_dao", parent: DAO_ADDRESS, name: "Bounty Board", daoType: "DAO_TYPE_STAKE", members: 0, sources: 0, rules: "Simple majority"});
    });
});

describe("a token message typed as a custom message", () => {
    const HONEY = `factory/${DAO_ADDRESS}/honey`;
    const ticker = (d: string) => (d === HONEY ? "HONEY" : d);
    const built = (json: Record<string, unknown>) => customEntry.build({json: JSON.stringify(json)}, ctxWith());

    it("reads back from the signed bytes as the proposal page will, not as raw JSON", () => {
        expect(describeBuilt(built({"@type": "/bze.tokenfactory.MsgMint", creator: DAO_ADDRESS, coins: `7${HONEY}`}), DAO, fmt, null, ticker))
            .toEqual({type: "token_mint", coin: {denom: HONEY, amount: "7"}, to: DAO_ADDRESS, subDao: null});
        expect(describeBuilt(built({"@type": "/bze.tokenfactory.MsgBurn", creator: DAO_ADDRESS, coins: `3${HONEY}`}), DAO, fmt, null, ticker))
            .toEqual({type: "token_burn", coin: {denom: HONEY, amount: "3"}, from: DAO_ADDRESS, subDao: null});
        expect(describeBuilt(built({"@type": "/bze.tokenfactory.MsgChangeAdmin", creator: DAO_ADDRESS, denom: HONEY, newAdmin: OTHER}), DAO, fmt, null, ticker))
            .toEqual({type: "token_change_admin", denom: HONEY, token: "HONEY", newAdmin: OTHER});
    });

    it("turning minting off and new fees", () => {
        expect(describeBuilt(built({"@type": "/bze.tokenfactory.MsgDisableMinting", creator: DAO_ADDRESS, denom: HONEY}), DAO, fmt, null, ticker))
            .toEqual({type: "token_disable_minting", denom: HONEY, token: "HONEY"});
        const fees = {"@type": "/bze.tokenfactory.MsgSetDenomConfig", creator: DAO_ADDRESS, denom: HONEY, community_pool: OTHER, transfer_fee: "0.010000000000000000", gas_surcharge: "0.500000000000000000"};
        expect(describeBuilt(built(fees), DAO, fmt, null, ticker))
            .toEqual({type: "token_set_fees", denom: HONEY, token: "HONEY", fees: {communityPool: OTHER, transferFeePct: "1", gasSurchargePct: "50"}});
    });

    it("new metadata: only the texts, or more than that", () => {
        const now = tokenWith({denom: HONEY}).metadata;
        const read = (over: Partial<typeof now>, metadataOf?: () => typeof now) =>
            describeBuilt(built({"@type": "/bze.tokenfactory.MsgSetDenomMetadata", creator: DAO_ADDRESS, metadata: {...now, ...over}}), DAO, fmt, null, ticker, metadataOf);
        expect(read({name: "Sweet"}, () => now)).toMatchObject({type: "token_set_metadata", token: "HONEY", name: "Sweet", textsOnly: true});
        expect(read({name: "Sweet", symbol: "SWEET"}, () => now)).not.toHaveProperty("textsOnly");
        expect(read({name: "Sweet"})).not.toHaveProperty("textsOnly");
    });

    it("tryDescribe passes the ticker lookup on", () => {
        const read = tryDescribe(built({"@type": "/bze.tokenfactory.MsgChangeAdmin", creator: DAO_ADDRESS, denom: HONEY, newAdmin: ""}), DAO, fmt, null, ticker);
        expect(read).toEqual({ok: true, action: {type: "token_change_admin", denom: HONEY, token: "HONEY", newAdmin: ""}});
    });
});
