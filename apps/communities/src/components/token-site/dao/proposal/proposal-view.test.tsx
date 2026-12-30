import type {ReactNode} from "react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {act, render, screen, waitFor, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {WalletState} from "@interchain-kit/core";
import BigNumber from "bignumber.js";
import {type Asset, type DaoProposal, DEFAULT_DENOM_BRANDING, PROPOSAL_POLL_MS, type TokenDao} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {ALPHA, ALPHA_ASSET, CREW, daoReads, daoWrapper, type DaoWorld, inHours, proposal, ROOT, STRANGER, WALLET} from "@/test-support/dao";

interface TxOptions {
    onBroadcast: (hash: string) => void;
    onSuccess: (response: object) => void;
    onFailure: (error: string, details: object) => void;
}

const tx = vi.fn<(msgs: { typeUrl: string; value: object }[], options: TxOptions) => Promise<boolean>>();
const toast = {clickableSuccess: vi.fn(), success: vi.fn(), error: vi.fn()};
let balance = 1000;
const refreshAssetsAfterTx = vi.fn(async () => {});
const getDenomBranding = vi.fn<(denom: string) => Promise<null>>(async () => null);
const getDenomConfigInfo = vi.fn<(denom: string, options?: object) => Promise<object>>(async () => ({status: "ok"}));
vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useAssets: () => ({
        getAsset: (denom: string) => ({denom, decimals: 6, logo: ""}),
        denomTicker: (denom: string) => (denom === "ubze" ? "BZE" : "ALPHA"),
    }),
    useAssetsContext: () => ({refreshAssetsAfterTx}),
    getDenomBranding: (denom: string) => getDenomBranding(denom),
    getDenomConfigInfo: (denom: string, options?: object) => getDenomConfigInfo(denom, options),
    useAssetsValue: () => ({denomUsdValue: () => new BigNumber(0)}),
    useSDKTx: () => ({tx, progressTrack: ""}),
    useToast: () => ({toast}),
    useTxFeeDenom: () => ({denom: "ubze", nativeDenom: "ubze", isNative: true, isLoading: false}),
    useBalance: (denom: string) => ({balance: {denom, amount: new BigNumber(balance)}, isLoading: false, hasAmount: () => true}),
}));

const connect = vi.fn();
let wallet: string | undefined;
vi.mock("@interchain-kit/react", () => ({
    useChain: () => ({status: wallet ? WalletState.Connected : WalletState.Disconnected, address: wallet ?? "", connect}),
}));

let query: Record<string, string> = {};
vi.mock("next/navigation", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/navigation")>()),
    useSearchParams: () => new URLSearchParams({denom: ALPHA, ...query}),
}));

vi.mock("@/components/ui/color-mode", () => ({
    useColorMode: () => ({colorMode: "dark", setColorMode: vi.fn(), toggleColorMode: vi.fn()}),
}));

// The frame has its own tests; the dialogs need its theme.
vi.mock("../../activity/inner-site", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../activity/inner-site")>()),
    InnerSite: ({children}: { children: (asset: Asset) => ReactNode }) => (
        <TokenSiteTheme kit={DEFAULT_DENOM_BRANDING}>{children(ALPHA_ASSET)}</TokenSiteTheme>
    ),
}));
let tokenDao: TokenDao;
vi.mock("@/hooks/token-site/useTokenDao", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/token-site/useTokenDao")>()),
    useTokenDao: () => ({tokenDao, isLoading: false, reload: vi.fn()}),
}));

import {TokenSiteTheme} from "../../kit";
import {DaoPage} from "../dao-page";

forbidNetwork();

const path = (extra: Record<string, string> = {}) => `/token/dao?${new URLSearchParams({denom: ALPHA, ...extra})}`;
const card = (name: string) => screen.getByRole("region", {name});
const PAY = {"@type": "/cosmos.bank.v1beta1.MsgSend", from_address: ROOT.address, to_address: "bze1payeepayeepayee", amount: [{denom: "ubze", amount: "500000000"}]};
/** Rules a yes of 2 members in 3 meets. */
const HALF = {...CREW.config, expedite_quorum: "0.500000000000000000", expedite_threshold: "0.500000000000000000"};
const POWER = {[ROOT.id]: "2500000000"};

