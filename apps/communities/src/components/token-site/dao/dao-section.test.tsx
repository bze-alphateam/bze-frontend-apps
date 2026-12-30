import {beforeEach, describe, expect, it, vi} from "vitest";
import {render, screen, waitFor, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {WalletState} from "@interchain-kit/core";
import BigNumber from "bignumber.js";
import type {TokenDao, TokenDaoSetupDeps} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {ALPHA, ALPHA_ASSET, CLAIMS, CREW, daoReads, daoWrapper, type DaoWorld, inHours, proposal, ROOT, STAKING, WALLET} from "@/test-support/dao";

vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useAssets: () => ({
        getAsset: (denom: string) => ({denom, decimals: 6, logo: ""}),
        denomTicker: (denom: string) => (denom === "ubze" ? "BZE" : "ALPHA"),
    }),
    useAssetsValue: () => ({denomUsdValue: (denom: string) => new BigNumber(denom === "ubze" ? 15966 : 0)}),
}));

const connect = vi.fn();
let wallet: string | undefined;
vi.mock("@interchain-kit/react", () => ({
    useChain: () => ({status: wallet ? WalletState.Connected : WalletState.Disconnected, address: wallet ?? "", connect}),
}));

import {DaoSection} from "./dao-section";

forbidNetwork();

const DAO_PAGE = `/token/dao?${new URLSearchParams({denom: ALPHA})}`;
const PROPOSAL_PAGE = `/token/dao?${new URLSearchParams({denom: ALPHA, proposal: "20"})}`;
const onRetry = vi.fn();

const renderSection = (world: Partial<DaoWorld> = {}, tokenDao: TokenDao | undefined = {status: "qualifies", dao: ROOT}) =>
    render(<DaoSection asset={ALPHA_ASSET} tokenDao={tokenDao} onRetry={onRetry}/>, {wrapper: daoWrapper(daoReads(world))});
const stat = (id: string) => screen.getByTestId(`dao-stat-${id}`);

beforeEach(() => {
    wallet = undefined;
    connect.mockReset();
    onRetry.mockReset();
});

