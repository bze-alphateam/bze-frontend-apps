import {describe, expect, it} from "vitest";
import {ctxWith, DAO_ADDRESS, OTHER, THIRD} from "../../test/composer-fixtures";
import {parseCustomMessage} from "../actions/custom";
import {MSG_DESCRIPTORS as T} from "./descriptors.generated";
import type {DescriptorTable} from "./descriptor-types";
import {
    builderToJson, defaultsLeft, emptyElement, firstFieldTwin, initialBuilderValues, isLockedPath, replacesEverything, signerLock, typeMessage, withSigner,
    type MessageValue,
} from "./form";
import {fieldUnitHint} from "./units";

const CHANGE_ADMIN = "/bze.tokenfactory.MsgChangeAdmin";
const SEND = "/cosmos.bank.v1beta1.MsgSend";
const MULTI_SEND = "/cosmos.bank.v1beta1.MsgMultiSend";
const REWARDS_PARAMS = "/bze.rewards.MsgUpdateParams";
const GOV_VOTE = "/cosmos.gov.v1.MsgVote";
const EXEC = "/cosmos.authz.v1beta1.MsgExec";
const DAO_CONFIG = "/bze.dao.MsgUpdateDaoConfig";

/** The builder's JSON through the one check a pasted message gets. */
const check = (typeUrl: string, values: MessageValue) => {
    const built = builderToJson(T, typeUrl, values, DAO_ADDRESS);
    if (!built.ok) throw new Error(JSON.stringify(built.problems));
    return {built, parsed: parseCustomMessage(built.text, ctxWith())};
};

const problemsOf = (typeUrl: string, values: MessageValue) => {
    const built = builderToJson(T, typeUrl, values, DAO_ADDRESS);
    return built.ok ? [] : built.problems;
};

