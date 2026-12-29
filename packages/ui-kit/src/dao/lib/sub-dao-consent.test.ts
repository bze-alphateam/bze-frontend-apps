import {describe, expect, it, vi} from "vitest";
import type {Dao} from "../../types/dao";
import {loadConsentedSubDaos} from "./consented-sub-daos";
import {ScanNotFoundError, ScanUnavailableError} from "./dao-scan";
import type {ScanDaoEvent} from "./dao-types";
import {consentedOnly, createSubDaoConsent, lineageConsented, type AdministeredDao, type SubDaoConsentScan} from "./sub-dao-consent";

const PARENT = "bze1parent";
const STRANGER = "bze1stranger";
const sub = (over: Partial<AdministeredDao> = {}): AdministeredDao => ({id: "8", address: "bze1sub", admin: PARENT, admin_seq: "0", ...over});

const row = (over: Partial<ScanDaoEvent> = {}): ScanDaoEvent => ({
    height: 90, tx_index: 0, msg_index: 0, seq: 0, type: "EventDaoCreated", attrs: {id: "8"}, tx_hash: "AB", time: "2026-10-26T00:00:00Z", message: null, proposal_id: null, ...over,
});
/** The create message a DAO's creation leaves, as an inner message. */
const create = (creator: string, admin = PARENT) => ({"@type": "/bze.dao.MsgCreateDao", creator, admin, name: "Crew", config: {}});
/** A transaction's own message: Scan keeps it without its type. */
const own = ({"@type": _, ...body}: Record<string, unknown>) => body;

/** Scan with one creation row and the messages of proposals by id. */
function scanOf(message: unknown, proposals: Record<string, unknown> = {}) {
    return {
        history: vi.fn<SubDaoConsentScan["history"]>(async () => ({items: [row({message})], next_cursor: null, total: 1})),
        proposal: vi.fn<SubDaoConsentScan["proposal"]>(async (id) => (id in proposals ? {msgs: proposals[id]} : null)),
    };
}
const verdict = (message: unknown, proposals?: Record<string, unknown>) => createSubDaoConsent(scanOf(message, proposals))(sub(), PARENT);
const settle = (id: string) => ({sender: STRANGER, proposal_id: id});

describe("a DAO its admin created", () => {
    it.each<[string, unknown, Record<string, unknown>?]>([
        ["by its proposal", settle("19"), {19: [create(PARENT)]}],
        ["by its proposal, settled through an authz exec", {grantee: STRANGER, msgs: [{"@type": "/bze.dao.MsgSettleProposal", ...settle("19")}]}, {19: [create(PARENT)]}],
        ["by its own admin acting as it", {admin: "bze1boss", dao_id: "7", msgs: [create(PARENT)]}],
        ["by a proposal of the DAO above it", settle("20"), {20: [{"@type": "/bze.dao.MsgAdminExecute", admin: "bze1top", dao_id: "7", msgs: [create(PARENT)]}]}],
        ["next to other DAOs", settle("19"), {19: [create(PARENT), create(PARENT, ""), create(PARENT)]}],
        ["written in capitals", settle("19"), {19: [create(PARENT.toUpperCase(), PARENT.toUpperCase())]}],
    ])("is its SubDAO: %s", async (_, message, proposals) => {
        expect(await verdict(message, proposals)).toBe(true);
    });
});

describe("a DAO somebody else created naming it as the admin", () => {
    it.each<[string, unknown, Record<string, unknown>?]>([
        ["directly", own(create(STRANGER))],
        ["through an authz exec", {grantee: STRANGER, msgs: [create(STRANGER)]}],
        ["by another DAO's proposal", settle("30"), {30: [create("bze1otherdao")]}],
        ["by another DAO's admin", {admin: STRANGER, dao_id: "11", msgs: [create("bze1otherdao")]}],
        ["next to a real creation, in one message", {grantee: STRANGER, msgs: [{"@type": "/bze.dao.MsgSettleProposal", ...settle("19")}, create(STRANGER)]}, {19: [create(PARENT)]}],
        ["in a relayed packet, next to a real creation", {grantee: STRANGER, msgs: [{"@type": "/bze.dao.MsgSettleProposal", ...settle("19")}, {"@type": "/ibc.core.channel.v1.MsgRecvPacket"}]}, {19: [create(PARENT)]}],
        ["with a message Scan could not keep", null],
        ["with a message that shows no creation", {packet: {}, signer: STRANGER}],
    ])("is not its SubDAO: %s", async (_, message, proposals) => {
        expect(await verdict(message, proposals)).toBe(false);
    });
});