/** The page of proposal #20, changed by `over`, in a world changed by `world`. */
async function renderProposal(over: Partial<DaoProposal> = {}, world: Partial<DaoWorld> = {}, search: Record<string, string> = {}) {
    query = {proposal: "20", ...search};
    const item = proposal({msgs: [PAY], ...over});
    const {unmount} = render(<DaoPage/>, {wrapper: daoWrapper(daoReads({proposals: {[item.dao_id]: [item]}, ...world}))});
    await screen.findByRole("heading", {level: 1, name: item.title});
    return {item, unmount};
}

/** The chain takes the transaction; `then` is what it changes. */
const land = (then: () => void = () => {}) => tx.mockImplementation(async (_msgs, options) => {
    options.onBroadcast("AB12");
    then();
    options.onSuccess({height: 5, txhash: "AB12", code: 0});
    return true;
});
const sentTypes = () => tx.mock.calls.map(([msgs]) => msgs.map((msg) => msg.typeUrl.split(".").pop()));

beforeEach(() => {
    wallet = undefined;
    tokenDao = {status: "qualifies", dao: ROOT};
    balance = 1000;
    connect.mockReset();
    tx.mockReset();
    Object.values(toast).forEach((fn) => fn.mockReset());
    [refreshAssetsAfterTx, getDenomBranding, getDenomConfigInfo].forEach((fn) => fn.mockClear());
});

