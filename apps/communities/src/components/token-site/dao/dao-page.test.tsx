import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";
import {act, render, screen, waitFor, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {WalletState} from "@interchain-kit/core";
import BigNumber from "bignumber.js";
import {type Asset, ScanNotFoundError, type TokenDao} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {type DaoReads, useDaoView} from "@/hooks/token-site/useDaoReads";
import {activityRow, ALPHA, ALPHA_ASSET, CLAIMS, CREW, daoReads, daoWrapper, type DaoWorld, GRANTS, NESTED, proposal, ROOT, STAKING, STRANGER, WALLET} from "@/test-support/dao";

vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useAssets: () => ({
        getAsset: (denom: string) => ({denom, decimals: 6, logo: ""}),
        denomTicker: (denom: string) => (denom === "ubze" ? "BZE" : "ALPHA"),
    }),
    useAssetsValue: () => ({denomUsdValue: (denom: string) => new BigNumber(denom === "ubze" ? 15966 : 0)}),
}));

let wallet: string | undefined;
vi.mock("@interchain-kit/react", () => ({
    useChain: () => ({status: wallet ? WalletState.Connected : WalletState.Disconnected, address: wallet ?? "", connect: vi.fn()}),
}));

let query: Record<string, string> = {};
const router = {push: vi.fn(), replace: vi.fn()};
vi.mock("next/navigation", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/navigation")>()),
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams({denom: ALPHA, ...query}),
}));

// The frame has its own tests.
vi.mock("../activity/inner-site", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../activity/inner-site")>()),
    InnerSite: ({children}: { children: (asset: Asset) => ReactNode }) => <>{children(ALPHA_ASSET)}</>,
}));

let tokenDao: TokenDao | undefined;
const reloadTokenDao = vi.fn();
vi.mock("@/hooks/token-site/useTokenDao", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/token-site/useTokenDao")>()),
    useTokenDao: () => ({tokenDao, isLoading: false, reload: reloadTokenDao}),
}));

import {DaoPage} from "./dao-page";

forbidNetwork();

const path = (extra: Record<string, string> = {}) => `/token/dao?${new URLSearchParams({denom: ALPHA, ...extra})}`;
const renderPage = (search: Record<string, string> = {}, world: Partial<DaoWorld> = {}) => {
    query = search;
    return render(<DaoPage/>, {wrapper: daoWrapper(daoReads(world))});
};
const title = (name: string) => screen.findByRole("heading", {level: 1, name});
const card = (name: string) => screen.getByRole("region", {name});
const down = async (): Promise<never> => { throw new Error("down"); };

beforeEach(() => {
    wallet = undefined;
    tokenDao = {status: "qualifies", dao: ROOT};
    reloadTokenDao.mockReset();
    router.push.mockReset();
    router.replace.mockReset();
});

