import {describe, expect, it, vi} from "vitest";
import {DaoModuleNotSupportedError} from "../../query/dao";
import type {Dao, DaoStakeElectorate} from "../../types/dao";
import {resolveTokenDao, type TokenDaoServices} from "./token-dao";

const HONEY = "factory/bze1creator/honey";
const OTHER = "factory/bze1creator/other";
const DAO_ADDRESS = "bze1dao";

const stakersDao = (electorate: DaoStakeElectorate | null): Dao =>
    ({id: "7", name: "Honey Guild", address: DAO_ADDRESS, admin: DAO_ADDRESS, type: "DAO_TYPE_STAKE", members: [], electorate}) as unknown as Dao;

const services = (dao: Dao | null, over: Partial<TokenDaoServices> = {}): TokenDaoServices => ({
    denomAdmin: vi.fn(async () => DAO_ADDRESS),
    daoByAddress: vi.fn(async () => dao),
    stakingRewardDenom: vi.fn(async (id: string) => (id.startsWith("other") ? OTHER : HONEY)),
    ...over,
});

describe("resolveTokenDao", () => {
    it.each<[string, DaoStakeElectorate]>([
        ["the token's Denom Reward", {sr_ids: [], dr_denom: HONEY}],
        ["staking rewards of the token", {sr_ids: ["1", "2"], dr_denom: ""}],
        ["both", {sr_ids: ["1"], dr_denom: HONEY}],
    ])("qualifies: the admin is a DAO voting with %s", async (_, electorate) => {
        const dao = stakersDao(electorate);
        const s = services(dao);
        expect(await resolveTokenDao(HONEY, s)).toEqual({status: "qualifies", dao});
        expect(s.denomAdmin).toHaveBeenCalledWith(HONEY);
        expect(s.daoByAddress).toHaveBeenCalledWith(DAO_ADDRESS);
        expect(s.stakingRewardDenom).toHaveBeenCalledTimes(electorate.sr_ids.length);
    });

    it("none: the admin is a wallet", async () => {
        expect(await resolveTokenDao(HONEY, services(null))).toEqual({status: "none", reason: "not-a-dao", admin: DAO_ADDRESS});
    });

    it("none: the admin was renounced, and no DAO is looked up", async () => {
        const s = services(null, {denomAdmin: async () => ""});
        expect(await resolveTokenDao(HONEY, s)).toEqual({status: "none", reason: "no-admin"});
        expect(s.daoByAddress).not.toHaveBeenCalled();
    });

    it("none: a denom that is not a factory token has no admin to read", async () => {
        const s = services(null);
        expect(await resolveTokenDao("ubze", s)).toEqual({status: "none", reason: "not-factory"});
        expect(s.denomAdmin).not.toHaveBeenCalled();
    });

    it("none: a node without the DAO module has no DAOs, so it is not a failed read", async () => {
        const s = services(null, {daoByAddress: async () => { throw new DaoModuleNotSupportedError("Not Implemented"); }});
        expect(await resolveTokenDao(HONEY, s)).toEqual({status: "none", reason: "unsupported"});
    });

    it("other voters: the admin is a member-list DAO", async () => {
        const dao = {...stakersDao(null), type: "DAO_TYPE_STATIC_LIST", members: ["bze1a"]} as Dao;
        expect(await resolveTokenDao(HONEY, services(dao))).toEqual({status: "admin-dao-other-voters", dao, reason: "member-list"});
    });

    it.each<[string, DaoStakeElectorate | null]>([
        ["null", null],
        ["empty", {sr_ids: [], dr_denom: ""}],
    ])("other voters: a stakers' DAO whose electorate is %s has no voters", async (_, electorate) => {
        const dao = stakersDao(electorate);
        expect(await resolveTokenDao(HONEY, services(dao))).toEqual({status: "admin-dao-other-voters", dao, reason: "no-sources"});
    });

    it.each<[string, DaoStakeElectorate]>([
        ["another token's Denom Reward", {sr_ids: [], dr_denom: OTHER}],
        ["another token's staking reward", {sr_ids: ["other-1"], dr_denom: ""}],
        ["mixed staking rewards", {sr_ids: ["1", "other-1"], dr_denom: ""}],
        ["the token's Denom Reward and another token's staking reward", {sr_ids: ["other-1"], dr_denom: HONEY}],
    ])("other voters: %s", async (_, electorate) => {
        const dao = stakersDao(electorate);
        expect(await resolveTokenDao(HONEY, services(dao))).toEqual({status: "admin-dao-other-voters", dao, reason: "other-token"});
    });

    it.each<[string, TokenDaoServices["denomAdmin"]]>([
        ["answers undefined", async () => undefined],
        ["throws", async () => { throw new Error("down"); }],
    ])("unknown: the admin read %s", async (_, denomAdmin) => {
        expect(await resolveTokenDao(HONEY, services(null, {denomAdmin}))).toEqual({status: "unknown", reason: "admin-unread"});
    });

    it("unknown: the DAO read failed", async () => {
        const s = services(null, {daoByAddress: async () => { throw new Error("down"); }});
        expect(await resolveTokenDao(HONEY, s)).toEqual({status: "unknown", reason: "dao-unread"});
    });

    it("unknown: a source could not be read and none stakes another token", async () => {
        const dao = stakersDao({sr_ids: ["1", "2"], dr_denom: HONEY});
        const stakingRewardDenom = async (id: string) => {
            if (id === "2") throw new Error("down");
            return HONEY;
        };
        expect(await resolveTokenDao(HONEY, services(dao, {stakingRewardDenom}))).toEqual({status: "unknown", dao, reason: "sources-unread"});
    });

    it("other voters: a source of another token decides even when a source could not be read", async () => {
        const dao = stakersDao({sr_ids: ["1", "2"], dr_denom: ""});
        const stakingRewardDenom = async (id: string) => {
            if (id === "2") throw new Error("down");
            return OTHER;
        };
        expect(await resolveTokenDao(HONEY, services(dao, {stakingRewardDenom}))).toEqual({status: "admin-dao-other-voters", dao, reason: "other-token"});
    });
});