describe("a DAO that changed its admin", () => {
    it("is the SubDAO of the DAO that accepted it, whoever created it, without asking Scan", async () => {
        const scan = scanOf(own(create(STRANGER)));
        expect(await createSubDaoConsent(scan)(sub({admin_seq: "3"}), PARENT)).toBe(true);
        expect(scan.history).not.toHaveBeenCalled();
    });

    it("is not the SubDAO of a DAO that handed it away, nor of itself", async () => {
        const consent = createSubDaoConsent(scanOf(settle("19"), {19: [create(PARENT)]}));
        expect(await consent(sub({admin: "bze1next", admin_seq: "3"}), PARENT)).toBe(false);
        expect(await consent(sub({admin: "bze1sub", admin_seq: "3"}), "bze1sub")).toBe(false);
    });

    it("has not accepted anything without a stamp", async () => {
        const consent = createSubDaoConsent(scanOf(own(create(STRANGER))));
        expect(await consent(sub({admin_seq: undefined as unknown as string}), PARENT)).toBe(false);
    });
});

describe("what cannot be told", () => {
    it.each<[string, Partial<SubDaoConsentScan>]>([
        ["Scan is down", {history: async () => { throw new Error("down"); }}],
        ["Scan has no totals", {history: async () => ({items: [row()], next_cursor: null, total: null})}],
        ["Scan does not give the messages", {history: async () => ({items: [row({message: undefined})].map(({message: _, ...rest}) => rest), next_cursor: null, total: 1})}],
        ["Scan fails on the proposal", {proposal: async () => { throw new ScanUnavailableError("HTTP 502"); }}],
        ["the proposal's messages are no list", {proposal: async () => ({msgs: "?"})}],
    ])("throws, never an answer: %s", async (_, over) => {
        await expect(createSubDaoConsent({...scanOf(settle("19")), ...over})(sub(), PARENT)).rejects.toThrow();
    });

    it("is asked again, and what is told is remembered", async () => {
        const scan = scanOf(settle("19"), {19: [create(PARENT)]});
        scan.history.mockRejectedValueOnce(new Error("down"));
        const consent = createSubDaoConsent(scan);

        await expect(consent(sub(), PARENT)).rejects.toThrow("down");
        expect(await consent(sub(), PARENT)).toBe(true);
        expect(await consent(sub(), PARENT)).toBe(true);
        expect(scan.history).toHaveBeenCalledTimes(2);
    });
});

describe("what Scan answers it does not have", () => {
    const real = () => scanOf(settle("19"), {19: [create(PARENT)]});

    it.each<[string, SubDaoConsentScan["history"]]>([
        ["it does not know the DAO", async () => { throw new ScanNotFoundError("404"); }],
        ["it has no event of the DAO", async () => ({items: [], next_cursor: null, total: 0})],
        ["it has no creation of the DAO", async () => ({items: [row({type: "EventAdminExecuted", message: {}})], next_cursor: null, total: 1})],
    ])("is not known yet, and is asked again: %s", async (_, history) => {
        const scan = real();
        scan.history.mockImplementationOnce(history);
        const consent = createSubDaoConsent(scan);
        expect(await consent(sub(), PARENT)).toBeNull();
        expect(await consent(sub(), PARENT)).toBe(true);
    });

    it.each<[string, {msgs: unknown} | null]>([
        ["null messages", {msgs: null}],
        ["no messages field", {} as {msgs: unknown}],
        ["an unknown proposal", null],
    ])("is no proof, and is asked again: %s", async (_, answer) => {
        const scan = real();
        scan.proposal.mockResolvedValueOnce(answer);
        const consent = createSubDaoConsent(scan);
        expect(await consent(sub(), PARENT)).toBe(false);
        expect(await consent(sub(), PARENT)).toBe(true);
    });

    it("hides that DAO only", async () => {
        const daos = ["8", "9", "10"].map((id) => sub({id, address: `bze1sub${id}`}));
        const scan = scanOf(null, {19: [create(PARENT)], 21: null});
        let indexed = false;
        scan.history.mockImplementation(async (id) => {
            if (id === "10" && !indexed) throw new ScanNotFoundError("404");
            return {items: [row({message: settle(id === "9" ? "21" : "19")})], next_cursor: null, total: 1};
        });
        const consent = createSubDaoConsent(scan);
        const kept = async () => (await consentedOnly(daos, PARENT, consent)).map((dao) => dao.id);

        expect(await kept()).toEqual(["8"]);
        indexed = true;
        expect(await kept()).toEqual(["8", "10"]);
    });
});