describe("the DAO page of a token", () => {
    it("says who controls the DAO, who votes and where its account is, inside the token's site", async () => {
        renderPage();

        expect(await title("AlphaTeam Council")).toBeInTheDocument();
        const hero = card("AlphaTeam Council");
        expect(hero).toHaveTextContent("AdminNobody");
        expect(hero).toHaveTextContent("VotersALPHA stakers");
        expect(within(hero).getByTitle(ROOT.address)).toHaveAttribute("href", `/token/holder?${new URLSearchParams({denom: ALPHA, address: ROOT.address})}`);
        expect(within(hero).getByRole("button", {name: "Copy the DAO address"})).toBeInTheDocument();
        expect(within(hero).getByRole("link", {name: "https://alpha.example"})).toHaveAttribute("rel", "noopener noreferrer nofollow");
    });

    it("has a link per tab, with the counts of the proposals and the SubDAOs", async () => {
        renderPage();
        await title("AlphaTeam Council");
        const tabs = within(screen.getByRole("navigation", {name: "DAO"}));

        await waitFor(() => expect(tabs.getByRole("link", {name: /SubDAOs/})).toHaveTextContent("SubDAOs2"));
        await waitFor(() => expect(tabs.getByRole("link", {name: /Proposals/})).toHaveTextContent("Proposals1"));
        expect(tabs.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([path(), path({tab: "proposals"}), path({tab: "treasury"}), path({tab: "subdaos"})]);
        expect(tabs.getByRole("link", {name: "Overview"})).toHaveAttribute("aria-current", "page");
        expect(tabs.getByRole("link", {name: "Treasury"})).not.toHaveAttribute("aria-current");
    });

    it("overviews the proposals, the treasury, the voters and the SubDAOs", async () => {
        renderPage();
        await title("AlphaTeam Council");

        const open = card("Open proposals");
        expect(open).toHaveTextContent("Sell some ALPHA");
        expect(within(open).getByRole("link", {name: "Sell some ALPHA"})).toHaveAttribute("href", path({proposal: "20"}));
        expect(within(open).getByRole("link", {name: "All proposals"})).toHaveAttribute("href", path({tab: "proposals"}));
        expect(card("Treasury")).toHaveTextContent("≈ $15,966");
        expect(card("Treasury")).toHaveTextContent("Tokens without a price are not in the total.");
        expect(card("Who votes")).toHaveTextContent("Holders pool12,500 ALPHA7 days to unlock");

        const rows = await screen.findAllByTestId("subdao-row");
        expect(rows.map((row) => row.getAttribute("href"))).toEqual([path({dao: CREW.id}), path({dao: GRANTS.id})]);
        await waitFor(() => expect(rows[0]).toHaveTextContent("Alpha Dev Crew3 members0 open"));
        expect(rows[1]).toHaveTextContent("Alpha GrantsNo voters yetRun by proposal");
    });

    it("opens and closes the rest of the rules", async () => {
        renderPage();
        await title("AlphaTeam Council");
        const rules = card("Rules");

        expect(rules).toHaveTextContent("Turnout33.4%");
        expect(rules).not.toHaveTextContent("Who can propose");
        await userEvent.click(within(rules).getByRole("button", {name: "See all rules"}));
        expect(rules).toHaveTextContent("Who can proposeOnly stakers");
        await userEvent.click(within(rules).getByRole("button", {name: "Hide"}));
        expect(rules).not.toHaveTextContent("Who can propose");
    });

    it("shows the wallet's power, share and vote", async () => {
        wallet = WALLET;
        renderPage({}, {power: {[ROOT.id]: "2500000000"}, ballots: {20: "NO"}});
        await title("AlphaTeam Council");
        const power = card("Your voting power");

        await waitFor(() => expect(power).toHaveTextContent("On #202,500 · Voted no"));
        expect(power).toHaveTextContent("Staker2,500 ALPHA");
        expect(power).toHaveTextContent("Share20%");
        expect(within(power).getByRole("link", {name: "Stake more"})).toHaveAttribute("href", expect.stringMatching(/^\/token\?.*#stake$/));
    });

    it("offers a wallet without a stake to stake", async () => {
        wallet = WALLET;
        renderPage();
        await title("AlphaTeam Council");

        const stake = await within(card("Your voting power")).findByRole("link", {name: "Stake ALPHA"});
        expect(stake).toHaveAttribute("href", expect.stringMatching(/^\/token\?.*#stake$/));
        expect(card("Your voting power")).toHaveTextContent("No stake0 ALPHA");
    });

    it("still writes the power in the token when the voting sources can't be read", async () => {
        wallet = WALLET;
        renderPage({}, {proposals: {}, power: {[ROOT.id]: "2500000000"}, chain: {getStakeSources: down}});
        await title("AlphaTeam Council");

        await waitFor(() => expect(card("Your voting power")).toHaveTextContent("Staker2,500 ALPHA"));
        expect(card("Who votes")).toHaveTextContent("Couldn't load who votes.");
    });

    it("keeps the page when parts fail, each with its own retry", async () => {
        renderPage({}, {chain: {getBalances: down, getOpenProposals: down}, reads: {directSubDaos: {daosByAdmin: down, consent: down}}});
        await title("AlphaTeam Council");

        expect(card("Treasury")).toHaveTextContent("Couldn't load the treasury.");
        expect(card("Open proposals")).toHaveTextContent("Couldn't load the open proposals.");
        await waitFor(() => expect(card("SubDAOs")).toHaveTextContent("Couldn't load the SubDAOs."));
        expect(card("Rules")).toHaveTextContent("Turnout33.4%");
    });
});

describe("the Proposals tab", () => {
    const passed = proposal({id: "19", title: "Hire a designer", status: "EXECUTED", expedited: false, voting_end: String(Date.parse("2026-12-20T10:00:00Z") / 1000)});

    it("lists every proposal with how its vote stands, each one linked to its page", async () => {
        renderPage({tab: "proposals"}, {proposals: {[ROOT.id]: [proposal(), passed]}});
        const rows = await screen.findAllByTestId("proposal-row");

        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent("#20Sell some ALPHA");
        expect(rows[0]).toHaveTextContent("VotingExpedited83.3% · 48%");
        expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", path({proposal: "20"}));
        expect(rows[1]).toHaveTextContent(/Passed · executed83\.3% · 48%20 Dec 2026$/);
        expect(screen.getAllByTestId("proposal-card")[1]).toHaveTextContent(/· 20 Dec 2026$/);
        expect(screen.getByText("2 proposals")).toBeInTheDocument();
        expect(screen.getAllByTestId("proposal-card").map((link) => link.getAttribute("href"))).toEqual([path({proposal: "20"}), path({proposal: "19"})]);
    });

    it("asks for the status and the page of the address, and keeps a change there", async () => {
        const listForDao = vi.fn(async () => ({items: [], next_cursor: null, total: 0, status_counts: {voting: 1, executed: 4}}));
        renderPage({tab: "proposals", status: "rejected"}, {proposalScan: {listForDao}});

        expect(await screen.findByText("No proposals with this status")).toBeInTheDocument();
        expect(listForDao).toHaveBeenCalledWith(ROOT.id, {statuses: ["rejected"], page: 1, limit: 20});
        // The buttons are the desktop's, and the test has no width: they count as hidden behind the phone's select.
        await userEvent.click(screen.getByRole("button", {name: "Active 1", hidden: true}));
        expect(router.replace).toHaveBeenCalledWith(path({tab: "proposals", status: "active"}), {scroll: false});
        router.replace.mockReset();
        await userEvent.selectOptions(screen.getByRole("combobox", {name: "Status"}), "active");
        expect(router.replace).toHaveBeenCalledWith(path({tab: "proposals", status: "active"}), {scroll: false});
    });

    it("says so when the proposals can't be read", async () => {
        renderPage({tab: "proposals"}, {proposalScan: {listForDao: down}, proposalChain: {getDaoProposals: down}});

        expect(await screen.findByText("Couldn't load the proposals.")).toBeInTheDocument();
        expect(screen.queryByText("No proposals yet")).not.toBeInTheDocument();
    });
});

describe("the Treasury tab", () => {
    it("lists what moved, linked to the token site's own transaction page", async () => {
        renderPage({tab: "treasury"});
        const row = await screen.findByTestId("treasury-row");

        expect(row).toHaveTextContent("Received from");
        expect(row).toHaveTextContent("+15,000 ALPHA");
        expect(row).toHaveAttribute("href", `/token/tx?${new URLSearchParams({denom: ALPHA, hash: "A".repeat(64)})}`);
        expect(card("Activity")).toHaveTextContent("1 transaction");
        expect(card("Balance")).toHaveTextContent("≈ $15,966");
        expect(card("Treasury address")).toHaveTextContent(ROOT.address);
    });

    it("asks BZE Scan for what the filters say, from the first page", async () => {
        const activity = vi.fn(async () => ({items: [activityRow()], next_cursor: null, total: 45}));
        renderPage({tab: "treasury"}, {reads: {activity: {activity}}});
        await screen.findByTestId("treasury-row");

        await userEvent.click(screen.getByRole("button", {name: "Next"}));
        await waitFor(() => expect(activity).toHaveBeenLastCalledWith(ROOT.address, {page: 2}, 20, expect.anything()));
        await screen.findByTestId("treasury-row");
        await userEvent.click(screen.getByRole("switch", {name: "Money in only"}));
        await waitFor(() => expect(activity).toHaveBeenLastCalledWith(ROOT.address, {page: 1}, 20, {category: null, denom: null, incoming: true}));
        await userEvent.selectOptions(screen.getByRole("combobox", {name: "Kind"}), "sent");
        await waitFor(() => expect(activity).toHaveBeenLastCalledWith(ROOT.address, {page: 1}, 20, {category: "sent", denom: null, incoming: true}));
    });

    it.each([["numbered pages", 25], ["a BZE Scan without totals", null]])("goes to the next page and back with %s", async (_, total) => {
        const activity = vi.fn<DaoReads["activity"]["activity"]>(async (_address, at) => {
            const second = "page" in at ? at.page === 2 : at.cursor === "older";
            return {
                items: [activityRow({deltas: [{denom: ALPHA, amount: second ? "2000000" : "1000000"}]})],
                next_cursor: second ? null : "older",
                total,
            };
        });
        renderPage({tab: "treasury"}, {reads: {activity: {activity}}});

        expect(await screen.findByText("+1 ALPHA")).toBeInTheDocument();
        expect(screen.getByRole("button", {name: "Previous"})).toBeDisabled();
        await userEvent.click(screen.getByRole("button", {name: "Next"}));
        expect(await screen.findByText("+2 ALPHA")).toBeInTheDocument();
        expect(screen.getByRole("button", {name: "Next"})).toBeDisabled();
        await userEvent.click(screen.getByRole("button", {name: "Previous"}));
        expect(await screen.findByText("+1 ALPHA")).toBeInTheDocument();
    });

    it("offers a retry when BZE Scan does not answer", async () => {
        renderPage({tab: "treasury"}, {reads: {activity: {activity: down}}});

        expect(await screen.findByText("Couldn't load the treasury's activity.")).toBeInTheDocument();
        expect(screen.queryByText("No money has moved in or out yet.")).not.toBeInTheDocument();
    });
});

describe("the SubDAOs", () => {
    it("has a card for each direct SubDAO", async () => {
        renderPage({tab: "subdaos"});
        const crew = await screen.findByRole("article", {name: "Alpha Dev Crew"});
        const grants = screen.getByRole("article", {name: "Alpha Grants"});

        await waitFor(() => expect(crew).toHaveTextContent("Voters3 membersProposals0 openTreasuryEmpty"));
        expect(grants).toHaveTextContent("VotersNo voters yetProposalsNone");
        expect(within(crew).getByRole("link", {name: "Open Alpha Dev Crew"})).toHaveAttribute("href", path({dao: CREW.id}));
        expect(screen.queryByText("Alpha Servers")).not.toBeInTheDocument();
    });

    it("opens a SubDAO as a page of its own, run by its parent", async () => {
        wallet = WALLET;
        renderPage({dao: CREW.id}, {
            power: {[CREW.id]: "1"},
            proposals: {[CREW.id]: [proposal({id: "22", title: "Pay for the server", pinned_denominator: "3", yes: "1", no: "0"})]},
        });

        expect(await title("Alpha Dev Crew")).toBeInTheDocument();
        expect(card("Alpha Dev Crew")).toHaveTextContent("Run byAlphaTeam CouncilVoters3 members");
        for (const link of within(card("Alpha Dev Crew")).getAllByRole("link", {name: "AlphaTeam Council"})) expect(link).toHaveAttribute("href", path());
        expect(card("Open proposals")).toHaveTextContent("1 of 3 voted");
        await waitFor(() => expect(card("Your voting power")).toHaveTextContent("Member1 voteOn #22Not voted"));
        expect(within(card("Open proposals")).getByRole("link", {name: "Vote"})).toHaveAttribute("href", path({dao: CREW.id, proposal: "22"}));
        expect(within(card("Who votes")).getByText("You")).toBeInTheDocument();
        expect(await screen.findByTestId("subdao-row")).toHaveAttribute("href", path({dao: NESTED.id}));
        expect(within(screen.getByRole("navigation", {name: "DAO"})).getByRole("link", {name: "Treasury"})).toHaveAttribute("href", path({dao: CREW.id, tab: "treasury"}));
    });

    it("leads back one level from a SubDAO's own SubDAO", async () => {
        renderPage({dao: NESTED.id});

        expect(await title("Alpha Servers")).toBeInTheDocument();
        for (const link of within(card("Alpha Servers")).getAllByRole("link", {name: "Alpha Dev Crew"})) expect(link).toHaveAttribute("href", path({dao: CREW.id}));
    });

    it("says who acts for a SubDAO nobody votes in", async () => {
        renderPage({dao: GRANTS.id});

        expect(await screen.findByText("Nobody votes here yet. AlphaTeam Council acts for it by proposal.")).toBeInTheDocument();
        expect(card("Alpha Grants")).toHaveTextContent("VotersNone yet");
        expect(card("Treasury")).toHaveTextContent("Empty");
        expect(screen.queryByRole("region", {name: "Your voting power"})).not.toBeInTheDocument();
    });

    it("does not list a DAO again below itself when two run each other", async () => {
        const root = {...ROOT, admin: CREW.address};
        tokenDao = {status: "qualifies", dao: root};
        renderPage({dao: CREW.id}, {daos: [root, CREW, NESTED]});

        await title("Alpha Dev Crew");
        const rows = await screen.findAllByTestId("subdao-row");
        expect(rows.map((row) => row.getAttribute("href"))).toEqual([path({dao: NESTED.id})]);
    });

    it("refuses a DAO outside the token's and shows nothing of it", async () => {
        renderPage({dao: STRANGER.id});

        expect(await title("This is not one of ALPHA's DAOs")).toBeInTheDocument();
        expect(screen.queryByText(STRANGER.name)).not.toBeInTheDocument();
        expect(screen.queryByRole("region", {name: "Who votes"})).not.toBeInTheDocument();
        expect(screen.queryByRole("navigation", {name: "DAO"})).not.toBeInTheDocument();
    });

    it.each([["no DAO", "999"], ["no number", "abc"]])("refuses an id that is %s", async (_, id) => {
        renderPage({dao: id});

        expect(await title("This is not one of ALPHA's DAOs")).toBeInTheDocument();
    });

    it("never writes a stake it has no token for", async () => {
        wallet = WALLET;
        const stakers = {...CREW, type: "DAO_TYPE_STAKE" as const, members: [], electorate: {sr_ids: ["0007"], dr_denom: ""}};
        renderPage({dao: CREW.id}, {daos: [ROOT, stakers], power: {[CREW.id]: "2500000000"}, chain: {getStakeSources: down}});
        await title("Alpha Dev Crew");

        await waitFor(() => expect(card("Your voting power")).toHaveTextContent("Couldn't load your voting power."));
        expect(screen.queryByText(/2,?500/)).not.toBeInTheDocument();
    });

    it("offers a retry, not a refusal, when it can't tell whose DAO it is", async () => {
        renderPage({dao: CREW.id}, {chain: {getController: down}});

        expect(await screen.findByText("Couldn't load this DAO.")).toBeInTheDocument();
    });
});

describe("a DAO that only names the token's DAO as its admin", () => {
    const daos = [ROOT, CREW, CLAIMS];

    it("is not listed or counted", async () => {
        renderPage({tab: "subdaos"}, {daos});

        expect(await screen.findByRole("article", {name: CREW.name})).toBeInTheDocument();
        expect(screen.queryByText(CLAIMS.name)).not.toBeInTheDocument();
        expect(within(screen.getByRole("navigation", {name: "DAO"})).getByRole("link", {name: /SubDAOs/})).toHaveTextContent("SubDAOs1");
    });

    it.each<[string, Record<string, string>]>([["page", {}], ["proposal", {proposal: "31"}], ["composer", {propose: "new"}]])("has no %s on the token's site", async (_, extra) => {
        wallet = WALLET;
        renderPage({dao: CLAIMS.id, ...extra}, {daos, proposals: {[CLAIMS.id]: [proposal({id: "31", dao_id: CLAIMS.id, title: "Send it all"})]}});

        expect(await title("This is not one of ALPHA's DAOs")).toBeInTheDocument();
        expect(screen.queryByText(CLAIMS.name)).not.toBeInTheDocument();
        expect(screen.queryByText("Send it all")).not.toBeInTheDocument();
    });

    it("brings nothing below it in either, nor a DAO that names a SubDAO", async () => {
        const below = {...NESTED, admin: CLAIMS.address};
        const {unmount} = renderPage({dao: below.id}, {daos: [...daos, below]});
        expect(await title("This is not one of ALPHA's DAOs")).toBeInTheDocument();
        unmount();

        renderPage({dao: NESTED.id}, {creators: {[NESTED.id]: WALLET}});
        expect(await title("This is not one of ALPHA's DAOs")).toBeInTheDocument();
    });

    it("is one of its SubDAOs once the DAO accepted it, whoever created it", async () => {
        const accepted = {...CLAIMS, admin_seq: "4"};
        const {unmount} = renderPage({tab: "subdaos"}, {daos: [ROOT, accepted]});
        expect(await screen.findByRole("article", {name: CLAIMS.name})).toBeInTheDocument();
        unmount();

        renderPage({dao: CLAIMS.id}, {daos: [ROOT, accepted]});
        expect(await title(CLAIMS.name)).toBeInTheDocument();
    });

    it("is gone again once it was handed away", async () => {
        const gone = {...CLAIMS, admin: STRANGER.address, admin_seq: "5"};
        renderPage({tab: "subdaos"}, {daos: [ROOT, CREW, STRANGER, gone]});
        expect(await screen.findByRole("article", {name: CREW.name})).toBeInTheDocument();
        expect(screen.queryByText(CLAIMS.name)).not.toBeInTheDocument();
    });
});

describe("a DAO whose creation BZE Scan can't show", () => {
    const daos = [ROOT, CREW, CLAIMS];
    const creation = (id: string) => ({
        height: 90, tx_index: 0, msg_index: 0, seq: 0, type: "EventDaoCreated", attrs: {id}, tx_hash: "C".repeat(64), time: "2026-10-26T00:00:00Z",
        message: {sender: WALLET, proposal_id: `90${id}`}, proposal_id: null,
    });
    /** It has no messages of the proposal that created it. */
    const withoutMessages: DaoWorld["creationScan"] = {
        proposal: async (id) => ({msgs: id === `90${CLAIMS.id}` ? null : [{"@type": "/bze.dao.MsgCreateDao", creator: ROOT.address, admin: ROOT.address}]}),
    };
    /** It does not know the DAO yet. */
    const notIndexed: DaoWorld["creationScan"] = {
        history: async (id) => {
            if (id === CLAIMS.id) throw new ScanNotFoundError("404");
            return {items: [creation(id)], next_cursor: null, total: 1};
        },
    };

    it.each<[string, DaoWorld["creationScan"]]>([["no messages", withoutMessages], ["not indexed", notIndexed]])("is left out of the list alone: %s", async (_, creationScan) => {
        renderPage({tab: "subdaos"}, {daos, creationScan});
        expect(await screen.findByRole("article", {name: CREW.name})).toBeInTheDocument();
        expect(screen.queryByText(CLAIMS.name)).not.toBeInTheDocument();
    });

    it("has no page without the messages", async () => {
        renderPage({dao: CLAIMS.id}, {daos, creationScan: withoutMessages});
        expect(await title("This is not one of ALPHA's DAOs")).toBeInTheDocument();
    });

    it("can be checked again while it is not indexed", async () => {
        renderPage({dao: CLAIMS.id}, {daos, creationScan: notIndexed});
        expect(await screen.findByText("Couldn't check if this is one of ALPHA's DAOs.")).toBeInTheDocument();
        expect(screen.queryByText(CLAIMS.name)).not.toBeInTheDocument();
    });
});

describe("the SubDAOs while BZE Scan is down", () => {
    /** Down until `up` is called. */
    const failing = () => {
        let isDown = true;
        const real = daoReads().directSubDaos.consent;
        const consent: DaoReads["directSubDaos"]["consent"] = async (dao, parent) => {
            if (isDown) throw new Error("down");
            return real(dao, parent);
        };
        return {directSubDaos: {...daoReads().directSubDaos, consent}, up: () => { isDown = false; }};
    };

    it("lists none of them and offers a retry", async () => {
        const {directSubDaos, up} = failing();
        renderPage({tab: "subdaos"}, {reads: {directSubDaos}});

        expect(await screen.findByText("Couldn't load the SubDAOs.")).toBeInTheDocument();
        expect(screen.queryByRole("article")).not.toBeInTheDocument();
        up();
        await userEvent.click(screen.getByRole("button", {name: "Retry"}));
        expect(await screen.findByRole("article", {name: CREW.name})).toBeInTheDocument();
    });

    it("says it couldn't check a SubDAO, not that it isn't one", async () => {
        const {directSubDaos, up} = failing();
        renderPage({dao: CREW.id}, {reads: {directSubDaos}});

        expect(await screen.findByText("Couldn't check if this is one of ALPHA's DAOs.")).toBeInTheDocument();
        expect(screen.queryByText(CREW.name)).not.toBeInTheDocument();
        expect(screen.queryByText("This is not one of ALPHA's DAOs")).not.toBeInTheDocument();
        up();
        await userEvent.click(screen.getByRole("button", {name: "Retry"}));
        expect(await title(CREW.name)).toBeInTheDocument();
    });
});

describe("the ways to a new proposal", () => {
    it("starts one from the overview and from the Proposals tab", async () => {
        const {unmount} = renderPage();
        await title("AlphaTeam Council");
        expect(within(card("Open proposals")).getByRole("link", {name: "New proposal"})).toHaveAttribute("href", path({propose: "new"}));
        unmount();

        renderPage({tab: "proposals", dao: CREW.id});
        await title("Alpha Dev Crew");
        expect(await screen.findByRole("link", {name: "New proposal"})).toHaveAttribute("href", path({dao: CREW.id, propose: "new"}));
    });

    it("starts a payment from the treasury", async () => {
        renderPage({tab: "treasury"});
        await title("AlphaTeam Council");
        expect(within(card("Balance")).getByRole("link", {name: "Propose a payment"})).toHaveAttribute("href", path({propose: "payment"}));
    });

    it("creates a SubDAO and manages one by proposal", async () => {
        renderPage({tab: "subdaos"});
        const crew = await screen.findByRole("article", {name: "Alpha Dev Crew"});
        expect(within(crew).getByRole("link", {name: "Manage Alpha Dev Crew by proposal"})).toHaveAttribute("href", path({propose: "manage-8"}));
        expect(screen.getByRole("link", {name: "Propose a new SubDAO"})).toHaveAttribute("href", path({propose: "sub-dao"}));
    });

    it("offers no proposal that acts for a SubDAO where nobody votes", async () => {
        renderPage({dao: GRANTS.id, tab: "subdaos"}, {daos: [ROOT, CREW, GRANTS, {...NESTED, admin: GRANTS.address}]});
        const servers = await screen.findByRole("article", {name: "Alpha Servers"});
        expect(within(servers).getByRole("link", {name: "Open Alpha Servers"})).toBeInTheDocument();
        expect(within(servers).queryByRole("link", {name: /^Manage/})).not.toBeInTheDocument();
        expect(screen.queryByRole("link", {name: "Propose a new SubDAO"})).not.toBeInTheDocument();
    });

    it("leads to the DAO above when nobody votes", async () => {
        renderPage({dao: GRANTS.id});
        expect(await screen.findByRole("link", {name: "Propose for Alpha Grants"})).toHaveAttribute("href", path({propose: "manage-9"}));
        expect(screen.getByRole("link", {name: "Propose its voters"})).toHaveAttribute("href", path({propose: "voters-9"}));
        expect(screen.queryByRole("link", {name: "New proposal"})).not.toBeInTheDocument();
    });

    it("leads to a SubDAO above that has voters", async () => {
        renderPage({dao: NESTED.id}, {daos: [ROOT, CREW, {...NESTED, members: []}]});
        expect(await screen.findByRole("link", {name: "Propose for Alpha Servers"})).toHaveAttribute("href", path({dao: CREW.id, propose: "manage-10"}));
        expect(screen.getByRole("link", {name: "Propose its voters"})).toHaveAttribute("href", path({dao: CREW.id, propose: "voters-10"}));
        expect(screen.getByText("Nobody votes here yet. Alpha Dev Crew acts for it by proposal.")).toBeInTheDocument();
    });

    it("leads nowhere when nobody votes in the DAO above either", async () => {
        const daos = [ROOT, GRANTS, {...NESTED, admin: GRANTS.address, members: []}];
        // Reads the DAO above through the page's own cache: once this says so, the page has it too.
        const AboveRead = () => <>{useDaoView(GRANTS.id).view && <span>The DAO above is read</span>}</>;
        query = {dao: NESTED.id};
        render(<><DaoPage/><AboveRead/></>, {wrapper: daoWrapper(daoReads({daos}))});

        expect(await screen.findByText("Nobody votes here yet.")).toBeInTheDocument();
        expect(await screen.findByText("The DAO above is read")).toBeInTheDocument();
        expect(screen.getByText("Nobody votes here yet.")).toBeInTheDocument();
        expect(screen.queryByRole("link", {name: /^Propose/})).not.toBeInTheDocument();
    });
});

describe("a token without a DAO to show", () => {
    it("says so", async () => {
        tokenDao = {status: "none", reason: "not-a-dao"};
        renderPage();

        expect(await title("ALPHA has no DAO")).toBeInTheDocument();
    });

    it("offers the token's admin to create one", async () => {
        wallet = WALLET;
        tokenDao = {status: "none", reason: "not-a-dao", admin: WALLET};
        renderPage();

        expect(await title("ALPHA has no DAO")).toBeInTheDocument();
        expect(await screen.findByRole("link", {name: "Create a DAO"})).toHaveAttribute("href", path({create: "new"}));
    });

    it("offers nothing to anyone else", async () => {
        wallet = "bze1someone";
        tokenDao = {status: "none", reason: "not-a-dao", admin: WALLET};
        const getSources = vi.fn(async () => STAKING);
        renderPage({}, {reads: {setup: {...daoReads().setup, getSources}}});

        expect(await title("ALPHA has no DAO")).toBeInTheDocument();
        // Time for an offer's reads to settle, were one mounted.
        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        expect(getSources).not.toHaveBeenCalled();
        expect(screen.queryByTestId("dao-offer")).not.toBeInTheDocument();
    });

    it("never says so after a failed read", async () => {
        tokenDao = {status: "unknown", reason: "admin-unread"};
        renderPage();

        await userEvent.click(await screen.findByRole("button", {name: "Retry"}));
        expect(screen.getByText("Couldn't load ALPHA's DAO.")).toBeInTheDocument();
        expect(screen.queryByText("ALPHA has no DAO")).not.toBeInTheDocument();
        expect(reloadTokenDao).toHaveBeenCalledTimes(1);
    });
});