describe("the builder's form", () => {
    describe("from the field table", () => {
        it("has one value per field, with the JSON names of the proto file (camelCase where the proto has it)", () => {
            expect(initialBuilderValues(T, CHANGE_ADMIN, DAO_ADDRESS)).toEqual({creator: DAO_ADDRESS, denom: "", newAdmin: ""});
            expect(typeMessage(T, CHANGE_ADMIN)?.fields.map((f) => [f.name, f.kind])).toEqual([["creator", "string"], ["denom", "string"], ["newAdmin", "string"]]);
        });

        it("starts a list empty, a required nested message open and an optional one unset", () => {
            expect(initialBuilderValues(T, SEND, DAO_ADDRESS)).toEqual({from_address: DAO_ADDRESS, to_address: "", amount: []});
            const params = initialBuilderValues(T, REWARDS_PARAMS, DAO_ADDRESS);
            expect(params.authority).toBe(DAO_ADDRESS);
            expect(params.params).toMatchObject({createStakingRewardFee: null, extraGasForExitStake: "", maxPrizeDenomsPerDr: ""});
        });

        it("describes the hard kinds: enums, 64-bit numbers, decimals, durations, coins and packed messages", () => {
            const kinds = (typeUrl: string) => Object.fromEntries((typeMessage(T, typeUrl)?.fields ?? []).map((f) => [f.name, f.kind]));
            expect(kinds(GOV_VOTE)).toMatchObject({proposal_id: "uint64", option: "enum"});
            expect(kinds(EXEC)).toMatchObject({grantee: "string", msgs: "any"});
            const config = T.messages["bze.dao.DaoConfig"].fields;
            expect(config.find((f) => f.name === "min_quorum")?.kind).toBe("decimal");
            expect(config.find((f) => f.name === "voting_period")?.kind).toBe("duration");
            expect(config.find((f) => f.name === "proposal_cost")).toMatchObject({kind: "message", ref: "cosmos.base.v1beta1.Coin"});
            expect(T.enums["cosmos.gov.v1.VoteOption"]).toContainEqual(["VOTE_OPTION_YES", 1]);
        });

        it("marks what it cannot fill, to be written as raw JSON", () => {
            const grant = T.messages["cosmos.feegrant.v1beta1.MsgGrantAllowance"].fields.find((f) => f.name === "allowance");
            expect(grant?.kind).toBe("unsupported");
            expect(emptyElement(T, grant!)).toBeNull();
        });
    });

    describe("to a message the custom message check accepts", () => {
        it("MsgChangeAdmin", () => {
            const {built, parsed} = check(CHANGE_ADMIN, {creator: DAO_ADDRESS, denom: "factory/bze1x/utoken", newAdmin: OTHER});
            expect(built.json).toEqual({creator: DAO_ADDRESS, denom: "factory/bze1x/utoken", newAdmin: OTHER});
            expect(parsed).toMatchObject({ok: true, typeUrl: CHANGE_ADMIN, json: {"@type": CHANGE_ADMIN, newAdmin: OTHER}});
        });

        it("a bank send with two coins (a list of rows)", () => {
            const {built, parsed} = check(SEND, {from_address: DAO_ADDRESS, to_address: OTHER, amount: [{denom: "ubze", amount: "5"}, {denom: "uvdl", amount: "007"}]});
            expect(built.json.amount).toEqual([{denom: "ubze", amount: "5"}, {denom: "uvdl", amount: "7"}]);
            expect(parsed).toMatchObject({ok: true, json: {amount: [{denom: "ubze", amount: "5"}, {denom: "uvdl", amount: "7"}]}});
        });

        it("a rewards params update: nested message, camelCase names, optional coins and 64-bit numbers", () => {
            const values = initialBuilderValues(T, REWARDS_PARAMS, DAO_ADDRESS);
            values.params = {
                ...(values.params as MessageValue),
                createStakingRewardFee: {denom: "ubze", amount: "1000000"},
                extraGasForExitStake: "18446744073709551615",
                maxPrizeDenomsPerDr: "3",
            };
            const {built, parsed} = check(REWARDS_PARAMS, values);
            expect(built.json).toEqual({
                authority: DAO_ADDRESS,
                params: {createStakingRewardFee: {denom: "ubze", amount: "1000000"}, extraGasForExitStake: "18446744073709551615", maxPrizeDenomsPerDr: 3},
            });
            expect(parsed).toMatchObject({ok: true, json: {params: {extraGasForExitStake: "18446744073709551615", maxPrizeDenomsPerDr: 3}}});
        });

        it("an enum picked by name is written as its number", () => {
            const option = String(T.enums["cosmos.gov.v1.VoteOption"].find(([n]) => n === "VOTE_OPTION_NO")?.[1]);
            const {built, parsed} = check(GOV_VOTE, {proposal_id: "12", voter: DAO_ADDRESS, option, metadata: ""});
            expect(built.json).toEqual({proposal_id: "12", voter: DAO_ADDRESS, option: 3});
            expect(parsed.ok).toBe(true);
        });

        it("a packed message is written in its amino form, with its own fields", () => {
            const {built, parsed} = check(EXEC, {grantee: DAO_ADDRESS, msgs: [{typeUrl: SEND, value: {from_address: OTHER, to_address: THIRD, amount: [{denom: "ubze", amount: "2"}]}}]});
            expect(built.json.msgs).toEqual([{type: "cosmos-sdk/MsgSend", value: {from_address: OTHER, to_address: THIRD, amount: [{denom: "ubze", amount: "2"}]}}]);
            expect(parsed.ok).toBe(true);
        });

        it("durations are typed in seconds and written in nanoseconds, decimals as typed", () => {
            const values = initialBuilderValues(T, DAO_CONFIG, DAO_ADDRESS);
            values.dao_id = "5";
            values.config = {
                ...(values.config as MessageValue),
                min_quorum: "0.4", threshold: "0.5", expedite_quorum: "0.6", expedite_threshold: "0.7",
                voting_period: "259200", expedited_period: "86400.5",
            };
            const built = builderToJson(T, DAO_CONFIG, values, DAO_ADDRESS);
            expect(built).toMatchObject({ok: true, json: {config: {min_quorum: "0.4", voting_period: "259200000000000", expedited_period: "86400500000000"}}});
        });
    });

    describe("refuses what it cannot write exactly", () => {
        it.each([
            ["a 64-bit number past its range", GOV_VOTE, {proposal_id: "18446744073709551616"}, "proposal_id", /from 0 to 18446744073709551615/],
            ["a negative unsigned number", GOV_VOTE, {proposal_id: "-1"}, "proposal_id", /0 or more/],
            ["a number with decimals where a whole one goes", GOV_VOTE, {proposal_id: "1.5"}, "proposal_id", /whole number/],
            ["an enum value that is not listed", GOV_VOTE, {option: "9"}, "option", /listed values/],
            ["half a coin", SEND, {amount: [{denom: "ubze", amount: ""}]}, "amount[0].amount", /amount/],
            ["a coin amount with decimals", SEND, {amount: [{denom: "ubze", amount: "1.5"}]}, "amount[0].amount", /whole number/],
            ["an empty coin row", SEND, {amount: [{denom: "", amount: ""}]}, "amount[0]", /token/],
            ["a packed message row with no type", EXEC, {msgs: [{typeUrl: "", value: {}}]}, "msgs[0]", /Pick the message type/],
        ])("%s", (_label, typeUrl, values, path, message) => {
            expect(problemsOf(typeUrl, values as MessageValue)).toContainEqual({path, message: expect.stringMatching(message)});
        });

        it("a timestamp that is not a real UTC second", () => {
            const grant = {granter: DAO_ADDRESS, grantee: OTHER, grant: {expiration: "2027-02-30T00:00:00Z"}};
            expect(problemsOf("/cosmos.authz.v1beta1.MsgGrant", grant)).toContainEqual({path: "grant.expiration", message: expect.stringMatching(/UTC time/)});
        });

        it("leaves an empty optional coin out instead of sending an empty one", () => {
            const values = initialBuilderValues(T, REWARDS_PARAMS, DAO_ADDRESS);
            values.params = {...(values.params as MessageValue), createStakingRewardFee: {denom: "", amount: ""}};
            expect(builderToJson(T, REWARDS_PARAMS, values, DAO_ADDRESS)).toMatchObject({ok: true, json: {authority: DAO_ADDRESS, params: {}}});
        });
    });

    describe("the signer", () => {
        it("is the DAO's address, whatever the values say", () => {
            expect(signerLock(SEND)).toEqual({field: "from_address"});
            expect(isLockedPath(signerLock(SEND), ["from_address"])).toBe(true);
            expect(isLockedPath(signerLock(SEND), ["to_address"])).toBe(false);
            const built = builderToJson(T, SEND, {from_address: OTHER, to_address: THIRD, amount: [{denom: "ubze", amount: "1"}]}, DAO_ADDRESS);
            expect(built).toMatchObject({ok: true, json: {from_address: DAO_ADDRESS}});
        });

        it("is every input of a multi send", () => {
            const lock = signerLock(MULTI_SEND);
            expect(lock).toEqual({list: "inputs", field: "address"});
            expect(isLockedPath(lock, ["inputs", 1, "address"])).toBe(true);
            expect(isLockedPath(lock, ["outputs", 0, "address"])).toBe(false);
            const start = initialBuilderValues(T, MULTI_SEND, DAO_ADDRESS);
            expect(start.inputs).toEqual([{address: DAO_ADDRESS, coins: []}]);
            const two = withSigner({...start, inputs: [{address: OTHER, coins: []}, {address: "", coins: []}]}, lock, DAO_ADDRESS);
            expect(two.inputs).toEqual([{address: DAO_ADDRESS, coins: []}, {address: DAO_ADDRESS, coins: []}]);
        });
    });
});

