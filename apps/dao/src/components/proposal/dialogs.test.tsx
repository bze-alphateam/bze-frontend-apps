import {beforeEach, describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import BigNumber from "bignumber.js";
import {useState} from "react";
import type {DaoBallot, DaoParams} from "@bze/bze-ui-kit";

const txMock = vi.hoisted(() => vi.fn());

vi.mock("@bze/bze-ui-kit", async (importActual) => ({
    ...(await importActual<typeof import("@bze/bze-ui-kit")>()),
    useSDKTx: () => ({tx: txMock, progressTrack: ""}),
    useTxFeeDenom: () => ({denom: "ubze", nativeDenom: "ubze", isNative: true, isLoading: false}),
    useBalance: (denom: string) => ({balance: {denom, amount: new BigNumber(1000)}, isLoading: false, hasAmount: () => true}),
}));

import {useProposalActions, type ProposalDialog} from "./actions-slot";
import {ProposalDialogs} from "./dialogs";
import {StateArea} from "./state-card";
import type {AsyncValue} from "@/hooks/useAsync";
import {modelFromChain} from "@/lib/proposal-model";
import type {MyVote, ProposalDeps, ProposalPageData} from "@/lib/proposal-loader";
import {PROPOSAL, RESPONSE, SCAN} from "@/test/proposal-fixtures";

const ME = "bze1me";
const NOW = Date.parse("2026-11-26T12:00:00Z");
const PARAMS = {min_expedite_delay: "86400s", cleanup_batch_size: "100"} as DaoParams;
const PAY = {"@type": "/cosmos.bank.v1beta1.MsgSend", from_address: "bze1dao", to_address: "bze1desk", amount: [{denom: "ubze", amount: "80000000"}]};

const dataOf = (over: Parameters<typeof modelFromChain>[0], scan: Parameters<typeof modelFromChain>[1] = null): ProposalPageData => ({
    model: modelFromChain(over, scan, "Club", "DAO_TYPE_STATIC_LIST"),
    dao: {ok: true, value: null}, params: {ok: true, value: PARAMS}, scanDetail: null, scanFailed: false, weightDenom: null,
});
const withStatus = (status: typeof PROPOSAL.status, over: Partial<typeof RESPONSE> = {}) =>
    dataOf({...RESPONSE, ...over, proposal: {...PROPOSAL, msgs: [PAY], status}}, {...SCAN, status: status.toLowerCase(), executed: status === "EXECUTED", execution_error: status === "EXECUTION_FAILED" ? "message failed" : null});

const voting = dataOf(RESPONSE);
const ended = dataOf({...RESPONSE, voting_ended: true, proposal: {...PROPOSAL, msgs: [PAY]}});
const expedited = dataOf({...RESPONSE, proposal: {...PROPOSAL, msgs: [PAY], expedited: true, yes: "690", no: "0", abstain: "0"}});
const failed = withStatus("EXECUTION_FAILED", {retry_deadline: "1830000000"});
// the retry window closed before NOW: Mark expired
const pastWindow = withStatus("EXECUTION_FAILED", {retry_deadline: "1790000000"});
const executed = withStatus("EXECUTED");
const rejected = dataOf({...RESPONSE, proposal: {...PROPOSAL, status: "REJECTED"}});

const ballot = (option: DaoBallot["option"]): DaoBallot => ({proposal_id: "7", voter: ME, option, weight: "1", shares: []});
const mineOf = (b: DaoBallot | null, weight = "1"): AsyncValue<MyVote> => ({data: {ballot: b, eligibleWeight: weight, currentWeight: weight, notCounted: []}, error: undefined, loading: false});

interface State {data: ProposalPageData; mine: AsyncValue<MyVote>}

/**
 * The dialogs and the top of the page on one flow, with a page that changes after the transaction as the real one does: `refresh` swaps
 * in the proposal (and ballot) as the chain answers after it.
 */
function Harness({before, after, wallet, getProposal}: {before: State; after: State; wallet: string; getProposal?: () => Promise<unknown>}) {
    const [page, setPage] = useState(before);
    const actions = useProposalActions({
        deps: {chain: {getProposal: getProposal ?? (async () => RESPONSE)}} as unknown as ProposalDeps,
        data: page.data,
        wallet,
        nowMs: NOW,
        mine: page.mine,
        refresh: async () => { setPage(after); return "ok"; },
        fingerprint: () => "same",
        lookupTx: async () => "notfound",
    });
    const opener = (dialog: ProposalDialog, id: string) => (
        <button type="button" data-testid={id} onClick={() => actions.open(dialog)}>{id}</button>
    );
    return (
        <>
            {opener({kind: "vote", option: "YES"}, "open-vote")}
            {opener({kind: "vote-settle"}, "open-vote-settle")}
            {opener({kind: "settle"}, "open-settle")}
            {opener({kind: "cancel"}, "open-cancel")}
            {opener({kind: "cleanup"}, "open-cleanup")}
            <button type="button" data-testid="page-moves" onClick={() => setPage(after)}>the page is read again</button>
            <StateArea actions={actions} model={page.data.model} nowMs={NOW} formatCoin={(c) => `${c.amount} ${c.denom}`} />
            <ProposalDialogs actions={actions} model={page.data.model} effects={[]} mine={page.mine} formatWeight={(a) => `${a} votes`} formatCoin={(c) => `${c.amount} ${c.denom}`} nowMs={NOW} />
        </>
    );
}

function renderDialogs(before: ProposalPageData, after: ProposalPageData, over: {wallet?: string; mineBefore?: AsyncValue<MyVote>; mineAfter?: AsyncValue<MyVote>; getProposal?: () => Promise<unknown>} = {}) {
    return render(
        <ChakraProvider value={defaultSystem}>
            <Harness
                before={{data: before, mine: over.mineBefore ?? mineOf(null)}}
                after={{data: after, mine: over.mineAfter ?? over.mineBefore ?? mineOf(null)}}
                wallet={over.wallet ?? ME}
                getProposal={over.getProposal}
            />
        </ChakraProvider>,
    );
}

const confirmed = () => { txMock.mockImplementation(async (_msgs, o) => { o.onBroadcast("H1"); o.onSuccess({height: 5, txhash: "H1", code: 0}); return true; }); };

/** A wallet that stays open until `finish`, which puts the transaction on chain. */
const signing = () => {
    let land = () => {};
    txMock.mockImplementation((_msgs, o) => new Promise<boolean>((resolve) => {
        land = () => { o.onBroadcast("H1"); o.onSuccess({height: 5, txhash: "H1", code: 0}); resolve(true); };
    }));
    return {finish: () => land()};
};

/** The dialog's title and the line under it. */
const titleOf = (kind: string) => {
    const heading = within(screen.getByTestId(`dialog-${kind}`)).getByRole("heading");
    return {title: heading.textContent ?? "", sub: heading.nextElementSibling?.textContent ?? ""};
};

/**
 * Confirms an open dialog: its head stays the same while the wallet is open and the page is read again behind it, and
 * once the transaction is on chain the dialog closes with no result card.
 */
const confirmAndClose = async (kind: string, confirmId: string, wallet: {finish: () => void}) => {
    const head = titleOf(kind);
    await userEvent.click(screen.getByTestId(confirmId));
    expect(screen.getByTestId("action-progress-panel")).toHaveTextContent("Confirm in your wallet");
    fireEvent.click(screen.getByTestId("page-moves"));
    expect(titleOf(kind)).toEqual(head);
    wallet.finish();
    await waitFor(() => expect(screen.queryByTestId(`dialog-${kind}`)).not.toBeInTheDocument());
    expect(screen.queryByTestId("action-sent")).not.toBeInTheDocument();
};

beforeEach(() => {
    txMock.mockReset();
});

describe("the dialog keeps the title it opened with, and closes once its transaction succeeded", () => {
    it("a first vote stays 'Vote on this proposal' after the ballot is read back, not 'Change your vote'", async () => {
        const wallet = signing();
        renderDialogs(voting, voting, {mineBefore: mineOf(null), mineAfter: mineOf(ballot("YES"))});
        await userEvent.click(screen.getByTestId("open-vote"));
        expect(titleOf("vote")).toEqual({title: "Vote on this proposal", sub: "#7 · Fund the festival"});
        await confirmAndClose("vote", "vote-confirm", wallet);
    });

    it("a revote stays 'Change your vote'", async () => {
        const wallet = signing();
        renderDialogs(voting, voting, {mineBefore: mineOf(ballot("YES")), mineAfter: mineOf(ballot("NO"))});
        await userEvent.click(screen.getByTestId("open-vote"));
        expect(titleOf("vote").title).toBe("Change your vote");
        await userEvent.click(screen.getByTestId("dialog-option-no"));
        await confirmAndClose("vote", "vote-confirm", wallet);
    });

    it("vote and settle stays 'Vote yes and settle now?' while it executes", async () => {
        const wallet = signing();
        renderDialogs(expedited, executed, {mineBefore: mineOf(null, "11"), mineAfter: mineOf(ballot("YES"), "11")});
        await userEvent.click(screen.getByTestId("open-vote-settle"));
        expect(titleOf("vote-settle")).toEqual({title: "Vote yes and settle now?", sub: "#7 · Fund the festival"});
        await confirmAndClose("vote-settle", "vote-and-settle-confirm", wallet);
    });

    it("'Only vote yes' turns the vote-and-settle dialog into the vote's as soon as it is sent, and it stays so", async () => {
        const wallet = signing();
        renderDialogs(expedited, expedited, {mineBefore: mineOf(null, "11"), mineAfter: mineOf(ballot("YES"), "11")});
        await userEvent.click(screen.getByTestId("open-vote-settle"));
        expect(titleOf("vote-settle").title).toBe("Vote yes and settle now?");
        await userEvent.click(screen.getByTestId("vote-only-yes"));
        // sent, the wallet still open: the title already names the vote
        expect(titleOf("vote-settle")).toEqual({title: "Vote on this proposal", sub: "#7 · Fund the festival"});
        expect(txMock.mock.calls[0][0].map((m: {typeUrl: string}) => m.typeUrl)).toEqual(["/bze.dao.MsgVote"]);
        fireEvent.click(screen.getByTestId("page-moves"));
        expect(titleOf("vote-settle").title).toBe("Vote on this proposal");
        wallet.finish();
        await waitFor(() => expect(screen.queryByTestId("dialog-vote-settle")).not.toBeInTheDocument());
        expect(screen.queryByTestId("action-sent")).not.toBeInTheDocument();
    });

    it("a settle that runs its actions stays 'Settle proposal #7'", async () => {
        const wallet = signing();
        renderDialogs(ended, executed);
        await userEvent.click(screen.getByTestId("open-settle"));
        expect(titleOf("settle")).toEqual({title: "Settle proposal #7", sub: "Fund the festival · voting ended"});
        await confirmAndClose("settle", "settle-confirm", wallet);
    });

    it("a settle stays 'Settle proposal #7 · voting ended' when its actions fail, not the retry's title", async () => {
        confirmed();
        renderDialogs(ended, failed);
        await userEvent.click(screen.getByTestId("open-settle"));
        expect(titleOf("settle")).toEqual({title: "Settle proposal #7", sub: "Fund the festival · voting ended"});
        await userEvent.click(screen.getByTestId("settle-confirm"));
        await waitFor(() => expect(screen.getByTestId("action-sent")).toHaveTextContent("Settled: it passed, but its actions failed."));
        expect(titleOf("settle")).toEqual({title: "Settle proposal #7", sub: "Fund the festival · voting ended"});
        // closed, the page keeps telling it
        await userEvent.click(screen.getByRole("button", {name: "Close"}));
        await waitFor(() => expect(screen.queryByTestId("dialog-settle")).not.toBeInTheDocument());
        expect(within(screen.getByTestId("state-area")).getByTestId("action-sent")).toHaveTextContent("The actions failed");
    });

    it("a vote and settle whose actions fail keeps its title and says so, then stays on the page", async () => {
        confirmed();
        renderDialogs(expedited, failed, {mineBefore: mineOf(null, "11"), mineAfter: mineOf(ballot("YES"), "11")});
        await userEvent.click(screen.getByTestId("open-vote-settle"));
        await userEvent.click(screen.getByTestId("vote-and-settle-confirm"));
        await waitFor(() => expect(within(screen.getByTestId("dialog-vote-settle")).getByTestId("action-sent")).toHaveTextContent("Vote recorded. Settled: it passed, but its actions failed."));
        expect(titleOf("vote-settle").title).toBe("Vote yes and settle now?");
        await userEvent.click(screen.getByRole("button", {name: "Close"}));
        await waitFor(() => expect(screen.queryByTestId("dialog-vote-settle")).not.toBeInTheDocument());
        expect(within(screen.getByTestId("state-area")).getByTestId("action-sent")).toHaveAttribute("data-kind", "execution-failed");
    });

    it("a retry that runs stays 'Retry the actions of #7', not a settle's title", async () => {
        const wallet = signing();
        renderDialogs(failed, executed);
        await userEvent.click(screen.getByTestId("open-settle"));
        expect(titleOf("settle")).toEqual({title: "Retry the actions of #7", sub: "Fund the festival"});
        await confirmAndClose("settle", "settle-confirm", wallet);
    });

    it("mark expired stays 'Mark #7 expired'", async () => {
        const wallet = signing();
        renderDialogs(pastWindow, withStatus("EXPIRED"));
        await userEvent.click(screen.getByTestId("open-settle"));
        expect(titleOf("settle")).toEqual({title: "Mark #7 expired", sub: "Fund the festival"});
        await confirmAndClose("settle", "settle-confirm", wallet);
    });

    it("a cancel stays 'Cancel your proposal?'", async () => {
        const wallet = signing();
        renderDialogs(voting, dataOf({...RESPONSE, proposal: {...PROPOSAL, status: "CANCELLED"}}), {wallet: "bze1proposer", mineBefore: mineOf(null, "0")});
        await userEvent.click(screen.getByTestId("open-cancel"));
        expect(titleOf("cancel")).toEqual({title: "Cancel your proposal?", sub: "#7 · Fund the festival"});
        await confirmAndClose("cancel", "cancel-confirm-button", wallet);
    });

    it("a clean-up keeps its subtitle with the status it opened with, and its progress between two batches", async () => {
        const wallet = signing();
        const reads = [{}, null];
        // the page reads back something else meanwhile: the subtitle must not follow it
        renderDialogs(rejected, dataOf({...RESPONSE, proposal: {...PROPOSAL, status: "EXPIRED"}}), {getProposal: async () => reads.shift()});
        await userEvent.click(screen.getByTestId("open-cleanup"));
        expect(titleOf("cleanup")).toEqual({title: "Clean up #7", sub: "Finished · rejected"});
        await userEvent.click(screen.getByTestId("cleanup-confirm"));
        fireEvent.click(screen.getByTestId("page-moves"));
        wallet.finish();
        await waitFor(() => expect(screen.getByTestId("action-progress")).toHaveTextContent("1 batch done. Confirm each batch in your wallet."));
        await waitFor(() => expect(txMock).toHaveBeenCalledTimes(2));
        expect(titleOf("cleanup")).toEqual({title: "Clean up #7", sub: "Finished · rejected"});
        wallet.finish();
        await waitFor(() => expect(screen.queryByTestId("dialog-cleanup")).not.toBeInTheDocument());
        expect(screen.queryByTestId("action-sent")).not.toBeInTheDocument();
    });

    it("the next dialog gets its own title: nothing is carried over from the last one", async () => {
        confirmed();
        renderDialogs(ended, failed);
        await userEvent.click(screen.getByTestId("open-settle"));
        await userEvent.click(screen.getByTestId("settle-confirm"));
        await waitFor(() => expect(screen.getByTestId("action-sent")).toBeInTheDocument());
        await userEvent.click(screen.getByRole("button", {name: "Close"}));
        await waitFor(() => expect(screen.queryByTestId("dialog-settle")).not.toBeInTheDocument());
        // the proposal failed meanwhile: opened again, it is the retry's dialog
        await userEvent.click(screen.getByTestId("open-settle"));
        expect(titleOf("settle")).toEqual({title: "Retry the actions of #7", sub: "Fund the festival"});
    });
});

describe("the dialogs' transactions keep every ui-kit toast, the success one included", () => {
    const cases: {name: string; data: ProposalPageData; open: string; confirm: string; wallet?: string; mine?: AsyncValue<MyVote>}[] = [
        {name: "vote", data: voting, open: "open-vote", confirm: "vote-confirm"},
        {name: "vote and settle", data: expedited, open: "open-vote-settle", confirm: "vote-and-settle-confirm", mine: mineOf(null, "11")},
        {name: "settle", data: ended, open: "open-settle", confirm: "settle-confirm"},
        {name: "retry", data: failed, open: "open-settle", confirm: "settle-confirm"},
        {name: "cancel", data: voting, open: "open-cancel", confirm: "cancel-confirm-button", wallet: "bze1proposer", mine: mineOf(null, "0")},
    ];
    for (const c of cases) {
        it(`${c.name} leaves the success toast on, with the DAO sign options`, async () => {
            txMock.mockResolvedValue(false);
            renderDialogs(c.data, c.data, {wallet: c.wallet, mineBefore: c.mine});
            await userEvent.click(screen.getByTestId(c.open));
            await userEvent.click(screen.getByTestId(c.confirm));
            await waitFor(() => expect(txMock).toHaveBeenCalledTimes(1));
            const options = txMock.mock.calls[0][1];
            expect(options).toMatchObject({useDirectSign: true, abortOnSimulationError: true});
            expect(options).not.toHaveProperty("successToast");
            expect(options).not.toHaveProperty("toasts", false);
        });
    }

    it("a clean-up batch too", async () => {
        txMock.mockResolvedValue(false);
        renderDialogs(rejected, rejected);
        await userEvent.click(screen.getByTestId("open-cleanup"));
        await userEvent.click(screen.getByTestId("cleanup-confirm"));
        await waitFor(() => expect(txMock).toHaveBeenCalled());
        expect(txMock.mock.calls[0][1]).not.toHaveProperty("successToast");
    });
});
