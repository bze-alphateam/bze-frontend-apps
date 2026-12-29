// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";
import {act, renderHook} from "@testing-library/react";
import type {DaoParams} from "../../types/dao";
import {buildSettleDaoProposalMsg} from "../../utils/dao/msgs";
import type {SignAndSend} from "../lib/dao-tx";
import {gasState} from "../lib/proposal-actions";
import type {ProposalDeps, ProposalPageData} from "../lib/proposal-loader";
import {modelFromChain} from "../lib/proposal-model";
import {RESPONSE} from "../test/proposal-fixtures";
import {useProposalActionFlow, type ProposalActionsInput, type ProposalSigner} from "./useProposalActionFlow";

vi.mock("@interchain-kit/react", () => ({useChain: () => ({address: undefined})}));

const ME = "bze1me";
const data: ProposalPageData = {
    model: modelFromChain({...RESPONSE, voting_ended: true}, null, "Club", "DAO_TYPE_STATIC_LIST"),
    dao: {ok: true, value: null}, params: {ok: true, value: {min_expedite_delay: "86400s", cleanup_batch_size: "100"} as DaoParams},
    scanDetail: null, scanFailed: false, weightDenom: null,
};

const setup = (tx: SignAndSend, lookupTx: ProposalActionsInput["lookupTx"], msgs: ProposalPageData["model"]["msgs"] = []) => {
    const tokensChanged = vi.fn();
    const toast = {clickableSuccess: vi.fn(), success: vi.fn()};
    const refresh = vi.fn(async () => "ok" as const);
    const input: ProposalActionsInput = {
        deps: {chain: {getProposal: async () => RESPONSE}, tokensChanged} as unknown as ProposalDeps,
        data: {...data, model: {...data.model, msgs}}, wallet: ME, nowMs: Date.parse("2026-11-26T12:00:00Z"),
        mine: {data: {ballot: null, eligibleWeight: "1", currentWeight: "1", notCounted: []}, error: undefined, loading: false},
        refresh, fingerprint: () => "same", lookupTx,
    };
    const signer: ProposalSigner = {tx, progress: "", toast, gas: gasState({loading: false, nativeEmpty: false, feeTokenEmpty: false})};
    return {toast, refresh, tokensChanged, hook: renderHook(() => useProposalActionFlow(input, signer))};
};

describe("useProposalActionFlow", () => {
    it("settles through the injected signer, re-reads the proposal and closes the dialog", async () => {
        const tx = vi.fn<SignAndSend>(async (_msgs, options) => {
            options?.onSuccess?.({height: 5, txhash: "AB", code: 0});
            return true;
        });
        const {hook, refresh} = setup(tx, async () => "notfound");
        act(() => hook.result.current.open({kind: "settle"}));
        expect(hook.result.current.head?.title).toBe("Settle proposal #7");
        await act(async () => hook.result.current.settle());
        expect(tx.mock.calls[0][0]).toEqual([buildSettleDaoProposalMsg({sender: ME, proposalId: "7"})]);
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(hook.result.current.dialog).toBeNull();
    });

    it("forgets what is remembered of the tokens after a transaction, only when the proposal can change one", async () => {
        const tx = vi.fn<SignAndSend>(async (_msgs, options) => {
            options?.onSuccess?.({height: 5, txhash: "AB", code: 0});
            return true;
        });
        const stop = {"@type": "/bze.tokenfactory.MsgDisableMinting", creator: "bze1dao", denom: "factory/bze1x/uhoney"};
        const nested = setup(tx, async () => "notfound", [{"@type": "/bze.dao.MsgAdminExecute", admin: "bze1dao", dao_id: "9", msgs: [stop]}]);
        await act(async () => nested.hook.result.current.settle());
        expect(nested.tokensChanged).toHaveBeenCalledTimes(1);
        const none = setup(tx, async () => "notfound");
        await act(async () => none.hook.result.current.settle());
        expect(none.tokensChanged).not.toHaveBeenCalled();
    });

    it("a timed-out transaction locks the actions; once found on chain the injected toaster says so", async () => {
        const hash = "AB".repeat(32);
        const tx = vi.fn<SignAndSend>(async (_msgs, options) => {
            options?.onFailure?.("timed out", {stage: "timeout", txHash: hash});
            return false;
        });
        const {hook, toast} = setup(tx, async () => "landed");
        await act(async () => hook.result.current.settle());
        expect(hook.result.current.flow.locked).toBe(true);
        await act(async () => { await hook.result.current.flow.recheck(); });
        expect(toast.clickableSuccess).toHaveBeenCalledTimes(1);
        expect(hook.result.current.flow.locked).toBe(false);
    });
});