describe("nothing is left out silently", () => {
    it("a field only raw JSON can write blocks the message, and the JSON so far is kept for the raw editor", () => {
        const built = builderToJson(T, "/cosmos.feegrant.v1beta1.MsgGrantAllowance", {granter: DAO_ADDRESS, grantee: OTHER, allowance: null}, DAO_ADDRESS);
        expect(built).toMatchObject({ok: false, problems: [{path: "allowance", message: expect.stringMatching(/raw JSON/)}]});
        expect(JSON.parse(built.text)).toEqual({"@type": "/cosmos.feegrant.v1beta1.MsgGrantAllowance", granter: DAO_ADDRESS, grantee: OTHER});
        expect(problemsOf("/cosmos.authz.v1beta1.MsgGrant", {grantee: OTHER, grant: {expiration: ""}})).toContainEqual({path: "grant.authorization", message: expect.stringMatching(/raw JSON/), rawOnly: true});
    });

    it("but not inside an optional message that is left out", () => {
        const table: DescriptorTable = {
            bzejs: "test",
            types: {"/t.v1.MsgT": "t.v1.MsgT"},
            messages: {
                "t.v1.MsgT": {amino: "t/MsgT", fields: [{name: "note", kind: "string"}, {name: "inner", kind: "message", ref: "t.v1.Inner"}]},
                "t.v1.Inner": {fields: [{name: "blob", kind: "unsupported", note: "an Any"}]},
            },
            enums: {},
        };
        expect(builderToJson(table, "/t.v1.MsgT", {note: "hi", inner: null}, DAO_ADDRESS)).toEqual({ok: true, json: {note: "hi"}, text: expect.any(String)});
        expect(builderToJson(table, "/t.v1.MsgT", {note: "hi", inner: {blob: null}}, DAO_ADDRESS)).toMatchObject({ok: false, problems: [{path: "inner.blob"}]});
    });

    it("an untouched message row is an empty row, as a scalar one", () => {
        const values = {...initialBuilderValues(T, MULTI_SEND, DAO_ADDRESS), outputs: [{address: "", coins: []}]};
        expect(problemsOf(MULTI_SEND, values)).toContainEqual({path: "outputs[0]", message: "Empty row: fill it in or remove it."});
        // the input row carries the DAO's address, so it is not empty; its missing coins are the chain's business
        expect(problemsOf(MULTI_SEND, values).map((p) => p.path)).not.toContain("inputs[0]");
    });

    it("lists every field left at its default and what the chain reads for it", () => {
        const values = initialBuilderValues(T, DAO_CONFIG, DAO_ADDRESS);
        const left = defaultsLeft(T, DAO_CONFIG, values);
        expect(left).toEqual(expect.arrayContaining([
            {path: "dao_id", reads: "0"},
            {path: "config.min_quorum", reads: "0"},
            {path: "config.allow_expedite", reads: "No"},
            {path: "config.deposit_refund_policy", reads: "ALWAYS"},
            {path: "config.proposal_cost", reads: "not set"},
        ]));
        expect(left.map((d) => d.path)).not.toContain("authority");
        expect(defaultsLeft(T, SEND, initialBuilderValues(T, SEND, DAO_ADDRESS))).toEqual([{path: "to_address", reads: "empty text"}, {path: "amount", reads: "no coins"}]);
        expect(defaultsLeft(T, CHANGE_ADMIN, {creator: DAO_ADDRESS, denom: "factory/x/y", newAdmin: OTHER})).toEqual([]);
        // a multi send's input address is the DAO's, never "left empty"
        expect(defaultsLeft(T, MULTI_SEND, initialBuilderValues(T, MULTI_SEND, DAO_ADDRESS)).map((d) => d.path)).toEqual(["inputs[0].coins", "outputs"]);
    });

    it("keeps a value that does not parse as typed, so the raw editor has it and the check refuses it", () => {
        const values = {grantee: OTHER, grant: {expiration: "tomorrow", authorization: null}};
        const built = builderToJson(T, "/cosmos.authz.v1beta1.MsgGrant", values, DAO_ADDRESS);
        expect(built.ok).toBe(false);
        expect(built.ok ? [] : built.problems).toEqual(expect.arrayContaining([
            {path: "grant.expiration", message: expect.stringMatching(/UTC time/)},
            {path: "grant.authorization", message: expect.stringMatching(/raw JSON/), rawOnly: true},
        ]));
        expect(JSON.parse(built.text).grant).toEqual({expiration: "tomorrow"});
        expect(parseCustomMessage(built.text, ctxWith()).ok).toBe(false);
        // a number typed wrong is kept too, never turned into the chain's default
        const vote = builderToJson(T, GOV_VOTE, {proposal_id: "1.5", option: "", metadata: ""}, DAO_ADDRESS);
        expect(JSON.parse(vote.text).proposal_id).toBe("1.5");
        expect(parseCustomMessage(vote.text, ctxWith()).ok).toBe(false);
    });

    it("knows the messages that replace a whole record", () => {
        expect([DAO_CONFIG, "/bze.dao.MsgUpdateMetadata", REWARDS_PARAMS, "/bze.guardian.v1.MsgUpdateParams"].every(replacesEverything)).toBe(true);
        expect(replacesEverything(SEND)).toBe(false);
    });
});