it("finds the creation at the end of a long history", async () => {
    const scan = scanOf(settle("19"), {19: [create(PARENT)]});
    const newer = Array.from({length: 20}, () => row({type: "EventDaoConfigUpdated", message: {}}));
    scan.history.mockImplementation(async (_id, at) => ({items: at?.page === 3 ? [row({type: "EventDaoConfigUpdated", message: {}}), row({message: settle("19")})] : newer, next_cursor: null, total: 42}));

    expect(await createSubDaoConsent(scan)(sub(), PARENT)).toBe(true);
    expect(scan.history.mock.calls.map(([, at]) => at?.page)).toEqual([1, 3]);
});

it("reads a proposal that created several DAOs once", async () => {
    const scan = scanOf(settle("19"), {19: [create(PARENT), create(PARENT)]});
    const daos = ["8", "9"].map((id) => sub({id, address: `bze1sub${id}`}));
    expect(await consentedOnly(daos, PARENT, createSubDaoConsent(scan))).toEqual(daos);
    expect(scan.proposal).toHaveBeenCalledTimes(1);
});

describe("consentedOnly", () => {
    const daos = Array.from({length: 12}, (_, i) => sub({id: String(i + 1), address: `bze1sub${i + 1}`}));

    it("keeps the order and checks a few at a time", async () => {
        let running = 0;
        let most = 0;
        const consent = async (dao: AdministeredDao) => {
            most = Math.max(most, ++running);
            await Promise.resolve();
            running--;
            return Number(dao.id) % 2 === 0;
        };
        expect((await consentedOnly(daos, PARENT, consent)).map((dao) => dao.id)).toEqual(["2", "4", "6", "8", "10", "12"]);
        expect(most).toBe(5);
    });

    it("throws when a check fails, never a partial list", async () => {
        const consent = async (dao: AdministeredDao) => {
            if (dao.id === "7") throw new Error("down");
            return true;
        };
        await expect(consentedOnly(daos, PARENT, consent)).rejects.toThrow("down");
    });
});

it("loadConsentedSubDaos leaves out the DAOs that only name the DAO as their admin", async () => {
    const [crew, claims] = [sub(), sub({id: "12", address: "bze1claims"})] as Dao[];
    const services = {daosByAdmin: async () => ({items: [crew, claims], nextKey: null}), consent: async (dao: AdministeredDao) => dao.id === "8"};
    expect(await loadConsentedSubDaos({address: PARENT}, services)).toEqual([crew]);
});

describe("lineageConsented", () => {
    const below = sub({id: "10", address: "bze1below", admin: "bze1sub"});
    const getDaoByAddress = async (address: string) => [sub(), below].find((dao) => dao.address === address) ?? null;
    const lineage = ["bze1below", "bze1sub", PARENT];

    it("needs every DAO up to the top to agree", async () => {
        expect(await lineageConsented(lineage, {getDaoByAddress, consent: async () => true})).toBe(true);
        expect(await lineageConsented(lineage, {getDaoByAddress, consent: async (dao) => dao.id !== "8"})).toBe(false);
        expect(await lineageConsented(lineage, {getDaoByAddress, consent: async (dao) => dao.id !== "10"})).toBe(false);
    });

    it("throws when one cannot be told, unless another did not agree", async () => {
        const failing = (other: boolean) => async (dao: AdministeredDao) => {
            if (dao.id === "10") throw new Error("down");
            return other;
        };
        await expect(lineageConsented(lineage, {getDaoByAddress, consent: failing(true)})).rejects.toThrow("down");
        expect(await lineageConsented(lineage, {getDaoByAddress, consent: failing(false)})).toBe(false);
    });

    it("throws while a creation is not indexed, unless another did not agree", async () => {
        const waiting = (other: boolean) => async (dao: AdministeredDao) => (dao.id === "10" ? null : other);
        await expect(lineageConsented(lineage, {getDaoByAddress, consent: waiting(true)})).rejects.toBeInstanceOf(ScanUnavailableError);
        expect(await lineageConsented(lineage, {getDaoByAddress, consent: waiting(false)})).toBe(false);
    });
});