describe("the offer to create the token's DAO", () => {
    const NO_DAO: TokenDao = {status: "none", reason: "not-a-dao", admin: WALLET};
    const CREATE_PAGE = `/token/dao?${new URLSearchParams({denom: ALPHA, create: "new"})}`;
    const renderOffer = (setup: Partial<TokenDaoSetupDeps> = {}) => renderSection({reads: {setup: {...daoReads().setup, ...setup}}}, NO_DAO);

    beforeEach(() => window.localStorage.clear());

    it("is only made to the token's admin, and nothing is read for anyone else", () => {
        const getSources = vi.fn(async () => STAKING);
        for (const other of [undefined, "bze1someone"]) {
            wallet = other;
            const {container, unmount} = renderOffer({getSources});
            expect(container.querySelector("section")).toBeNull();
            unmount();
        }
        expect(getSources).not.toHaveBeenCalled();
    });

    it("leads the admin to the create page", async () => {
        wallet = WALLET;
        renderOffer();
        expect(await screen.findByRole("heading", {name: "Create a DAO for ALPHA"})).toBeInTheDocument();
        expect(screen.getByText("Let ALPHA's stakers decide by vote.")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Create a DAO"})).toHaveAttribute("href", CREATE_PAGE);
        expect(screen.getByText("Only you see this: your wallet is ALPHA's admin.")).toBeInTheDocument();
    });

    it("asks for staking that locks long enough first", async () => {
        wallet = WALLET;
        renderOffer({getSources: async () => STAKING.slice(2)});
        expect(await screen.findByText("First ALPHA needs a holders pool or program with an unlock time of 5 days or more.")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Go to Stake"})).toHaveAttribute("href", "#stake");
    });

    it("asks for a first stake while nobody stakes the token", async () => {
        wallet = WALLET;
        renderOffer({getSources: async () => [STAKING[1]]});
        expect(await screen.findByRole("heading", {name: "Nobody stakes ALPHA yet"})).toBeInTheDocument();
        expect(screen.getByText("Someone has to stake ALPHA before a DAO can start.")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Stake ALPHA"})).toHaveAttribute("href", "#stake");
        expect(screen.queryByRole("link", {name: "Create a DAO"})).not.toBeInTheDocument();
    });

    it("says where to stake when the only stake can't vote", async () => {
        wallet = WALLET;
        renderOffer({getSources: async () => [STAKING[1], STAKING[2]]});
        expect(await screen.findByRole("heading", {name: "No ALPHA is staked where it can vote yet"})).toBeInTheDocument();
        expect(screen.getByText("Stake ALPHA in a program with an unlock time of 5 days or more before a DAO can start.")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Stake ALPHA"})).toHaveAttribute("href", "#stake");
    });

    it("reminds of a DAO that was created and is not the admin yet", async () => {
        wallet = WALLET;
        renderOffer({
            scan: {
                filtersSupported: async () => "yes",
                listDaos: async () => ({
                    items: [{id: 7, name: ROOT.name, type: "stake", address: ROOT.address, admin: ROOT.admin, self_governed: true, created_time: null, proposals_open: 0}],
                    next_cursor: null, supported: true, total: null,
                }),
            },
            daoDetail: async () => ({creator: WALLET}),
        });
        expect(await screen.findByRole("heading", {name: "AlphaTeam Council is almost ready"})).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Make it ALPHA's admin"})).toHaveAttribute("href", CREATE_PAGE);
    });

    it("says it couldn't tell rather than offer a second DAO", async () => {
        wallet = WALLET;
        renderOffer({daoDetail: async () => null, scan: {filtersSupported: async () => "unknown", listDaos: async () => { throw new Error("down"); }}});
        expect(await screen.findByText("Couldn't load ALPHA's DAO.")).toBeInTheDocument();
        expect(screen.queryByRole("link", {name: "Create a DAO"})).not.toBeInTheDocument();
    });
});

describe("DaoSection", () => {
    it("shows nothing while the token's DAO loads, for a token without one and for a DAO of other voters", () => {
        for (const tokenDao of [undefined, {status: "none", reason: "not-a-dao"}, {status: "admin-dao-other-voters", dao: ROOT, reason: "member-list"}] as const) {
            const {container, unmount} = render(<DaoSection asset={ALPHA_ASSET} tokenDao={tokenDao} onRetry={onRetry}/>, {wrapper: daoWrapper(daoReads())});
            expect(container.querySelector("section")).toBeNull();
            unmount();
        }
    });

    it("says the DAO couldn't be loaded, with a retry, when it could not be read", async () => {
        renderSection({}, {status: "unknown", reason: "dao-unread"});

        expect(screen.getByText("Couldn't load ALPHA's DAO.")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", {name: "Retry"}));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it("sums the DAO up and offers to connect without a wallet", async () => {
        renderSection();

        expect(screen.getByRole("heading", {level: 2, name: "AlphaTeam Council"})).toBeInTheDocument();
        expect(screen.getByText("ALPHA's stakers decide here.")).toBeInTheDocument();
        await waitFor(() => expect(stat("open")).toHaveTextContent("Open proposals1"));
        await waitFor(() => expect(stat("subdaos")).toHaveTextContent("SubDAOs2"));
        expect(stat("treasury")).toHaveTextContent("Treasury≈ $15,966");

        const open = screen.getByTestId("open-proposal");
        expect(open).toHaveTextContent("#20VotingExpedited");
        expect(open).toHaveTextContent("Ends in 14 hours · 83.3% yes · 48% turnout");
        expect(within(open).getByRole("link", {name: "Sell some ALPHA"})).toHaveAttribute("href", PROPOSAL_PAGE);
        expect(within(open).getByRole("link", {name: "View"})).toHaveAttribute("href", PROPOSAL_PAGE);

        await userEvent.click(within(stat("power")).getByRole("button", {name: "Connect"}));
        expect(connect).toHaveBeenCalledTimes(1);
    });

    it("carries the DAO label and leads to the DAO page, last in the section on a phone", async () => {
        renderSection();
        const section = screen.getByRole("region", {name: "AlphaTeam Council"});

        expect(within(section).getByText("DAO")).toBeInTheDocument();
        const row = await screen.findByTestId("open-proposal");
        // One beside the heading (from md), one under the content (a phone); CSS shows one of them.
        const [beside, under, ...others] = within(section).getAllByRole("link", {name: "Open the DAO"});
        expect(others).toEqual([]);
        for (const link of [beside, under]) expect(link).toHaveAttribute("href", DAO_PAGE);
        expect(beside.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(row.compareDocumentPosition(under) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows a staker's power and that the vote is still to cast", async () => {
        wallet = WALLET;
        renderSection({power: {[ROOT.id]: "2500000000"}});

        expect(await screen.findByText("Not voted")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Vote"})).toHaveAttribute("href", PROPOSAL_PAGE);
        expect(stat("power")).toHaveTextContent("2,500 ALPHA");
        expect(screen.queryByRole("link", {name: "View"})).not.toBeInTheDocument();
        expect(screen.queryByRole("link", {name: "Stake ALPHA"})).not.toBeInTheDocument();
    });

    it("shows how the wallet voted", async () => {
        wallet = WALLET;
        renderSection({power: {[ROOT.id]: "2500000000"}, ballots: {20: "YES"}});

        expect(await screen.findByText("Voted yes")).toBeInTheDocument();
        expect(screen.queryByRole("link", {name: "Vote"})).not.toBeInTheDocument();
    });

    it("says nothing about a vote it could not read", async () => {
        wallet = WALLET;
        const ballot = vi.fn(async () => { throw new Error("down"); });
        renderSection({power: {[ROOT.id]: "2500000000"}, reads: {ballot}});

        await waitFor(() => expect(stat("power")).toHaveTextContent("2,500 ALPHA"));
        await waitFor(() => expect(ballot).toHaveBeenCalled());
        expect(screen.queryByText("Not voted")).not.toBeInTheDocument();
    });

    it("invites a wallet without a stake to stake", async () => {
        wallet = WALLET;
        renderSection();

        expect(await screen.findByText("Stake ALPHA to vote on the next proposals.")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Stake ALPHA"})).toHaveAttribute("href", "#stake");
        expect(stat("power")).toHaveTextContent("0 ALPHA");
        expect(screen.getByRole("link", {name: "View"})).toBeInTheDocument();
    });

    it("says when no proposal is open", async () => {
        renderSection({proposals: {}});

        expect(await screen.findByText("No open proposals")).toBeInTheDocument();
        expect(stat("open")).toHaveTextContent("Open proposals0");
    });

    it("shows a proposal waiting to be settled when none is in voting", async () => {
        renderSection({proposals: {[ROOT.id]: [proposal({voting_end: inHours(-2)})]}});

        expect(await screen.findByText("Ready to settle")).toBeInTheDocument();
        expect(screen.getByTestId("open-proposal")).toHaveTextContent("Voting ended · ");
        expect(screen.getByRole("link", {name: "Settle"})).toHaveAttribute("href", PROPOSAL_PAGE);
    });

    it("never writes a failed read as zero or empty", async () => {
        const down = async (): Promise<never> => { throw new Error("down"); };
        renderSection({chain: {getBalances: down, getOpenProposals: down}, reads: {directSubDaos: {daosByAdmin: down, consent: down}}});

        await waitFor(() => expect(stat("treasury")).toHaveTextContent("Treasury—Couldn't load"));
        expect(stat("open")).toHaveTextContent("Open proposals—Couldn't load");
        await waitFor(() => expect(stat("subdaos")).toHaveTextContent("SubDAOs—Couldn't load"));
        expect(screen.queryByText("No open proposals")).not.toBeInTheDocument();
    });

    it("counts only the SubDAOs the DAO created or accepted", async () => {
        renderSection({daos: [ROOT, CREW, CLAIMS]});
        await waitFor(() => expect(stat("subdaos")).toHaveTextContent("SubDAOs1"));
    });

    it("has no count, never all of them, while BZE Scan can't tell", async () => {
        renderSection({creationScan: {history: async () => { throw new Error("down"); }}});
        await waitFor(() => expect(stat("subdaos")).toHaveTextContent("SubDAOs—Couldn't load"));
    });

    it("offers a retry when the DAO itself can no longer be read", async () => {
        const getDao = vi.fn(async (): Promise<typeof ROOT> => { throw new Error("down"); });
        renderSection({chain: {getDao}});

        expect(await screen.findByText("Couldn't load ALPHA's DAO.")).toBeInTheDocument();
        getDao.mockResolvedValue(ROOT);
        await userEvent.click(screen.getByRole("button", {name: "Retry"}));
        await waitFor(() => expect(stat("open")).toHaveTextContent("Open proposals1"));
    });
});
