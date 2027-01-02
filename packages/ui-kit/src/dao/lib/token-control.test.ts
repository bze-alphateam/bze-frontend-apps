import {describe, expect, it} from "vitest";
import type {Dao, DaoControllerResponse} from "../../types/dao";
import type {GranterGrant} from "../../query/authz";
import {DaoModuleNotSupportedError} from "../../query/dao";
import {
    classifyDaoAdmin, classifyTokenControl, tokenAdminMsgTypes, tokenControlText, type TokenControl, type TokenControlChain,
} from "./token-control";

const TOKEN = "factory/bze1creator/utok";
const STAKED = "factory/bze1creator/ustake";

const config = (min_quorum = "0.400000000000000000", threshold = "0.500000000000000000") => ({
    min_quorum, threshold, voting_period: "259200s", allow_expedite: false, expedited_period: "0s", expedite_quorum: min_quorum,
    expedite_threshold: threshold, open_submission: false, proposal_cost: null, proposal_deposit: null,
    deposit_refund_policy: "ALWAYS" as const, cost_destination: "BURN" as const, kept_deposit_destination: "BURN" as const,
});

/** A self-owned stake DAO voted by the stakers of BZE, unless `over` says otherwise. */
const dao = (id: string, over: Partial<Dao> = {}): Dao => ({
    id, address: `bze1dao${id}`, admin: `bze1dao${id}`, pending_admin: "", type: "DAO_TYPE_STAKE", name: `D${id}`, description: "",
    config: config(), members: [], electorate: {sr_ids: [], dr_denom: "ubze"}, created_at: "0", admin_seq: "0", pending_admin_seq: "0", ...over,
});

const genericGrant = (granter: string, grantee: string, msg: string): GranterGrant => ({
    granter, grantee, authorizationType: "/cosmos.authz.v1beta1.GenericAuthorization", msgTypeUrl: msg,
});

interface World {
    authorities?: Record<string, {admin: string; mintable: boolean} | "fail">;
    daos?: Dao[];
    /** Controller answers by DAO id; by default walked from the records. */
    controllers?: Record<string, DaoControllerResponse | null | "fail">;
    grants?: Record<string, GranterGrant[] | "fail">;
    stakingDenoms?: Record<string, string>;
    /** Every read fails. */
    down?: boolean;
    /** These reads never answer. */
    hang?: Array<keyof TokenControlChain>;
}

/** The chain of a test: records in memory, walks made like the chain's query_controller. */
function chainOf(w: World): TokenControlChain {
    const daos = w.daos ?? [];
    const byAddress = new Map(daos.map((d) => [d.address, d]));
    const never = new Promise<never>(() => {});
    const guard = <T>(name: keyof TokenControlChain, f: () => T | Promise<T>): Promise<T> => {
        if (w.down) return Promise.reject(new Error("node down"));
        if (w.hang?.includes(name)) return never;
        return Promise.resolve().then(f);
    };
    const walk = (start: Dao): DaoControllerResponse => {
        const path: string[] = [];
        let d = start;
        for (;;) {
            path.push(d.address);
            if (d.admin === d.address) return {controller: d.address, end_reason: "SELF_OWNED", path};
            const next = byAddress.get(d.admin);
            if (!next) return {controller: d.admin, end_reason: "ACCOUNT", path};
            if (path.includes(d.admin)) return {controller: d.admin, end_reason: "CYCLE", path};
            if (path.length === 16) return {controller: d.address, end_reason: "DEPTH_CAP", path};
            d = next;
        }
    };
    return {
        authority: (denom) => guard("authority", () => {
            const a = w.authorities?.[denom];
            if (a === "fail") throw new Error("authority failed");
            return a;
        }),
        daoByAddress: (address) => guard("daoByAddress", () => byAddress.get(address) ?? null),
        controller: (id) => guard("controller", () => {
            const c = w.controllers?.[id];
            if (c === "fail") throw new Error("controller failed");
            if (c !== undefined) return c;
            const d = daos.find((x) => x.id === id);
            return d ? walk(d) : null;
        }),
        granterGrants: (granter) => guard("granterGrants", () => {
            const g = w.grants?.[granter];
            if (g === "fail") throw new Error("grants failed");
            return g ?? [];
        }),
        stakingDenom: (id) => guard("stakingDenom", () => {
            const d = w.stakingDenoms?.[id];
            if (!d) throw new Error("no reward");
            return d;
        }),
    };
}