describe("the unit of an amount", () => {
    /**
     * Every text or number field of the registered types that holds no amount, by name (read through by hand: ids,
     * addresses, denoms, texts, counts, fractions, durations, gas). A field that is not on this list needs a unit
     * in `units.ts`: a new one fails here until somebody decides which it is.
     */
    const NOT_AMOUNTS = new Set([
        "add", "address", "admin", "aliases", "authority", "background", "base", "chances", "channel_id", "channel_or_client_id", "community_pool",
        "creation_height", "creator", "dao_id", "delegator_address", "denom", "denomRewardLock", "denoms", "depositor", "description", "display", "domain",
        "dr_denom", "duration", "duration_hours", "encoding", "expedite_quorum", "expedite_threshold", "exponent", "extraGasForDenomExit", "extraGasForExitStake",
        "fee", "fee_dest", "font", "from_address", "gas_surcharge", "grantee", "granter", "guardian", "limit", "lock", "market_id", "maxPrizeDenomsPerDr",
        "max_percent_recv", "max_percent_send", "members", "memo", "metadata", "min_quorum", "msg_type_url", "msg_type_urls", "name", "newAdmin", "nominee",
        "order_id", "order_type", "picture", "pool_id", "primary", "prize_denom", "proposal_id", "proposer", "publisher", "quote", "ratio", "reason", "receiver",
        "remove", "revision_height", "revision_number", "reward_id", "routes", "schedule_id", "secondary", "sender", "signer", "slots", "source_channel", "source_port",
        "sr_ids", "staking_denom",
        "subdenom", "summary", "symbol", "text", "threshold", "tickets", "timeout_timestamp", "title", "to_address", "transfer_fee", "uri", "uri_hash", "url",
        "validator_address", "validator_dst_address", "validator_src_address", "voter", "weight", "withdraw_address",
    ]);
    const TEXT_OR_NUMBER = ["string", "int32", "uint32", "int64", "uint64", "float", "decimal"];

    it("is decided for every text or number field of the registered types: a unit, or on the list of non-amounts", () => {
        const undecided = Object.entries(T.messages).flatMap(([name, msg]) => msg.fields
            .filter((f) => TEXT_OR_NUMBER.includes(f.kind) && !NOT_AMOUNTS.has(f.name) && !fieldUnitHint(name, f.name))
            .map((f) => `${name}.${f.name}`));
        expect(undecided).toEqual([]);
    });

    it("is never both: a field with a unit is not on the list of non-amounts", () => {
        const both = Object.entries(T.messages).flatMap(([name, msg]) => msg.fields.filter((f) => NOT_AMOUNTS.has(f.name) && fieldUnitHint(name, f.name)).map((f) => `${name}.${f.name}`));
        expect(both).toEqual([]);
    });

    it("is known for a liquidity pool's first deposit and a raffle's pot", () => {
        expect(fieldUnitHint("bze.tradebin.MsgCreateLiquidityPool", "initial_base")).toMatch(/smallest unit/);
        expect(fieldUnitHint("bze.tradebin.MsgCreateLiquidityPool", "initial_quote")).toMatch(/smallest unit/);
        expect(fieldUnitHint("bze.burner.MsgStartRaffle", "pot")).toMatch(/smallest unit/);
    });

    it("says the smallest unit for a staking amount and the denom form for a coins text", () => {
        expect(fieldUnitHint("bze.rewards.MsgJoinStaking", "amount")).toMatch(/smallest unit/);
        expect(fieldUnitHint("bze.burner.MsgFundBurner", "amount")).toMatch(/1000000ubze/);
        expect(fieldUnitHint("bze.tokenfactory.MsgChangeAdmin", "newAdmin")).toBeUndefined();
    });
});

