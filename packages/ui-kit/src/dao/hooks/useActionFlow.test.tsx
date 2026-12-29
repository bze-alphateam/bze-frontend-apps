// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";
import {act, renderHook} from "@testing-library/react";
import type {EncodeObject} from "@bze/bzejs/types";
import type {TxLanding} from "../../query/dao_sources";
import {useActionFlow, type ActionFlowDeps} from "./useActionFlow";
import {sendDaoTx, type SignAndSend, type TxOutcome} from "../lib/dao-tx";

const MSGS: EncodeObject[] = [{typeUrl: "/bze.dao.MsgSettleProposal", value: {}}];
const OK: TxOutcome = {ok: true, txHash: "H1"};

const setup = (over: Partial<ActionFlowDeps> = {}) => {
    const deps: ActionFlowDeps = {
        send: vi.fn(async () => OK),
        refresh: vi.fn(async () => "ok" as const),
        isGone: vi.fn(async () => false),
        fingerprint: () => "VOTING|1|0|0",
        lookupTx: vi.fn(async (): Promise<TxLanding> => "notfound"),
        ...over,
    };
    return {deps, hook: renderHook(() => useActionFlow(deps))};
};

describe("useActionFlow", () => {
    it("sends, re-reads the proposal, and says it is sent", async () => {
        const {deps, hook} = setup();
        await act(async () => { await hook.result.current.run("settle", MSGS); });

        expect(deps.send).toHaveBeenCalledWith(MSGS);
        expect(deps.refresh).toHaveBeenCalledTimes(1);
        expect(hook.result.current.state).toEqual({phase: "sent", kind: "settle", txHash: "H1", reread: "ok", batches: 0});
        expect(hook.result.current.locked).toBe(false);
    });

    it("a failed re-read keeps the actions locked until the proposal has been read again", async () => {
        let result: "ok" | "failed" = "failed";
        const {hook} = setup({refresh: async () => result});
        await act(async () => { await hook.result.current.run("vote", MSGS); });
        expect(hook.result.current.locked).toBe(true);

        result = "ok";
        await act(async () => { await hook.result.current.recheck(); });
        expect(hook.result.current.locked).toBe(false);
        expect(hook.result.current.state).toMatchObject({phase: "sent", reread: "ok"});
    });

    it("a simulation failure (reported at the prepare stage with the DAO sign options) shows the mapped reason and reopens the actions", async () => {
        // ui-kit's useTx test proves nothing is signed or broadcast on a simulation failure with abortOnSimulationError;
        // here the mocked `tx` ends the way it does (reports at the prepare stage) and the flow must show the reason
        const tx: SignAndSend = async (_msgs, options) => {
            expect(options).toMatchObject({useDirectSign: true, abortOnSimulationError: true});
            options?.onFailure?.("This proposal is already finished. Refresh the page.", {stage: "prepare"});
            return false;
        };
        const {deps, hook} = setup({send: (msgs) => sendDaoTx(tx, msgs)});
        await act(async () => { await hook.result.current.run("settle", MSGS); });

        expect(hook.result.current.state).toEqual({phase: "failed", kind: "settle", error: "This proposal is already finished. Refresh the page.", batches: 0, stage: "prepare"});
        expect(hook.result.current.locked).toBe(false);
        expect(deps.refresh).not.toHaveBeenCalled();
    });

    it("a confirmation timeout locks the actions with the hash, refuses a second send, and 'check again' reopens them", async () => {
        const send = vi.fn(async (): Promise<TxOutcome> => ({ok: false, stage: "timeout", error: "slow", txHash: "H9", unconfirmed: true}));
        const {hook} = setup({send});
        await act(async () => { await hook.result.current.run("vote", MSGS); });

        expect(hook.result.current.state).toMatchObject({phase: "unconfirmed", txHash: "H9"});
        expect(hook.result.current.locked).toBe(true);

        await act(async () => { await hook.result.current.run("vote", MSGS); });
        expect(send).toHaveBeenCalledTimes(1);

        await act(async () => { await hook.result.current.recheck(); });
        // the proposal reads fine but shows nothing new and the node does not know the hash: open again, at the user's risk
        expect(hook.result.current.state).toEqual({phase: "rechecked", kind: "vote", txHash: "H9"});
        expect(hook.result.current.locked).toBe(false);
    });

    describe("check again after a confirmation timeout", () => {
        const timeout = async (): Promise<TxOutcome> => ({ok: false, stage: "timeout", error: "slow", txHash: "H9", unconfirmed: true});
        const timedOut = async (over: Partial<ActionFlowDeps>, kind: "settle" | "vote" = "settle") => {
            const made = setup({send: timeout, ...over});
            await act(async () => { await made.hook.result.current.run(kind, MSGS); });
            await act(async () => { await made.hook.result.current.recheck(); });
            return made;
        };

        it("a proposal read that shows nothing new does not reopen the actions: the transaction is looked up", async () => {
            const {deps, hook} = await timedOut({});
            expect(deps.lookupTx).toHaveBeenCalledWith("H9");
            // not found yet: open again, saying so
            expect(hook.result.current.state).toEqual({phase: "rechecked", kind: "settle", txHash: "H9"});
        });

        it("the page moved but the node does not know the transaction: someone else moved it, so it is not sent and nothing says it landed", async () => {
            for (const kind of ["settle", "cancel", "vote-settle"] as const) {
                let status = "VOTING";
                const onLanded = vi.fn();
                const {hook} = setup({send: timeout, onLanded, fingerprint: () => status, refresh: async () => { status = "EXECUTED"; return "ok" as const; }});
                await act(async () => { await hook.result.current.run(kind, MSGS); });
                await act(async () => { await hook.result.current.recheck(); });
                expect(hook.result.current.state).toEqual({phase: "rechecked", kind, txHash: "H9"});
                expect(onLanded).not.toHaveBeenCalled();
            }
        });

        it("the page moved but the node refused the transaction: it failed", async () => {
            let status = "VOTING";
            const {hook} = setup({send: timeout, lookupTx: async () => "failed", fingerprint: () => status, refresh: async () => { status = "EXECUTED"; return "ok" as const; }});
            await act(async () => { await hook.result.current.run("settle", MSGS); });
            await act(async () => { await hook.result.current.recheck(); });
            expect(hook.result.current.state).toMatchObject({phase: "failed", kind: "settle"});
        });

        it("two clicks on Check again tell the result once", async () => {
            const onLanded = vi.fn();
            const {hook} = setup({send: timeout, lookupTx: async () => "landed", onLanded});
            await act(async () => { await hook.result.current.run("settle", MSGS); });
            await act(async () => { await Promise.all([hook.result.current.recheck(), hook.result.current.recheck()]); });
            expect(onLanded).toHaveBeenCalledTimes(1);
        });

        it("landed while the proposal cannot be read: sent, locked until the page was read again", async () => {
            const {hook} = await timedOut({lookupTx: async () => "landed", refresh: async () => "failed"});
            expect(hook.result.current.state).toMatchObject({phase: "sent", txHash: "H9", reread: "failed"});
            expect(hook.result.current.locked).toBe(true);
        });

        describe("without a hash there is only the page to go by", () => {
            const noHash = async (kind: "settle" | "vote", after: string, answer: "ok" | "gone" = "ok") => {
                let status = "VOTING";
                const onLanded = vi.fn();
                const {deps, hook} = setup({
                    send: async () => ({ok: false, stage: "timeout", error: "slow", unconfirmed: true}),
                    onLanded, fingerprint: () => status, refresh: async () => { status = after; return answer; },
                });
                await act(async () => { await hook.result.current.run(kind, MSGS); });
                await act(async () => { await hook.result.current.recheck(); });
                expect(deps.lookupTx).not.toHaveBeenCalled();
                return {state: hook.result.current.state, onLanded};
            };

            it("the status changed: sent, and the caller hears it without a hash", async () => {
                const {state, onLanded} = await noHash("settle", "EXECUTED");
                expect(state).toMatchObject({phase: "sent", kind: "settle", txHash: ""});
                expect(onLanded).toHaveBeenCalledTimes(1);
                expect(onLanded).toHaveBeenCalledWith(null);
            });

            it("the status is the same: not sent", async () => {
                const {state, onLanded} = await noHash("settle", "VOTING");
                expect(state).toEqual({phase: "rechecked", kind: "settle"});
                expect(onLanded).not.toHaveBeenCalled();
            });

            it("a vote is never judged by the page", async () => {
                const {state, onLanded} = await noHash("vote", "EXECUTED", "gone");
                expect(state).toEqual({phase: "rechecked", kind: "vote"});
                expect(onLanded).not.toHaveBeenCalled();
            });
        });

        it("a vote is judged by the transaction, not by a tally other voters move too", async () => {
            let tally = "VOTING|1|0|0";
            const lookupTx = vi.fn(async (): Promise<TxLanding> => "notfound");
            const {hook} = setup({send: timeout, lookupTx, fingerprint: () => tally, refresh: async () => { tally = "VOTING|2|0|0"; return "ok" as const; }});
            await act(async () => { await hook.result.current.run("vote", MSGS); });
            await act(async () => { await hook.result.current.recheck(); });
            expect(lookupTx).toHaveBeenCalled();
            expect(hook.result.current.state.phase).toBe("rechecked");
        });

        it("landed: sent, and the caller hears the hash (its success toast never showed)", async () => {
            const onLanded = vi.fn();
            const {hook} = await timedOut({lookupTx: async () => "landed", onLanded});
            expect(onLanded).toHaveBeenCalledTimes(1);
            expect(onLanded).toHaveBeenCalledWith("H9");
            expect(hook.result.current.state).toMatchObject({phase: "sent", txHash: "H9", reread: "ok"});
            expect(hook.result.current.locked).toBe(false);
        });

        it("found and failed: it says nothing happened, actions open", async () => {
            const onLanded = vi.fn();
            const {hook} = await timedOut({lookupTx: async () => "failed", onLanded});
            expect(onLanded).not.toHaveBeenCalled();
            expect(hook.result.current.state).toMatchObject({phase: "failed", error: expect.stringContaining("nothing happened")});
            expect(hook.result.current.locked).toBe(false);
        });

        it("a node that cannot be read keeps the lock and says so", async () => {
            const {hook} = await timedOut({lookupTx: async () => { throw new Error("down"); }});
            expect(hook.result.current.state).toMatchObject({phase: "unconfirmed", note: expect.stringMatching(/could not be asked/)});
            expect(hook.result.current.locked).toBe(true);
        });

        it("a proposal that cannot be read, and a transaction the node does not know, keep the lock", async () => {
            const {hook} = await timedOut({refresh: async () => "failed"});
            expect(hook.result.current.state).toMatchObject({phase: "unconfirmed", note: expect.stringMatching(/could not be read/)});
            expect(hook.result.current.locked).toBe(true);
        });
    });

    it("a check that cannot read the chain keeps the lock", async () => {
        const send = async (): Promise<TxOutcome> => ({ok: false, stage: "timeout", error: "slow", txHash: "H9", unconfirmed: true});
        const {hook} = setup({send, refresh: async () => "failed"});
        await act(async () => { await hook.result.current.run("vote", MSGS); });
        await act(async () => { await hook.result.current.recheck(); });
        expect(hook.result.current.locked).toBe(true);
    });

    it("ignores a second click while one transaction is being signed", async () => {
        let release: (o: TxOutcome) => void = () => undefined;
        const send = vi.fn(() => new Promise<TxOutcome>((resolve) => { release = resolve; }));
        const {hook} = setup({send});
        let first: Promise<void> = Promise.resolve();
        act(() => { first = hook.result.current.run("settle", MSGS); });
        await act(async () => { await hook.result.current.run("settle", MSGS); });
        expect(send).toHaveBeenCalledTimes(1);
        await act(async () => { release(OK); await first; });
        expect(hook.result.current.state.phase).toBe("sent");
    });

    it("the user's word that it did not land opens the actions only once the one re-read is done", async () => {
        const reads: ((result: "ok" | "failed") => void)[] = [];
        const refresh = vi.fn(() => new Promise<"ok" | "failed">((resolve) => { reads.push(resolve); }));
        const {hook} = setup({refresh, send: async () => ({ok: false, unconfirmed: true, error: "slow", txHash: "H9", stage: "timeout"})});
        await act(async () => { await hook.result.current.run("admin-execute", MSGS); });

        // a second click (or a check) meanwhile starts nothing and unlocks nothing
        await act(async () => {
            void hook.result.current.release();
            await hook.result.current.release();
            await hook.result.current.recheck();
        });
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(hook.result.current).toMatchObject({locked: true, checking: true, state: {phase: "unconfirmed"}});

        // a page that could not be read stays locked, and it can be tried again
        await act(async () => { reads[0]("failed"); });
        expect(hook.result.current).toMatchObject({locked: true, checking: false, state: {phase: "unconfirmed", txHash: "H9", note: expect.stringMatching(/could not be read/)}});
        await act(async () => { void hook.result.current.release(); });
        await act(async () => { reads[1]("ok"); });
        expect(hook.result.current).toMatchObject({locked: false, checking: false, state: {phase: "rechecked", txHash: "H9"}});
    });

    it("cleans up in batches until the chain no longer has the proposal, then re-reads it", async () => {
        const gone = [false, true];
        const onCleaned = vi.fn();
        const {deps, hook} = setup({isGone: async () => gone.shift()!, refresh: vi.fn(async () => "gone" as const), onCleaned});
        await act(async () => { await hook.result.current.runCleanup(MSGS[0]); });

        expect(deps.send).toHaveBeenCalledTimes(2);
        expect(deps.refresh).toHaveBeenCalledTimes(1);
        expect(hook.result.current.state).toMatchObject({phase: "sent", kind: "cleanup", batches: 2});
        // these batches carried no events: the ballots are not known
        expect(onCleaned).toHaveBeenCalledTimes(1);
        expect(onCleaned).toHaveBeenCalledWith(2, null);
    });

    it("a clean-up whose chain cannot be read afterwards stops locked and says so, never 'done'", async () => {
        const {hook} = setup({isGone: async () => { throw new Error("down"); }});
        await act(async () => { await hook.result.current.runCleanup(MSGS[0]); });
        expect(hook.result.current.state).toMatchObject({phase: "unconfirmed", kind: "cleanup", batches: 1});
        expect(hook.result.current.locked).toBe(true);
    });

    describe("a clean-up batch that timed out and is then found on chain", () => {
        const secondTimesOut = async (reread: "ok" | "gone") => {
            const outcomes: TxOutcome[] = [OK, {ok: false, stage: "timeout", error: "slow", txHash: "H2", unconfirmed: true}];
            const onLanded = vi.fn();
            const onCleaned = vi.fn();
            const {hook} = setup({send: async () => outcomes.shift()!, lookupTx: async () => "landed", refresh: async () => reread, onLanded, onCleaned});
            await act(async () => { await hook.result.current.runCleanup(MSGS[0]); });
            await act(async () => { await hook.result.current.recheck(); });
            expect(onLanded).toHaveBeenCalledTimes(1);
            expect(onLanded).toHaveBeenCalledWith("H2");
            return {hook, onCleaned};
        };

        it("with more batches needed: that batch landed, the clean-up is not called finished, and it can go on", async () => {
            const {hook, onCleaned} = await secondTimesOut("ok");
            expect(onCleaned).not.toHaveBeenCalled();
            expect(hook.result.current.locked).toBe(false);
        });

        it("the last one: the clean-up is finished, that batch counted", async () => {
            const {onCleaned} = await secondTimesOut("gone");
            expect(onCleaned).toHaveBeenCalledTimes(1);
            expect(onCleaned).toHaveBeenCalledWith(2, null);
        });
    });

    it("a confirmed last batch whose proposal could not be read: found gone, the clean-up is finished without a second word on the batch", async () => {
        const onLanded = vi.fn();
        const onCleaned = vi.fn();
        const {hook} = setup({isGone: async () => { throw new Error("down"); }, refresh: async () => "gone", onLanded, onCleaned});
        await act(async () => { await hook.result.current.runCleanup(MSGS[0]); });
        await act(async () => { await hook.result.current.recheck(); });
        expect(onLanded).not.toHaveBeenCalled();
        expect(onCleaned).toHaveBeenCalledWith(1, null);
    });

    it("a refused clean-up batch reopens the actions and says how many went through", async () => {
        const outcomes: TxOutcome[] = [OK, {ok: false, stage: "chain", error: "refused", txHash: "H2", unconfirmed: false}];
        const {hook} = setup({send: async () => outcomes.shift()!});
        await act(async () => { await hook.result.current.runCleanup(MSGS[0]); });
        expect(hook.result.current.state).toMatchObject({phase: "failed", kind: "cleanup", batches: 1, error: "refused"});
        expect(hook.result.current.locked).toBe(false);
    });

    it("a retry stays a retry through an unconfirmed send and the check that finds it landed", async () => {
        const {hook} = setup({
            send: vi.fn(async (): Promise<TxOutcome> => ({ok: false, stage: "timeout", error: "slow", txHash: "HR", unconfirmed: true})),
            lookupTx: vi.fn(async (): Promise<TxLanding> => "landed"),
        });
        await act(async () => { await hook.result.current.run("retry", MSGS); });
        expect(hook.result.current.state).toMatchObject({phase: "unconfirmed", kind: "retry", txHash: "HR"});
        await act(async () => { await hook.result.current.recheck(); });
        expect(hook.result.current.state).toEqual({phase: "sent", kind: "retry", txHash: "HR", reread: "ok", batches: 0});
    });
});