const classify = (w: World, mintable = true, timeoutMs?: number) => classifyTokenControl(TOKEN, chainOf({
    ...w,
    authorities: {[TOKEN]: {admin: "bze1dao1", mintable}, ...w.authorities},
}), {timeoutMs});

describe("tokenAdminMsgTypes: what the admin can still send (x/tokenfactory)", () => {
    it("with minting on: mint, burn, admin change, details, brand kit, fees and turning minting off", () => {
        expect(tokenAdminMsgTypes(true).map((t) => t.split(".").pop())).toEqual([
            "MsgMint", "MsgBurn", "MsgChangeAdmin", "MsgSetDenomMetadata", "MsgSetDenomBranding", "MsgSetDenomConfig", "MsgDisableMinting",
        ]);
    });

    it("with minting off: no mint and no turning it off, the rest stays", () => {
        expect(tokenAdminMsgTypes(false).map((t) => t.split(".").pop())).toEqual([
            "MsgBurn", "MsgChangeAdmin", "MsgSetDenomMetadata", "MsgSetDenomBranding", "MsgSetDenomConfig",
        ]);
    });
});

describe("classifyTokenControl", () => {
    it("renounced: none, green and unchanged", async () => {
        const control = await classifyTokenControl(TOKEN, chainOf({authorities: {[TOKEN]: {admin: "", mintable: false}}}));
        expect(control).toEqual({kind: "none", mintable: false});
        expect(tokenControlText(control)).toMatchObject({tone: "success", title: "Decentralized Supply"});
    });

    describe.each([true, false])("a wallet admin (mintable %s)", (mintable) => {
        it("is a wallet and warns", async () => {
            const control = await classifyTokenControl(TOKEN, chainOf({authorities: {[TOKEN]: {admin: "bze1person", mintable}}}));
            expect(control).toEqual({kind: "wallet", admin: "bze1person", mintable});
            const text = tokenControlText(control, "TOK");
            expect(text.tone).toBe("warning");
            if (mintable) {
                expect(text.title).toBe("Centralized Supply Control");
                expect(text.body).toMatch(/mint new tokens/);
            } else {
                expect(text.title).toMatch(/Minting is off, but one address can change this token/);
                expect(text.body).toMatch(/fees .* brand kit/);
                expect(text.body).not.toMatch(/mint new/);
            }
            // the admin can burn only its own coins: no notice says it burns holders' coins
            expect(text.body).not.toMatch(/burn/i);
        });
    });

    it("a node without x/dao: the admin is a wallet", async () => {
        const chain = chainOf({authorities: {[TOKEN]: {admin: "bze1person", mintable: true}}});
        chain.daoByAddress = () => Promise.reject(new DaoModuleNotSupportedError("501"));
        expect(await classifyTokenControl(TOKEN, chain)).toMatchObject({kind: "wallet"});
    });

    describe.each([true, false])("a self-owned stake DAO (mintable %s)", (mintable) => {
        it("needs a DAO vote", async () => {
            const control = await classify({daos: [dao("1")]}, mintable);
            expect(control).toMatchObject({kind: "vote", mintable, dao: {id: "1", name: "D1"}});
            const text = tokenControlText(control, "TOK");
            expect(text.tone).toBe("info");
            expect(text.title).toBe(mintable ? "Supply changes need a DAO vote" : "Changes need a DAO vote");
            expect(text.body).toMatch(mintable ? /mint new TOK/ : /Minting has been turned off for good/);
            expect(text.line).toBe("No single address can change this token without a DAO vote.");
        });
    });

    describe.each([true, false])("a DAO with a wallet admin (mintable %s)", (mintable) => {
        it("is one address", async () => {
            const control = await classify({daos: [dao("1", {admin: "bze1boss"})]}, mintable);
            expect(control).toMatchObject({kind: "one-address", reason: {kind: "admin-account", dao: {id: "1"}, account: "bze1boss"}});
            const text = tokenControlText(control, "TOK");
            expect(text.tone).toBe("warning");
            expect(text.title).toBe(mintable ? "One address can mint without a vote" : "One address can change this token without a vote");
            expect(text.line).toMatch(/^DAO D1 has an admin account, .* that can act for it without a vote\.$/);
        });
    });

    it("DAO → DAO → wallet: the account at the top is named", async () => {
        const control = await classify({daos: [dao("1", {admin: "bze1dao2"}), dao("2", {admin: "bze1boss"})]});
        expect(control).toMatchObject({kind: "one-address", reason: {kind: "admin-account", dao: {id: "2"}, account: "bze1boss"}});
    });

    it("DAO → self-owned DAO: the vote line names the DAO at the top", async () => {
        const control = await classify({daos: [dao("1", {admin: "bze1dao2"}), dao("2")]});
        expect(control).toMatchObject({kind: "vote", chain: [{id: "1"}, {id: "2"}]});
        expect(tokenControlText(control).body).toMatch(/DAO D1, run by DAO D2/);
    });

    it("a loop of admins is one address's worth of warning", async () => {
        const control = await classify({daos: [dao("1", {admin: "bze1dao2"}), dao("2", {admin: "bze1dao1"})]});
        expect(control).toMatchObject({kind: "one-address", reason: {kind: "admin-loop", dao: {id: "1"}}});
        expect(tokenControlText(control).line).toMatch(/form a loop/);
    });

    it("an admin chain at the depth cap warns", async () => {
        const daos = Array.from({length: 17}, (_, i) => dao(String(i + 1), {admin: `bze1dao${i + 2}`}));
        const control = await classify({daos});
        expect(control).toMatchObject({kind: "one-address", reason: {kind: "admin-cap", dao: {id: "1"}}});
    });

    describe.each([true, false])("a pending handover (mintable %s)", (mintable) => {
        it("to a wallet warns", async () => {
            const control = await classify({daos: [dao("1", {pending_admin: "bze1next"})]}, mintable);
            expect(control).toMatchObject({kind: "one-address", reason: {kind: "pending-account", account: "bze1next"}});
        });
    });

    it("a pending handover to a DAO checks that DAO's chain too", async () => {
        const control = await classify({daos: [dao("1", {pending_admin: "bze1dao2"}), dao("2", {admin: "bze1boss"})]});
        expect(control).toMatchObject({kind: "one-address", reason: {kind: "admin-account", dao: {id: "2"}, account: "bze1boss"}});
    });

    it("a pending handover to a self-owned stake DAO passes", async () => {
        expect(await classify({daos: [dao("1", {pending_admin: "bze1dao2"}), dao("2")]})).toMatchObject({kind: "vote", chain: [{id: "1"}]});
    });

    describe.each([true, false])("grants (mintable %s)", (mintable) => {
        it("a grant that touches the token warns", async () => {
            const control = await classify({
                daos: [dao("1")],
                grants: {bze1dao1: [genericGrant("bze1dao1", "bze1helper", "/bze.tokenfactory.MsgSetDenomConfig")]},
            }, mintable);
            expect(control).toMatchObject({kind: "one-address", reason: {kind: "grant", grantee: "bze1helper", msgTypeUrl: "/bze.tokenfactory.MsgSetDenomConfig"}});
            expect(tokenControlText(control).line).toMatch(/allowed .* to change the token's fees for it/);
        });

        it("a grant that does not touch the token is ignored", async () => {
            const control = await classify({
                daos: [dao("1")],
                grants: {bze1dao1: [
                    genericGrant("bze1dao1", "bze1helper", "/cosmos.bank.v1beta1.MsgSend"),
                    {granter: "bze1dao1", grantee: "bze1helper", authorizationType: "/cosmos.bank.v1beta1.SendAuthorization", msgTypeUrl: null},
                ]},
            }, mintable);
            expect(control.kind).toBe("vote");
        });
    });

    it("a mint grant on a token whose minting is off cannot be used: ignored", async () => {
        const control = await classify({daos: [dao("1")], grants: {bze1dao1: [genericGrant("bze1dao1", "bze1helper", "/bze.tokenfactory.MsgMint")]}}, false);
        expect(control.kind).toBe("vote");
    });

    it("a grant given by a DAO above the admin DAO counts too", async () => {
        const control = await classify({
            daos: [dao("1", {admin: "bze1dao2"}), dao("2")],
            grants: {bze1dao2: [genericGrant("bze1dao2", "bze1helper", "/bze.tokenfactory.MsgMint")]},
        });
        expect(control).toMatchObject({kind: "one-address", reason: {kind: "grant", dao: {id: "2"}}});
    });

    const members = (n: number) => Array.from({length: n}, (_, i) => `bze1m${i}`);

    describe.each([true, false])("member lists (mintable %s)", (mintable) => {
        it("one member's vote enough: warns", async () => {
            // 1 of 3 reaches a quorum of a third
            const control = await classify({daos: [dao("1", {type: "DAO_TYPE_STATIC_LIST", members: members(3), electorate: null, config: config("0.333333333333333333")})]}, mintable);
            expect(control).toMatchObject({kind: "one-address", reason: {kind: "one-member", members: 3}});
            expect(tokenControlText(control).line).toMatch(/one member's vote alone passes a proposal/);
        });

        it("one vote not enough: the info note with the list", async () => {
            // a quorum of 0.4 of 5 members needs 2 voters
            const control = await classify({daos: [dao("1", {type: "DAO_TYPE_STATIC_LIST", members: members(5), electorate: null})]}, mintable);
            expect(control).toMatchObject({kind: "member-list", lists: [{dao: {id: "1"}, members: 5, needed: 2}]});
            const text = tokenControlText(control, "TOK");
            expect(text.tone).toBe("info");
            expect(text.title).toBe("Changes need a vote of a fixed member list");
            expect(text.body).toMatch(/fixed list of 5 members: a proposal needs the votes of at least 2 of them/);
            expect(text.body).toMatch(/can't tell how many people are behind those wallets/);
            expect(text.body).toMatch(mintable ? /mint new TOK/ : /Minting has been turned off for good/);
        });
    });

    it("a quorum of exactly a third with 3 members: one vote is enough (exact, no float)", async () => {
        const control = await classify({daos: [dao("1", {type: "DAO_TYPE_STATIC_LIST", members: members(3), electorate: null, config: config("0.333333333333333334")})]});
        // 0.333…334 × 3 > 1: one vote is NOT enough
        expect(control.kind).toBe("member-list");
    });

    it("a single-member list warns", async () => {
        const control = await classify({daos: [dao("1", {type: "DAO_TYPE_STATIC_LIST", members: members(1), electorate: null})]});
        expect(control).toMatchObject({kind: "one-address", reason: {kind: "one-member", members: 1}});
    });

    it("a member list above a stake DAO gives the info note", async () => {
        const control = await classify({daos: [dao("1", {admin: "bze1dao2"}), dao("2", {type: "DAO_TYPE_STATIC_LIST", members: members(4), electorate: null, config: config("0.5")})]});
        expect(control).toMatchObject({kind: "member-list", lists: [{dao: {id: "2"}, members: 4, needed: 2}]});
    });

    describe("a stake DAO whose staked token has a wallet admin", () => {
        const world = (mintable: boolean): World => ({
            daos: [dao("1", {electorate: {sr_ids: ["7"], dr_denom: ""}})],
            stakingDenoms: {"7": STAKED},
            authorities: {[STAKED]: {admin: "bze1whale", mintable}},
        });

        it("and minting on: warns", async () => {
            const control = await classify(world(true));
            expect(control).toMatchObject({kind: "one-address", reason: {kind: "mintable-stake", denom: STAKED, admin: "bze1whale"}});
            expect(tokenControlText(control, "TOK", (d) => d === STAKED ? "STK" : undefined).line).toMatch(/stakers of STK, which the account .* can still mint/);
        });

        it("and minting off: passes", async () => {
            expect((await classify(world(false))).kind).toBe("vote");
        });

        it("whose admin is a DAO: passes, no further recursion", async () => {
            const w = world(true);
            w.authorities = {[STAKED]: {admin: "bze1dao9", mintable: true}};
            w.daos = [...(w.daos ?? []), dao("9", {admin: "bze1boss"})];
            expect((await classify(w)).kind).toBe("vote");
        });

        it("the Denom Reward's staking denom is checked too", async () => {
            const control = await classify({daos: [dao("1", {electorate: {sr_ids: [], dr_denom: STAKED}})], authorities: {[STAKED]: {admin: "bze1whale", mintable: true}}});
            expect(control).toMatchObject({kind: "one-address", reason: {kind: "mintable-stake"}});
        });
    });

    describe("failed and slow reads: unknown, never the vote line", () => {
        it("every query failing", async () => {
            const control = await classifyTokenControl(TOKEN, chainOf({down: true}));
            expect(control).toEqual({kind: "unknown"});
            expect(tokenControlText(control)).toMatchObject({tone: "info", title: "Could not check who controls this token"});
        });

        it("the admin's DAO lookup failing: unknown, not a wallet", async () => {
            const chain = chainOf({authorities: {[TOKEN]: {admin: "bze1x", mintable: true}}});
            chain.daoByAddress = () => Promise.reject(new Error("node down"));
            const control = await classifyTokenControl(TOKEN, chain);
            expect(control).toEqual({kind: "unknown", admin: "bze1x", mintable: true});
            // it says what it could not check, about the address it knows
            expect(tokenControlText(control)).toMatchObject({tone: "info", line: "Could not check whether the admin, bze1x, is a DAO."});
            expect(tokenControlText(control).body).not.toMatch(/could not read/);
        });

        it("every DAO query failing once the token's admin is known to be a DAO", async () => {
            const chain = chainOf({daos: [dao("1")], authorities: {[TOKEN]: {admin: "bze1dao1", mintable: true}}});
            const fail = () => Promise.reject(new Error("node down"));
            const control = await classifyTokenControl(TOKEN, {...chain, controller: fail, granterGrants: fail, stakingDenom: fail});
            expect(control).toMatchObject({kind: "unknown", dao: {id: "1"}});
            expect(control.kind).not.toBe("vote");
        });

        it.each<[string, World]>([
            ["the walk", {daos: [dao("1")], controllers: {"1": "fail"}}],
            ["a walk that finds no DAO", {daos: [dao("1")], controllers: {"1": null}}],
            ["the grants", {daos: [dao("1")], grants: {bze1dao1: "fail"}}],
            ["the grants of the DAO above", {daos: [dao("1", {admin: "bze1dao2"}), dao("2")], grants: {bze1dao2: "fail"}}],
            ["a staking reward", {daos: [dao("1", {electorate: {sr_ids: ["7"], dr_denom: ""}})]}],
            ["a staked token's admin", {daos: [dao("1", {electorate: {sr_ids: [], dr_denom: STAKED}})], authorities: {[STAKED]: "fail"}}],
        ])("a part failing (%s): unknown with the DAO's name", async (_name, w) => {
            const control = await classify(w);
            expect(control).toMatchObject({kind: "unknown", dao: {id: "1", name: "D1"}});
            expect(tokenControlText(control).title).toBe("Could not check who controls DAO D1");
        });

        it("a read that never answers counts as failed", async () => {
            const control = await classify({daos: [dao("1")], hang: ["granterGrants"]}, true, 20);
            expect(control).toMatchObject({kind: "unknown", dao: {id: "1"}});
        });

        it("a reason found still warns when another part failed", async () => {
            const control = await classify({daos: [dao("1", {pending_admin: "bze1next"})], grants: {bze1dao1: "fail"}});
            expect(control).toMatchObject({kind: "one-address", reason: {kind: "pending-account"}});
        });
    });

    it("an old copy of the DAO that says self-owned is read again: the fresh record with an account admin warns", async () => {
        const stale = dao("3");
        const chain = chainOf({daos: [dao("3", {admin: "bze1boss"})]});
        expect(await classifyDaoAdmin(stale, true, chain)).toMatchObject({kind: "one-address", reason: {kind: "admin-account", account: "bze1boss"}});
    });

    it("the walk decides, not the record: ACCOUNT warns even when the record says self-owned", async () => {
        const control = await classify({daos: [dao("1")], controllers: {"1": {controller: "bze1boss", end_reason: "ACCOUNT", path: ["bze1dao1"]}}});
        expect(control).toMatchObject({kind: "one-address", reason: {kind: "admin-account", account: "bze1boss"}});
    });

    it("a DAO that can no longer be read is unknown, even when its walk still answers", async () => {
        const walk = {controller: "bze1dao3", end_reason: "SELF_OWNED" as const, path: ["bze1dao3"]};
        expect(await classifyDaoAdmin(dao("3"), true, chainOf({daos: [], controllers: {"3": walk}}))).toEqual({kind: "unknown", dao: {id: "3", name: "D3"}});
    });

    it("a failing re-read of the DAO is unknown, even when the rest answers", async () => {
        const chain = chainOf({daos: [dao("3")]});
        chain.daoByAddress = () => Promise.reject(new Error("node down"));
        expect(await classifyDaoAdmin(dao("3"), true, chain)).toEqual({kind: "unknown", dao: {id: "3", name: "D3"}});
    });

    it("an end reason this app does not know is unknown, never the vote line", async () => {
        const control = await classify({daos: [dao("1")], controllers: {"1": {controller: "bze1dao1", end_reason: "SOMETHING_NEW" as never, path: ["bze1dao1"]}}});
        expect(control).toMatchObject({kind: "unknown", dao: {id: "1"}});
    });

    it("a voting kind this app does not know is unknown, never the vote line", async () => {
        const control = await classify({daos: [dao("1", {type: "DAO_TYPE_SOMETHING_NEW" as never})]});
        expect(control).toMatchObject({kind: "unknown", dao: {id: "1"}});
    });

    it("classifyDaoAdmin checks a DAO that is not yet the admin (the transfer dialog)", async () => {
        const chain = chainOf({daos: [dao("3", {admin: "bze1boss"})]});
        expect(await classifyDaoAdmin(dao("3", {admin: "bze1boss"}), true, chain)).toMatchObject({kind: "one-address", dao: {id: "3"}});
    });

    it("no text ever calls a token safe", () => {
        const all: TokenControl[] = [
            {kind: "none", mintable: false},
            {kind: "vote", admin: "a", mintable: true, dao: {id: "1", name: "D"}, chain: [{id: "1", name: "D"}]},
            {kind: "vote", admin: "a", mintable: false, dao: {id: "1", name: "D"}, chain: [{id: "1", name: "D"}]},
        ];
        for (const c of all) expect(JSON.stringify(tokenControlText(c))).not.toMatch(/\bsafe\b/i);
    });
});