describe("a proposal on the token's site", () => {
    it("shows what it does, how the vote stands and when it ends", async () => {
        await renderProposal({summary: "Plan: https://alpha.example"});

        const hero = card("Sell some ALPHA");
        expect(hero).toHaveTextContent("Proposal #20VotingExpedited");
        expect(hero).toHaveTextContent("Ends in 14 hours");
        expect(within(hero).getByRole("link", {name: "AlphaTeam Council · proposals"})).toHaveAttribute("href", path({tab: "proposals"}));
        expect(within(hero).getByTitle(WALLET)).toHaveAttribute("href", `/token/holder?${new URLSearchParams({denom: ALPHA, address: WALLET})}`);

        const action = within(card("What it does if it passes")).getByTestId("proposal-action");
        expect(action).toHaveTextContent("Pay 500 BZE");
        expect(within(action).getByTitle(PAY.to_address)).toHaveAttribute("href", expect.stringContaining("/token/holder?"));
        expect(within(card("Summary")).getByRole("link", {name: "https://alpha.example"})).toHaveAttribute("rel", "noopener noreferrer nofollow");

        const tally = card("Tally");
        expect(tally).toHaveTextContent("6,000 of 12,500 ALPHA voted");
        expect(screen.getByTestId("tally-yes")).toHaveTextContent("Yes5,000 ALPHA · 83.3%");
        expect(screen.getByTestId("rule-quorum")).toHaveTextContent("At least 33.4%48%Met");
        expect(screen.getByTestId("rule-threshold")).toHaveTextContent("More than 50% of yes + no83.3%Met");
        expect(screen.getByTestId("tally-verdict")).toHaveTextContent("If voting ended now, it would pass.");
        await userEvent.click(within(tally).getByRole("button", {name: "To settle early: not yet"}));
        expect(screen.getByTestId("rule-expedite-yes")).toHaveTextContent("Not yet");

        expect(card("Timeline")).toHaveTextContent("Submitted");
        expect(card("Timeline")).toHaveTextContent("Voting ends");
        expect(card("Deposit and cost")).toHaveTextContent("None: proposals in this DAO are free.");
        expect(screen.queryByTestId("next-step")).not.toBeInTheDocument();
    });

    it("keeps a message it has no words for readable as it is", async () => {
        await renderProposal({msgs: [{"@type": "/bze.tradebin.MsgCreateOrder", price: "7"}]});

        await userEvent.click(within(card("What it does if it passes")).getByRole("button", {name: "Raw message"}));
        expect(screen.getByTestId("action-raw")).toHaveTextContent('"price": "7"');
    });

    it("lists who voted, by option", async () => {
        const votes = vi.fn(async (_id: string, {option}: { option: string | null }) => ({
            items: option === "no" ? [] : [{voter: WALLET, voter_label: null, option: "YES", weight: "5000000000", effective_weight: "4000000000", height: 1, tx_hash: "A", time: null}],
            next_cursor: null, weight_denom: null, total: option === "no" ? 0 : 1, option_counts: {yes: 1, no: 0, abstain: 0},
        }) as never);
        await renderProposal({}, {proposalScan: {votes}});

        const row = await screen.findByTestId("vote-row");
        expect(row).toHaveTextContent("Yes4,000 ALPHACast with 5,000 ALPHA");
        await userEvent.click(within(card("Votes")).getByRole("button", {name: "No 0"}));
        expect(await screen.findByText("Nobody voted no")).toBeInTheDocument();
    });

    it("never says there are no votes when they can't be read", async () => {
        const down = async (): Promise<never> => { throw new Error("down"); };
        await renderProposal({}, {proposalScan: {votes: down}});

        expect(await screen.findByText("Couldn't load the votes.")).toBeInTheDocument();
        expect(screen.queryByText("No votes yet")).not.toBeInTheDocument();
    });

    it.each([["another DAO's", "30"], ["no proposal's", "999"], ["no", "abc"]])("refuses %s number", async (_, id) => {
        query = {proposal: id};
        render(<DaoPage/>, {wrapper: daoWrapper(daoReads({proposals: {[STRANGER.id]: [proposal({id: "30", dao_id: STRANGER.id, title: "Not ours"})]}}))});

        expect(await screen.findByRole("heading", {level: 1, name: "This is not a proposal of AlphaTeam Council"})).toBeInTheDocument();
        expect(screen.queryByText("Not ours")).not.toBeInTheDocument();
    });

    it("offers a retry when the proposal can't be read", async () => {
        query = {proposal: "20"};
        const getProposal = vi.fn(async (): Promise<never> => { throw new Error("down"); });
        render(<DaoPage/>, {wrapper: daoWrapper(daoReads({proposalChain: {getProposal}}))});

        expect(await screen.findByText("Couldn't load this proposal.")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", {name: "Retry"}));
        await waitFor(() => expect(getProposal).toHaveBeenCalledTimes(2));
    });

    it("counts a member list's votes, on a SubDAO's page", async () => {
        wallet = WALLET;
        await renderProposal(
            {dao_id: CREW.id, pinned_electorate: null, pinned_denominator: "3", yes: "0", no: "1"},
            {power: {[CREW.id]: "1"}},
            {dao: CREW.id},
        );

        expect(card("Tally")).toHaveTextContent("1 of 3 voted");
        await waitFor(() => expect(card("Your vote")).toHaveTextContent("Your vote counts for 1 vote"));
        expect(screen.getByRole("link", {name: "Alpha Dev Crew · proposals"})).toHaveAttribute("href", path({dao: CREW.id, tab: "proposals"}));
    });
});

describe("the wallet's vote", () => {
    it("asks to connect first", async () => {
        await renderProposal();

        await userEvent.click(within(card("Your vote")).getByRole("button", {name: "Connect to vote"}));
        expect(connect).toHaveBeenCalledTimes(1);
    });

    it("sends one vote with the option picked, then shows it and reads the DAO again", async () => {
        wallet = WALLET;
        const ballots: DaoWorld["ballots"] = {};
        const getOpenProposals = vi.fn(async () => [proposal()]);
        land(() => { ballots["20"] = "NO"; });
        await renderProposal({}, {power: POWER, ballots, chain: {getOpenProposals}});

        await userEvent.click(await screen.findByTestId("vote-option-no"));
        const dialog = screen.getByRole("dialog", {name: "Vote on this proposal"});
        expect(dialog).toHaveTextContent("#20 · Sell some ALPHA");
        expect(dialog).toHaveTextContent("Your vote counts for 2,500 ALPHA");
        expect(dialog).toHaveTextContent("You can change your vote until voting ends.");
        expect(within(dialog).getByRole("radio", {name: /^No/})).toBeChecked();
        const reads = getOpenProposals.mock.calls.length;
        await userEvent.click(within(dialog).getByRole("button", {name: "Vote no"}));

        await waitFor(() => expect(card("Your vote")).toHaveTextContent("Voted no"));
        expect(sentTypes()).toEqual([["MsgVote"]]);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        await waitFor(() => expect(getOpenProposals.mock.calls.length).toBeGreaterThan(reads));
    });

    it("changes a vote to another option only", async () => {
        wallet = WALLET;
        await renderProposal({}, {power: POWER, ballots: {20: "YES"}});

        await userEvent.click(await screen.findByRole("button", {name: "Change vote"}));
        const dialog = screen.getByRole("dialog", {name: "Change your vote"});
        expect(within(dialog).getByRole("radio", {name: /^Yes/})).toBeDisabled();
        expect(within(dialog).getByRole("radio", {name: /^No/})).toBeChecked();
        expect(within(dialog).getByRole("button", {name: "Change to No"})).toBeEnabled();
        expect(dialog).not.toHaveTextContent("You can change your vote");
    });

    it("says why a wallet without a stake at the start can't vote", async () => {
        wallet = WALLET;
        await renderProposal({proposer: "bze1someoneelse"});

        await waitFor(() => expect(card("Your vote")).toHaveTextContent("Can't voteYou had no ALPHA staked when it started."));
        expect(within(card("Your vote")).getByRole("link", {name: "Stake ALPHA"})).toHaveAttribute("href", expect.stringMatching(/#stake$/));
        expect(screen.queryByTestId("cancel-button")).not.toBeInTheDocument();
    });

    it("offers no vote to a wallet that can't pay the fee", async () => {
        wallet = WALLET;
        balance = 0;
        await renderProposal({}, {power: POWER});

        await waitFor(() => expect(card("Your vote")).toHaveTextContent("No BZE for fees"));
        expect(screen.queryByTestId("vote-option-yes")).not.toBeInTheDocument();
    });

    it("keeps the choice open when the wallet declines", async () => {
        wallet = WALLET;
        tx.mockImplementation(async (_msgs, options) => {
            options.onFailure("Request rejected", {stage: "sign"});
            return false;
        });
        await renderProposal({}, {power: POWER});
        await userEvent.click(await screen.findByTestId("vote-option-yes"));
        await userEvent.click(screen.getByTestId("vote-confirm"));

        expect(await screen.findByTestId("action-error")).toHaveTextContent("Not sentRequest rejected");
        await userEvent.click(screen.getByRole("button", {name: "Close"}));
        expect(screen.getByTestId("vote-option-yes")).toBeEnabled();
    });

    it("votes and settles at once when the wallet's yes passes it", async () => {
        wallet = WALLET;
        land();
        await renderProposal(
            {dao_id: CREW.id, pinned_electorate: null, pinned_config: HALF, pinned_denominator: "3", yes: "1", no: "0", msgs: [{...PAY, from_address: CREW.address}]},
            {power: {[CREW.id]: "1"}},
            {dao: CREW.id},
        );

        await userEvent.click(await screen.findByRole("button", {name: "Vote yes and settle now"}));
        const dialog = screen.getByRole("dialog", {name: "Vote yes and settle"});
        expect(dialog).toHaveTextContent("With your yes: 2 of 3 members");
        expect(within(dialog).getByTestId("vote-and-settle-effect")).toHaveTextContent(/^Pays 500 BZE to bze1.* right away\.$/);
        expect(within(dialog).getByText("500 BZE").tagName).toBe("STRONG");
        await userEvent.click(within(dialog).getByTestId("vote-and-settle-confirm"));
        await waitFor(() => expect(sentTypes()).toEqual([["MsgVote", "MsgSettleProposal"]]));
    });

    it("lists everyone a proposal with several actions pays before the wallet signs them", async () => {
        wallet = WALLET;
        const pay = (to_address: string, amount: string) => ({...PAY, from_address: CREW.address, to_address, amount: [{denom: "ubze", amount}]});
        await renderProposal(
            {
                dao_id: CREW.id, pinned_electorate: null, pinned_config: HALF, pinned_denominator: "3", yes: "1", no: "0",
                msgs: [pay("bze1firstfirstfirstfirst", "200000000"), pay("bze1secondsecondsecond", "300000000")],
            },
            {power: {[CREW.id]: "1"}},
            {dao: CREW.id},
        );

        await userEvent.click(await screen.findByRole("button", {name: "Vote yes and settle now"}));
        const items = within(screen.getByTestId("vote-and-settle-effect")).getAllByRole("listitem").map((item) => item.textContent);
        expect(items).toEqual([expect.stringMatching(/^Pay 200 BZE to bze1.*irst$/), expect.stringMatching(/^Pay 300 BZE to bze1.*cond$/)]);
    });
});

describe("what comes after the vote", () => {
    it("lets anyone settle a proposal whose voting ended", async () => {
        wallet = WALLET;
        land();
        await renderProposal({voting_end: inHours(-1)});

        expect(screen.getByTestId("next-step")).toHaveTextContent("Ready to settleIt will pass48% turnout, 83.3% yes. Anyone can settle it.");
        await userEvent.click(screen.getByTestId("settle-button"));
        const dialog = screen.getByRole("dialog", {name: "Settle this proposal"});
        expect(within(dialog).getByTestId("settle-outcome")).toHaveTextContent("It passes: 48% turnout, 83.3% yes.");
        expect(dialog).toHaveTextContent("Runs 1 action now. Anyone can settle.");
        await userEvent.click(within(dialog).getByRole("button", {name: "Settle and run"}));
        await waitFor(() => expect(sentTypes()).toEqual([["MsgSettleProposal"]]));
    });

    const brandKitOf = (denom: string) => ({"@type": "/bze.tokenfactory.MsgSetDenomBranding", creator: ROOT.address, denom, branding: null});

    it("reads the token itself again once a proposal that changes it ran", async () => {
        wallet = WALLET;
        const {item} = await renderProposal({voting_end: inHours(-1), msgs: [brandKitOf(ALPHA)]});
        land(() => { item.status = "EXECUTED"; });
        await userEvent.click(screen.getByTestId("settle-button"));
        expect(refreshAssetsAfterTx).not.toHaveBeenCalled();
        await userEvent.click(screen.getByTestId("settle-confirm"));

        await waitFor(() => expect(refreshAssetsAfterTx).toHaveBeenCalledWith(ALPHA));
        expect(refreshAssetsAfterTx).toHaveBeenCalledTimes(1);
        expect(getDenomBranding).toHaveBeenCalledWith(ALPHA);
        expect(getDenomConfigInfo).toHaveBeenCalledWith(ALPHA, {fresh: true});
    });

    it.each([
        ["its actions failed", [brandKitOf(ALPHA)], "EXECUTION_FAILED"],
        ["it changed another token", [brandKitOf("factory/bze1rootdao/uother")], "EXECUTED"],
        ["it only paid someone", [PAY], "EXECUTED"],
    ] satisfies [string, DaoProposal["msgs"], DaoProposal["status"]][])("leaves the token alone when %s", async (_, msgs, status) => {
        wallet = WALLET;
        const {item} = await renderProposal({voting_end: inHours(-1), msgs});
        land(() => { item.status = status; });
        await userEvent.click(screen.getByTestId("settle-button"));
        await userEvent.click(screen.getByTestId("settle-confirm"));

        // Read again and told: a plain success closes the dialog, a failure is explained in it.
        if (status === "EXECUTED") await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        else expect(await screen.findByTestId("action-sent")).toHaveTextContent("The actions failed");
        expect(refreshAssetsAfterTx).not.toHaveBeenCalled();
    });

    describe("when a poll is the first to see it ran", () => {
        let ticks: (() => void)[] = [];
        beforeEach(() => {
            ticks = [];
            const start = globalThis.setInterval;
            vi.spyOn(globalThis, "setInterval").mockImplementation(((tick: () => void, ms?: number) => {
                if (ms === PROPOSAL_POLL_MS) ticks.push(tick);
                return start(tick, ms);
            }) as typeof setInterval);
        });
        afterEach(() => vi.mocked(globalThis.setInterval).mockRestore());

        /** What the page does every minute, now. */
        const poll = () => act(async () => [...ticks].forEach((tick) => tick()));
        const ran = () => expect(card("Sell some ALPHA")).toHaveTextContent("Passed · executed");

        it("reads the token again once after someone else settled it", async () => {
            const {item} = await renderProposal({voting_end: inHours(-1), msgs: [brandKitOf(ALPHA)]});
            await poll();
            expect(refreshAssetsAfterTx).not.toHaveBeenCalled();

            item.status = "EXECUTED";
            await poll();
            await waitFor(ran);
            await waitFor(() => expect(refreshAssetsAfterTx).toHaveBeenCalledTimes(1));
            await poll();
            await poll();
            expect(refreshAssetsAfterTx).toHaveBeenCalledTimes(1);
        });

        it("reads the token again once when the node was behind after the wallet's own settle", async () => {
            wallet = WALLET;
            land();
            const {item} = await renderProposal({voting_end: inHours(-1), msgs: [brandKitOf(ALPHA)]});
            await userEvent.click(screen.getByTestId("settle-button"));
            await userEvent.click(screen.getByTestId("settle-confirm"));
            await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
            expect(refreshAssetsAfterTx).not.toHaveBeenCalled();

            item.status = "EXECUTED";
            await poll();
            await waitFor(ran);
            await waitFor(() => expect(refreshAssetsAfterTx).toHaveBeenCalledTimes(1));
        });
    });

    it("leaves the token alone when the proposal had already run", async () => {
        await renderProposal({status: "EXECUTED", voting_end: inHours(-2), msgs: [brandKitOf(ALPHA)]});

        expect(card("Sell some ALPHA")).toHaveTextContent("Passed · executed");
        expect(refreshAssetsAfterTx).not.toHaveBeenCalled();
    });

    it("leaves the token alone after a vote", async () => {
        wallet = WALLET;
        const ballots: DaoWorld["ballots"] = {};
        land(() => { ballots["20"] = "NO"; });
        await renderProposal({msgs: [brandKitOf(ALPHA)]}, {power: POWER, ballots});
        await userEvent.click(await screen.findByTestId("vote-option-no"));
        await userEvent.click(screen.getByTestId("vote-confirm"));

        await waitFor(() => expect(card("Your vote")).toHaveTextContent("Voted no"));
        expect(refreshAssetsAfterTx).not.toHaveBeenCalled();
    });

    it("stays on screen when settling it took the DAO away from the token, for this visit only", async () => {
        wallet = WALLET;
        const {item, unmount} = await renderProposal({
            voting_end: inHours(-1), msgs: [{"@type": "/bze.tokenfactory.MsgChangeAdmin", creator: ROOT.address, denom: ALPHA, new_admin: "bze1newadminnewadmin"}],
        });
        land(() => {
            item.status = "EXECUTED";
            tokenDao = {status: "none", reason: "not-a-dao"};
        });
        expect(screen.queryByTestId("dao-left")).not.toBeInTheDocument();
        await userEvent.click(screen.getByTestId("settle-button"));
        await userEvent.click(screen.getByTestId("settle-confirm"));

        expect(await screen.findByTestId("dao-left")).toHaveTextContent("AlphaTeam Council is no longer ALPHA's DAO.");
        await waitFor(() => expect(card("Sell some ALPHA")).toHaveTextContent("Passed · executed"));
        expect(within(card("Sell some ALPHA")).getByRole("link", {name: "AlphaTeam"})).toHaveAttribute("href", expect.stringMatching(/^\/token\?/));

        unmount();
        render(<DaoPage/>, {wrapper: daoWrapper(daoReads({proposals: {[item.dao_id]: [item]}}))});
        expect(await screen.findByRole("heading", {level: 1, name: "ALPHA has no DAO"})).toBeInTheDocument();
    });

    it("stays on screen, with its transaction, while nobody knows whether that landed", async () => {
        wallet = WALLET;
        await renderProposal({voting_end: inHours(-1)});
        tx.mockImplementation(async (_msgs, options) => {
            options.onBroadcast("AB12");
            tokenDao = {status: "none", reason: "not-a-dao"};
            options.onFailure("No answer in time", {stage: "timeout", txHash: "AB12"});
            return false;
        });
        await userEvent.click(screen.getByTestId("settle-button"));
        await userEvent.click(screen.getByTestId("settle-confirm"));

        const panel = await screen.findByTestId("action-unconfirmed");
        expect(within(panel).getByRole("link", {name: "See the transaction"})).toHaveAttribute("href", expect.stringContaining("AB12"));
        expect(screen.getByTestId("dao-left")).toBeInTheDocument();
    });

    it("stays on screen when settling it let the SubDAO go", async () => {
        wallet = WALLET;
        let path = [CREW.address, ROOT.address];
        const getController = async () => ({controller: path[path.length - 1], end_reason: "SELF_OWNED", path}) as never;
        land(() => { path = [CREW.address]; });
        await renderProposal(
            {dao_id: CREW.id, voting_end: inHours(-1), pinned_electorate: null, pinned_denominator: "3", yes: "2", no: "0", msgs: []},
            {chain: {getController}},
            {dao: CREW.id},
        );
        await userEvent.click(screen.getByTestId("settle-button"));
        await userEvent.click(screen.getByTestId("settle-confirm"));

        expect(await screen.findByTestId("dao-left")).toHaveTextContent("Alpha Dev Crew is no longer one of ALPHA's DAOs.");
        expect(card("Sell some ALPHA")).toBeInTheDocument();
    });

    it("says no more than when it was settled once its actions ran", async () => {
        wallet = WALLET;
        await renderProposal({status: "EXECUTED", voting_end: inHours(-2000), submit_time: inHours(-2100)});

        expect(await screen.findByTestId("cleanup-button")).toBeInTheDocument();
        expect(screen.getByTestId("next-step")).toHaveTextContent(/^Passed · executedDone.*\.Clean up$/);
    });

    it("needs a wallet to settle", async () => {
        await renderProposal({voting_end: inHours(-1)});

        expect(screen.getByTestId("settle-button")).toBeDisabled();
        expect(screen.getByTestId("settle-blocked")).toHaveTextContent("Connect your wallet");
    });

    it("retries failed actions while there is time", async () => {
        wallet = WALLET;
        await renderProposal({status: "EXECUTION_FAILED", voting_end: inHours(-5)}, {live: {20: {retry_deadline: inHours(200)}}});

        expect(card("What it tried to do")).toBeInTheDocument();
        expect(screen.getByTestId("next-step")).toHaveTextContent("The actions didn't run");
        await userEvent.click(screen.getByTestId("settle-button"));
        expect(screen.getByRole("dialog", {name: "Retry the actions"})).toHaveTextContent(/Open until .+\./);
    });

    it("marks it as expired once the time is over", async () => {
        wallet = WALLET;
        await renderProposal({status: "EXECUTION_FAILED", voting_end: inHours(-500)}, {live: {20: {retry_deadline: inHours(-2)}}});

        expect(screen.getByTestId("next-step")).toHaveTextContent("Too late to retry");
        await userEvent.click(screen.getByRole("button", {name: "Mark expired"}));
        expect(screen.getByRole("dialog", {name: "Mark as expired"})).toHaveTextContent("The retry time is over. Nothing runs.");
    });

    it("lets only the proposer cancel, and says what comes back", async () => {
        wallet = WALLET;
        land();
        await renderProposal({
            pinned_config: {...ROOT.config, proposal_cost: {denom: "ubze", amount: "5000000000"}},
            pinned_deposit: {denom: ALPHA, amount: "50000000000"},
        }, {power: POWER});

        expect(card("Deposit and cost")).toHaveTextContent("Deposit50,000 ALPHAAlways refundedCost5,000 BZETo the DAO's treasury");
        await userEvent.click(await screen.findByRole("button", {name: "Cancel this proposal"}));
        const dialog = screen.getByRole("dialog", {name: "Cancel your proposal"});
        expect(within(dialog).getByTestId("cancel-notice")).toHaveTextContent("Your 50,000 ALPHA deposit comes back. The 5,000 BZE cost doesn't.");
        await userEvent.click(within(dialog).getByRole("button", {name: "Cancel proposal"}));
        await waitFor(() => expect(sentTypes()).toEqual([["MsgCancelProposal"]]));
    });

    it("says in one line when the deposit comes back and where it goes otherwise", async () => {
        await renderProposal({
            pinned_config: {...ROOT.config, deposit_refund_policy: "ONLY_PASSED", kept_deposit_destination: "TREASURY"},
            pinned_deposit: {denom: ALPHA, amount: "50000000000"},
        });

        expect(card("Deposit and cost")).toHaveTextContent("Deposit50,000 ALPHARefunded only if it passes · else to the treasury");
    });

    it("says how a finished one ended and offers to clean it up", async () => {
        wallet = WALLET;
        await renderProposal({status: "REJECTED", yes: "1000000000", no: "5000000000", voting_end: inHours(-2000), submit_time: inHours(-2100)});

        expect(screen.getByTestId("next-step")).toHaveTextContent("RejectedNothing ran16.6% yes, more than 50% needed.");
        expect(screen.queryByTestId("settle-button")).not.toBeInTheDocument();
        expect(await screen.findByTestId("cleanup-button")).toBeInTheDocument();
    });
});
