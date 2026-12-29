// @vitest-environment jsdom
import BigNumber from "bignumber.js";
import {describe, expect, it, vi} from "vitest";
import {act, renderHook, waitFor} from "@testing-library/react";
import {PAY_ID} from "../lib/actions/pay";
import type {DaoViewDeps} from "../lib/dao-view-loader";
import {ctxWith, OTHER, THIRD, WALLET} from "../test/composer-fixtures";
import {pageDao, pageView} from "../test/dao-page-fixtures";
import {useProposalComposer, type ProposalComposerInput} from "./useProposalComposer";
import type {SignAndBroadcast} from "./useProposalSubmit";

const deps = {chain: {getVotingPower: async () => null}} as unknown as DaoViewDeps;
const dao = pageDao();

const setup = (over: Partial<ProposalComposerInput> = {}) => {
    const notify = vi.fn();
    const sign = vi.fn<SignAndBroadcast>(async (_msgs, options) => {
        options?.onSuccess?.({height: 5, txhash: "AB", code: 0, events: [{type: "bze.dao.EventProposalSubmitted", attributes: [{key: "id", value: '"31"'}]}]});
        return true;
    });
    const input: ProposalComposerInput = {
        deps, view: pageView(dao), ctx: ctxWith({dao}), wallet: WALLET, sign, storage: null,
        balanceOf: () => new BigNumber(0),
        formatCoin: (c) => `${c.amount} ${c.denom}`,
        notify, getTxLanding: async () => "notfound", fetchTxEvents: async () => [], onLanded: () => undefined,
        ...over,
    };
    return {notify, sign, input, ...renderHook((props: ProposalComposerInput) => useProposalComposer(props), {initialProps: input})};
};

describe("useProposalComposer", () => {
    it("says what is missing, then sends the trimmed proposal and reads its number", async () => {
        const {result, sign} = setup();
        expect(result.current.check?.ready).toBe(false);
        expect(result.current.check?.problem).toBeTruthy();
        act(() => result.current.send());
        expect(sign).not.toHaveBeenCalled();

        act(() => {
            result.current.setTitle("  Fund the garden ");
            result.current.setSummary(" Seeds. ");
            result.current.setDrafts([{key: "a", type: PAY_ID, fields: {denom: "ubze", amount: "1", to: OTHER}}]);
        });
        expect(result.current.check).toMatchObject({ready: true, problem: undefined});
        await act(async () => result.current.send());
        const [msgs] = sign.mock.calls[0];
        expect(msgs[0].value).toMatchObject({proposer: WALLET, title: "Fund the garden", summary: "Seeds."});
        await waitFor(() => expect(result.current.state).toEqual({phase: "done", hash: "AB", proposalId: "31"}));
    });

    it("sends nothing while a form is open", () => {
        const {result} = setup();
        act(() => {
            result.current.setTitle("Text");
            result.current.setFormOpen(true);
        });
        expect(result.current.check).toMatchObject({ready: false, problem: "An action is still open: add it to the proposal or cancel it."});
        act(() => result.current.setFormOpen(false));
        expect(result.current.check?.ready).toBe(true);
    });

    it("cannot check anything without the chain's rules", () => {
        const {result} = setup({view: pageView(dao, {params: {ok: false}}), ctx: null});
        expect(result.current.check).toBeNull();
        expect(result.current.status).toBeNull();
        expect(result.current.slots).toBeNull();
    });

    it("an action asked for opens its form, which holds the proposal back", () => {
        const {result} = setup({pick: {type: PAY_ID}});
        expect(result.current.openingDraft?.type).toBe(PAY_ID);
        expect(result.current.drafts).toEqual([]);
        act(() => result.current.setTitle("Text"));
        expect(result.current.check?.ready).toBe(false);
    });

    it("an action that is not offered is ignored", () => {
        const {result} = setup({pick: {type: "no-such-action"}});
        expect(result.current.openingDraft).toBeNull();
        act(() => result.current.setTitle("Text"));
        expect(result.current.check?.ready).toBe(true);
    });

    it("a leave link fills the form once, says so once, and is used up", () => {
        const onLinkUsed = vi.fn();
        const {result, notify, rerender, input} = setup({link: {kind: "shortcut", shortcut: "leave"} as ProposalComposerInput["link"], onLinkUsed});
        expect(result.current.drafts).toHaveLength(1);
        expect(result.current.applied).toBe("leave");
        expect(onLinkUsed).toHaveBeenCalledTimes(1);
        rerender({...input, link: null, notify});
        expect(notify).toHaveBeenCalledTimes(1);
        expect(result.current.drafts).toHaveLength(1);
        act(() => result.current.setDrafts([]));
        expect(result.current.applied).toBeNull();
    });

    it("a shortcut adds the wallet's own change and keeps a title already written", () => {
        const open = pageDao({config: {...dao.config, open_submission: true}});
        const {result, notify} = setup({view: pageView(open), ctx: ctxWith({dao: open}), wallet: THIRD});
        act(() => result.current.setTitle("Let me in"));
        act(() => result.current.applyShortcut("join"));
        expect(result.current.title).toBe("Let me in");
        expect(result.current.drafts).toHaveLength(1);
        expect(result.current.applied).toBe("join");
        expect(notify).toHaveBeenCalledTimes(1);
    });
});