describe("a key in the other spelling", () => {
    it.each([
        [CHANGE_ADMIN, {creator: DAO_ADDRESS, new_admin: OTHER}, {path: "new_admin", twin: "newAdmin"}],
        ["/bze.rewards.MsgUpdateStakingReward", {creator: DAO_ADDRESS, rewardId: "1"}, {path: "rewardId", twin: "reward_id"}],
        [REWARDS_PARAMS, {authority: DAO_ADDRESS, params: {extra_gas_for_exit_stake: "1"}}, {path: "params.extra_gas_for_exit_stake", twin: "extraGasForExitStake"}],
        [EXEC, {grantee: DAO_ADDRESS, msgs: [{type: "bze/x/tokenfactory/MsgChangeAdmin", value: {new_admin: OTHER}}]}, {path: "msgs[0].new_admin", twin: "newAdmin"}],
    ])("is named for %s", (typeUrl, body, twin) => {
        expect(firstFieldTwin(T, typeUrl, body)).toEqual(twin);
    });

    it("is not claimed for a key with no twin, or a right one", () => {
        expect(firstFieldTwin(T, CHANGE_ADMIN, {creator: DAO_ADDRESS, newAdmin: OTHER})).toBeNull();
        expect(firstFieldTwin(T, CHANGE_ADMIN, {creator: DAO_ADDRESS, owner: OTHER})).toBeNull();
    });

    it("is named by the raw JSON check", () => {
        const result = parseCustomMessage(JSON.stringify({"@type": CHANGE_ADMIN, creator: DAO_ADDRESS, denom: "factory/x/y", new_admin: OTHER}), ctxWith());
        expect(result).toEqual({ok: false, error: expect.stringContaining('Did you mean "newAdmin"?')});
    });
});
