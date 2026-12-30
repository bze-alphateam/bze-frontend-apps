import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";
import {render, screen, waitFor, within} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {
    modelFromChain, describeMessages, getExplorerBlockURL, truncateAddress, nominateEntry, withdrawEntry, electorateEntry, membersEntry, metadataEntry,
    type DaoParams, type DaoProposalMessage, type ScanOutcome, type ProposalPageData, type MsgAction,
} from "@bze/bze-ui-kit";
import {CONFIG, PROPOSAL, RESPONSE} from "@/test/proposal-fixtures";
import {TallyPanel} from "./tally-panel";
import {MoneyPanel, TimelinePanel} from "./timeline-money";
import {actionEffects, WhatItDoes} from "./what-it-does";

const wrap = (ui: ReactNode) => render(<ChakraProvider value={defaultSystem}>{ui}</ChakraProvider>);
// the fixture is submitted on 27 Oct 2026 and votes until 30 Oct
const NOW = Date.parse("2026-10-28T00:00:00Z");

const modelOf = (over: Partial<typeof PROPOSAL>, daoType = "DAO_TYPE_STAKE") => modelFromChain({...RESPONSE, proposal: {...PROPOSAL, ...over}}, null, "Club", daoType);
const dataOf = (over: Partial<typeof PROPOSAL>, daoType = "DAO_TYPE_STAKE"): ProposalPageData => ({
    model: modelOf(over, daoType),
    dao: {ok: true, value: null}, params: {ok: true, value: {min_expedite_delay: "86400s", execution_window: "1209600s"} as DaoParams}, scanDetail: null, scanFailed: false, weightDenom: null,
});

describe("TallyPanel", () => {
    it("a stake proposal: the votes cast as one bar, Turnout and Yes with Met, and what would happen if voting ended now", () => {
        wrap(<TallyPanel model={modelOf({})} formatWeight={(a) => `${a} HONEY`} />);
        // 300 / 100 / 50 of the 450 cast
        expect(Array.from(screen.getByTestId("tally-stack").children).map((c) => c.getAttribute("data-option"))).toEqual(["yes", "no", "abstain"]);
        expect(screen.getByTestId("tally-yes")).toHaveTextContent("Yes 300 HONEY");
        expect(within(screen.getByTestId("bar-quorum")).getByTestId("bar-value")).toHaveTextContent("45%");
        expect(within(screen.getByTestId("bar-quorum")).getByTestId("bar-met")).toHaveTextContent("Met");
        expect(within(screen.getByTestId("bar-quorum")).getByTestId("bar-text")).toHaveTextContent(/^At least 40%$/);
        expect(within(screen.getByTestId("bar-threshold")).getByTestId("bar-text")).toHaveTextContent(/^More than 50% of yes \+ no$/);
        expect(screen.getByTestId("tally-verdict")).toHaveTextContent("If voting ended now, this proposal would pass.");
        expect(screen.getByTestId("tally-panel")).not.toHaveTextContent(/Counted against|Needs|bars/);
        // one group only: no caption, and none read out
        expect(screen.getByTestId("tally-panel")).not.toHaveTextContent(/To settle early|At the end of voting/);
        expect(screen.getByRole("img", {name: "Turnout: 45%, at least 40%"})).toBeInTheDocument();
        expect(screen.getByRole("img", {name: "Yes: 75%, more than 50% of yes + no"})).toBeInTheDocument();
        expect(screen.getByText("Updated every 60 s while voting")).toBeInTheDocument();
    });

    it("an expedited stake proposal: short captions, names and needs, and the group read out with each bar", () => {
        wrap(<TallyPanel model={modelOf({expedited: true, pinned_config: {...CONFIG, expedite_quorum: "0.600000000000000000", expedite_threshold: "0.700000000000000000"}, yes: "800", no: "0", abstain: "0"})} formatWeight={(a) => `${a} HONEY`} />);
        const panel = screen.getByTestId("tally-panel");
        expect(within(panel).getByText("To settle early")).toBeInTheDocument();
        expect(within(panel).getByText("At the end of voting")).toBeInTheDocument();
        expect(within(panel).getAllByTestId("bar-text").map((e) => e.textContent)).toEqual([
            "More than 70% of all 1000 HONEY", "At least 60%", "At least 40%", "More than 50% of yes + no",
        ]);
        expect(within(panel).getAllByRole("img").slice(1).map((e) => e.getAttribute("aria-label"))).toEqual([
            "To settle early, Yes: 80%, more than 70% of all 1000 HONEY",
            "To settle early, Turnout: 80%, at least 60%",
            "At the end of voting, Turnout: 80%, at least 40%",
            "At the end of voting, Yes: 100%, more than 50% of yes + no",
        ]);
        expect(panel).not.toHaveTextContent(/Counted against|Needs|bars|voting power/);
    });

    it("a member-list proposal that is not expedited: the turnout in members, the same short needs", () => {
        wrap(<TallyPanel model={modelOf({pinned_denominator: "5", yes: "2", no: "0", abstain: "0"}, "DAO_TYPE_STATIC_LIST")} formatWeight={(a) => a} />);
        const panel = screen.getByTestId("tally-panel");
        expect(within(panel).getAllByTestId("bar-text").map((e) => e.textContent)).toEqual(["At least 40%", "More than 50% of yes + no"]);
        expect(within(screen.getByTestId("bar-quorum")).getByTestId("bar-value")).toHaveTextContent("2 of 5");
        expect(panel).not.toHaveTextContent(/Counted against|Needs|To settle early|At the end of voting/);
    });

    it("an expedited member-list proposal: the expedite pair first, counted in members, then the regular bars", () => {
        const config = {...CONFIG, expedite_threshold: "0.500000000000000000", expedite_quorum: "0.500000000000000000"};
        wrap(<TallyPanel model={modelOf({expedited: true, pinned_config: config, pinned_denominator: "5", yes: "2", no: "0", abstain: "0"}, "DAO_TYPE_STATIC_LIST")} formatWeight={(a) => a} />);
        const panel = screen.getByTestId("tally-panel");
        expect(within(panel).getByText("To settle early")).toBeInTheDocument();
        expect(within(panel).getByText("At the end of voting")).toBeInTheDocument();
        const ids = Array.from(panel.querySelectorAll("[data-testid^='bar-'][data-met]")).map((e) => e.getAttribute("data-testid"));
        expect(ids).toEqual(["bar-expedite-yes", "bar-expedite-quorum", "bar-quorum", "bar-threshold"]);
        const yes = screen.getByTestId("bar-expedite-yes");
        expect(within(yes).getByText("Yes")).toBeInTheDocument();
        expect(within(yes).getByRole("img", {name: "To settle early, Yes: 2 of 5, more than 50%: 3 of 5 members"})).toBeInTheDocument();
        expect(within(yes).getByTestId("bar-value")).toHaveTextContent("2 of 5");
        expect(within(yes).getByTestId("bar-met")).toHaveTextContent("Not met yet");
        expect(within(yes).getByTestId("bar-text")).toHaveTextContent(/^More than 50%: 3 of 5 members$/);
        expect(within(screen.getByTestId("bar-quorum")).getByTestId("bar-text")).toHaveTextContent(/^At least 40%$/);
        expect(within(panel).getByText("Expedited")).toBeInTheDocument();
        expect(panel).not.toHaveTextContent(/Counted against|bars/);
    });

    it.each([
        ["a stake DAO", "DAO_TYPE_STAKE", "5000", "More than 66.7% of all 5,000 ALPHA"],
        ["a member list", "DAO_TYPE_STATIC_LIST", "5", "More than 66.7%: 4 of 5 members"],
    ])("a two-thirds bar to settle early, %s", (_name, daoType, all, yesNeed) => {
        const config = {...CONFIG, expedite_quorum: "0.667000000000000000", expedite_threshold: "0.667000000000000000"};
        wrap(<TallyPanel model={modelOf({expedited: true, pinned_config: config, pinned_denominator: all, yes: all, no: "0", abstain: "0"}, daoType)} formatWeight={(a) => `${Number(a).toLocaleString("en-US")} ALPHA`} />);
        expect(within(screen.getByTestId("bar-expedite-yes")).getByTestId("bar-text").textContent).toBe(yesNeed);
        expect(within(screen.getByTestId("bar-expedite-quorum")).getByTestId("bar-text").textContent).toBe("At least 66.7%");
    });

    it("a member list of one: '1 member', never '1 members'", () => {
        wrap(<TallyPanel model={modelOf({expedited: true, pinned_denominator: "1", yes: "1", no: "0", abstain: "0"}, "DAO_TYPE_STATIC_LIST")} formatWeight={(a) => a} />);
        const panel = screen.getByTestId("tally-panel");
        expect(within(screen.getByTestId("bar-expedite-yes")).getByTestId("bar-text")).toHaveTextContent(/: 1 of 1 member$/);
        expect(panel).not.toHaveTextContent("1 members");
    });

    it("voting time is over but it is not settled yet: what settling will decide, with the same regular bars", () => {
        wrap(<TallyPanel model={modelFromChain({...RESPONSE, voting_ended: true}, null, "Club", "DAO_TYPE_STAKE")} formatWeight={(a) => `${a} HONEY`} />);
        expect(screen.getByTestId("tally-verdict")).toHaveTextContent("When it's settled, this proposal will pass.");
        expect(screen.getByTestId("tally-panel")).not.toHaveTextContent("If voting ended now");
        expect(screen.queryByText("Updated every 60 s while voting")).toBeNull();
    });

    it("voting time is over and the regular bars are not met: it will not pass when settled", () => {
        wrap(<TallyPanel model={modelFromChain({...RESPONSE, voting_ended: true, proposal: {...PROPOSAL, yes: "100", no: "300"}}, null, "Club", "DAO_TYPE_STAKE")} formatWeight={(a) => a} />);
        expect(screen.getByTestId("tally-verdict")).toHaveTextContent("When it's settled, this proposal will not pass.");
    });

    it("settled: whether the tally passes", () => {
        const {unmount} = wrap(<TallyPanel model={modelOf({status: "EXECUTED"})} formatWeight={(a) => a} />);
        expect(screen.getByTestId("tally-verdict")).toHaveTextContent("The tally passes.");
        expect(screen.getByTestId("tally-panel")).not.toHaveTextContent("Counted against");
        unmount();
        wrap(<TallyPanel model={modelOf({status: "REJECTED", yes: "100", no: "300"})} formatWeight={(a) => a} />);
        expect(screen.getByTestId("tally-verdict")).toHaveTextContent("The tally does not pass.");
        expect(within(screen.getByTestId("bar-threshold")).getByTestId("bar-met")).toHaveTextContent("Not met");
    });

    it("cancelled: the tally numbers only, with no verdict and no Met / Not met", () => {
        wrap(<TallyPanel model={modelOf({status: "CANCELLED"})} formatWeight={(a) => `${a} HONEY`} />);
        const panel = screen.getByTestId("tally-panel");
        expect(screen.getByTestId("tally-yes")).toHaveTextContent("Yes 300 HONEY");
        expect(within(screen.getByTestId("bar-quorum")).getByTestId("bar-value")).toHaveTextContent("45%");
        expect(screen.queryByTestId("tally-verdict")).toBeNull();
        expect(screen.queryAllByTestId("bar-met")).toHaveLength(0);
        expect(panel).not.toHaveTextContent(/Met|pass/);
        expect(panel).toHaveTextContent("Counted against 1000 HONEY, as of submission.");
    });

    it.each([["5", "5 members"], ["1", "1 member"]])("cancelled on a member list of %s: counted in members", (all, members) => {
        wrap(<TallyPanel model={modelOf({status: "CANCELLED", pinned_denominator: all, yes: "1", no: "0", abstain: "0"}, "DAO_TYPE_STATIC_LIST")} formatWeight={(a) => a} />);
        expect(screen.getByText(`Counted against ${members}, as of submission.`)).toBeInTheDocument();
        expect(screen.queryByTestId("tally-verdict")).toBeNull();
    });
});

describe("WhatItDoes", () => {
    const ctx = {formatCoin: (c: {amount: string; denom: string}) => `${c.amount} ${c.denom}`, nameOf: () => undefined, daoOf: () => undefined};

    it("one numbered card per action in order, with the board's titles, then the raw JSON", () => {
        const actions: MsgAction[] = [
            {type: "send", from: "bze1dao", to: "bze1desk", amount: [{denom: "BZE", amount: "2,000"}], fromDao: true, subDao: null},
            {type: "update_members", add: ["bze1newmember"], remove: []},
        ];
        wrap(<WhatItDoes actions={actions} raw={[{"@type": "a"}, {"@type": "b"}]} memberCount={5} voting status="VOTING" {...ctx} />);
        const cards = screen.getAllByTestId("action");
        expect(cards.map((c) => within(c).getByTestId("action-title").textContent)).toEqual(["Pay from the treasury", "Change the members"]);
        expect(cards[0]).toHaveTextContent(/^1/);
        expect(cards[0]).toHaveTextContent("2,000 BZE");
        expect(cards[1]).toHaveTextContent("Members after: 6. They can vote on proposals submitted after the block they're added in.");
        expect(screen.getByText("Run as the DAO, in this order, in the settle transaction")).toBeInTheDocument();
        expect(JSON.parse(screen.getByTestId("raw-messages-json").textContent ?? "null")).toHaveLength(2);
    });

    it("names what each action does, for the vote-and-settle dialog", () => {
        const effects = actionEffects([
            {type: "send", from: "bze1dao", to: "bze1desk", amount: [{denom: "BZE", amount: "2,000"}], fromDao: true, subDao: null},
            {type: "update_members", add: ["bze1newmember"], remove: []},
            {type: "update_metadata", name: "Hive", description: ""},
        ], ctx);
        expect(effects).toEqual(["2,000 BZE goes to bze1desk", "bze1ne…ember becomes a member", "Edit DAO"]);
    });

    it("titles each action with its one name, the composer's, adding who a handover is about", () => {
        const actions: MsgAction[] = [
            {type: "update_metadata", name: "Hive", description: ""},
            {type: "update_members", add: ["bze1newmember"], remove: []},
            {type: "update_electorate", srIds: ["1"], drDenom: "", drToken: ""},
            {type: "nominate_admin", daoId: "4", nominee: "bze1desk", toVoters: false},
            {type: "nominate_admin", daoId: "4", nominee: "", toVoters: true},
            {type: "withdraw_nomination", daoId: "4"},
        ];
        const names = {...ctx, nameOf: (a: string) => (a === "bze1desk" ? "The desk" : undefined), daoOf: (id: string) => (id === "4" ? {name: "Garden club"} : undefined)};
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={5} voting status="VOTING" {...names} />);
        const titles = screen.getAllByTestId("action").map((c) => within(c).getByTestId("action-title").textContent);
        expect(titles).toEqual([
            "Edit DAO",
            "Change the members",
            "Change who votes",
            "Change admin of Garden club to The desk",
            "Change admin of Garden club to its own voters",
            "Withdraw the pending admin nomination of Garden club",
        ]);
        expect(titles.slice(0, 3)).toEqual([metadataEntry.label, membersEntry.label, electorateEntry.label]);
        expect(titles[3]?.startsWith(nominateEntry.label)).toBe(true);
        expect(titles[5]?.startsWith(withdrawEntry.label)).toBe(true);
    });

    it("an electorate change names its sources, the Denom Reward by the token's ticker and not the raw denom", () => {
        const denom = "factory/bze1x/ualpha";
        const msgs: DaoProposalMessage[] = [{"@type": "/bze.dao.MsgUpdateElectorate", electorate: {sr_ids: ["000000000017"], dr_denom: denom}}];
        const actions = describeMessages(msgs, {daoAddress: "bze1dao", before: null, formatCoin: ctx.formatCoin, tickerOf: (d) => (d === denom ? "ALPHA" : d)});
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={null} voting status="VOTING" {...ctx} />);
        const card = screen.getByTestId("action");
        expect(card).toHaveTextContent("Compounded reward of ALPHA, Simple reward #17");
        expect(card).not.toHaveTextContent(denom);
    });

    it("two members changes chain: the second counts from the first", () => {
        const actions: MsgAction[] = [
            {type: "update_members", add: ["bze1a", "bze1b"], remove: []},
            {type: "update_members", add: [], remove: ["bze1c"]},
        ];
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={5} voting status="VOTING" {...ctx} />);
        const cards = screen.getAllByTestId("action");
        expect(cards[0]).toHaveTextContent("Members after: 7.");
        expect(cards[1]).toHaveTextContent("Members after: 6.");
    });

    it("a finished proposal shows no members figure: today's list already holds its changes", () => {
        wrap(<WhatItDoes actions={[{type: "update_members", add: ["bze1a"], remove: []}]} raw={[]} memberCount={6} voting={false} status="EXECUTED" executed {...ctx} />);
        expect(screen.getByTestId("action")).not.toHaveTextContent("Members after");
        expect(screen.getByTestId("action")).toHaveTextContent("They can vote on proposals submitted after the block they're added in.");
    });

    describe("accepting another DAO's nomination (F7)", () => {
        const accept: MsgAction = {type: "accept_admin", daoId: "9", nominee: "bze1hive"};
        const named = {...ctx, nameOf: (a: string) => (a === "bze1hive" ? "Hive Council" : undefined), daoOf: (id: string) => (id === "9" ? {name: "Wax Works"} : undefined)};

        it("before it runs: Become the admin of <X>, and what that means in one line", () => {
            wrap(<WhatItDoes actions={[accept]} raw={[]} memberCount={null} voting status="VOTING" {...named} />);
            expect(screen.getByTestId("action-title")).toHaveTextContent("Become the admin of Wax Works");
            expect(screen.getByTestId("accept-line")).toHaveTextContent("Proposals of Hive Council will act for Wax Works, its treasury included.");
            expect(screen.getByTestId("action")).not.toHaveTextContent(/1135|stale/i);
        });

        it("after it ran: Became the admin of <X>, linked, with Done", () => {
            wrap(<WhatItDoes actions={[accept]} raw={[]} memberCount={null} voting={false} status="EXECUTED" executed {...named} />);
            expect(screen.getByTestId("action-title")).toHaveTextContent("Became the admin of Wax Works");
            expect(screen.getByTestId("accept-dao-link")).toHaveAttribute("href", "/dao/9");
            expect(screen.getByTestId("accept-done")).toHaveTextContent("Done");
            expect(screen.getByTestId("accept-line")).toHaveTextContent("Wax Works is now a SubDAO of Hive Council.");
        });

        it("a nomination that went out of date: a Stale pill, and what it would have done", () => {
            wrap(<WhatItDoes actions={[accept]} raw={[]} memberCount={null} voting={false} status="EXPIRED" staleAccepts={new Map([["9", {parent: {id: "12", name: "Meadow DAO"}, changed: {id: "12", name: "Meadow DAO"}}]])} {...named} />);
            expect(screen.getByTestId("accept-stale")).toHaveTextContent("Stale");
            expect(screen.getByTestId("accept-line")).toHaveTextContent("Proposals of Hive Council would act for Wax Works, its treasury included.");
        });
    });

    it.each([
        ["VOTING", "What it does if it passes"],
        ["EXECUTED", "What it did"],
        ["EXECUTION_FAILED", "What it tried to do"],
        ["REJECTED", "What it would have done"],
        ["EXPIRED", "What it would have done"],
        ["CANCELLED", "What it would have done"],
    ] as const)("the heading follows the status: %s reads '%s'", (status, heading) => {
        wrap(<WhatItDoes actions={[]} raw={[]} memberCount={null} voting={status === "VOTING"} executed={status === "EXECUTED"} status={status} {...ctx} />);
        expect(within(screen.getByTestId("actions-panel")).getByRole("heading", {level: 2})).toHaveTextContent(new RegExp(`^${heading}$`));
    });

    it("a text-only proposal says so, with no raw JSON", () => {
        wrap(<WhatItDoes actions={[]} raw={[]} memberCount={null} voting status="VOTING" {...ctx} />);
        expect(screen.getByTestId("text-only")).toBeInTheDocument();
        expect(screen.queryByTestId("raw-messages")).toBeNull();
    });
});

describe("WhatItDoes: a SubDAO", () => {
    const ctx = {formatCoin: (c: {amount: string; denom: string}) => `${c.amount} ${c.denom}`, nameOf: (a: string) => (a === "bze1dao" ? "Hive Council" : undefined), daoOf: () => undefined};
    const create: MsgAction = {type: "create_sub_dao", parent: "bze1dao", name: "Bounty Board", daoType: "DAO_TYPE_STAKE", members: 0, sources: 0, rules: "Simple majority"};
    const fee = "50,000 BZE from the treasury; it is burned";

    it("before it runs: Creates SubDAO <name>, its summary, who runs it and the fee", () => {
        wrap(<WhatItDoes actions={[create]} raw={[]} memberCount={null} voting status="VOTING" subDaos={{state: "pending", fee}} {...ctx} />);
        expect(screen.getByTestId("action-title")).toHaveTextContent("Creates SubDAO Bounty Board");
        expect(screen.getByTestId("sub-dao-summary")).toHaveTextContent("Stakers · no voters yet · Simple majority · run by Hive Council");
        expect(screen.getByTestId("sub-dao-fee")).toHaveTextContent("Fee: 50,000 BZE from the treasury; it is burned");
        expect(screen.queryByTestId("sub-dao-done")).toBeNull();
    });

    it("after it runs: Created SubDAO <name>, linked to the new DAO, with Done", () => {
        const second: MsgAction = {...create, name: "Grants Desk"};
        wrap(<WhatItDoes actions={[create, {type: "update_members", add: ["bze1a"], remove: []}, second]} raw={[]} memberCount={null} voting={false} status="EXECUTED" executed subDaos={{state: "executed", fee, created: [{id: "21"}, null]}} {...ctx} />);
        const [first, , last] = screen.getAllByTestId("action");
        expect(within(first).getByTestId("action-title")).toHaveTextContent("Created SubDAO Bounty Board");
        expect(within(first).getByTestId("created-sub-dao-link")).toHaveAttribute("href", "/dao/21");
        expect(within(first).getByTestId("sub-dao-done")).toHaveTextContent("Done");
        expect(within(first).getByTestId("sub-dao-created")).toHaveTextContent("Now listed under SubDAOs on the Overview of Hive Council.");
        // the second one could not be found: no link
        expect(within(last).getByTestId("action-title")).toHaveTextContent("Created SubDAO Grants Desk");
        expect(within(last).queryByTestId("created-sub-dao-link")).toBeNull();
        expect(within(last).getByTestId("sub-dao-created")).toHaveTextContent("Find it under SubDAOs on the Overview of Hive Council.");
    });

    it("when it failed: Not run", () => {
        wrap(<WhatItDoes actions={[create]} raw={[]} memberCount={null} voting={false} status="EXECUTION_FAILED" subDaos={{state: "failed", fee}} {...ctx} />);
        expect(screen.getByTestId("action-title")).toHaveTextContent("Creates SubDAO Bounty Board");
        expect(screen.getByTestId("sub-dao-not-run")).toHaveTextContent("Not run");
    });
});

describe("TimelinePanel and MoneyPanel", () => {
    it("the timeline: Submitted by the proposer with its block, the next step marked, the settle and the retry window still to come", () => {
        wrap(<TimelinePanel data={dataOf({msgs: [{"@type": "/cosmos.bank.v1beta1.MsgSend"}] as never})} nowMs={NOW} />);
        const items = screen.getAllByTestId("timeline-item");
        expect(items.map((i) => i.getAttribute("data-kind"))).toEqual(["submitted", "voting-end", "settle-next", "retry-until"]);
        expect(items[0]).toHaveTextContent("Submitted by bze1proposer");
        expect(within(items[0]).getByTestId("timeline-block")).toHaveTextContent("block 100");
        const block = within(items[0]).getByRole("link", {name: "View block 100 on Explorer"});
        expect(block).toHaveAttribute("href", getExplorerBlockURL(100));
        expect(block).toHaveAttribute("target", "_blank");
        expect(block).toHaveAttribute("data-app", "explorer");
        expect(items.map((i) => i.getAttribute("data-dot"))).toEqual(["done", "next", "later", "later"]);
        expect(items[2]).toHaveTextContent("Settled: counted, and if it passed its actions run");
        expect(items[2]).toHaveTextContent("From 30 Oct, 11:20 UTC, by anyone");
        expect(items[3]).toHaveTextContent(/^If the actions fail, anyone can retryUntil 13 Nov, 11:20 UTC/);
    });

    it("a proposal cancelled before its planned end: the cancel's real day from its block, also after that end has passed", async () => {
        const data = dataOf({status: "CANCELLED" as never});
        const model = {...data.model, outcome: {cancelledHeight: 300, settledHeight: null, settles: []} as unknown as ScanOutcome};
        const blockTime = vi.fn(async () => "2026-10-27T08:00:00Z");
        wrap(<TimelinePanel data={{...data, model}} nowMs={Date.parse("2026-11-05T00:00:00Z")} closeTimes={{blockTime, cancelledHeight: vi.fn(async () => null)}} />);
        const end = () => screen.getAllByTestId("timeline-item").find((i) => i.getAttribute("data-kind") === "voting-end")!;
        await waitFor(() => expect(end()).toHaveTextContent("Cancelled on 27 Oct."));
        expect(end()).toHaveTextContent("Planned voting end (not reached)");
        expect(blockTime).toHaveBeenCalledWith(300);
        const cancelled = screen.getAllByTestId("timeline-item").find((i) => i.getAttribute("data-kind") === "cancelled")!;
        expect(within(cancelled).getByTestId("timeline-time")).toHaveTextContent("27 Oct, 08:00 UTC");
    });

    it("the close time cannot be read (Scan unreachable): today's words, no crash", async () => {
        const data = dataOf({status: "CANCELLED" as never});
        const model = {...data.model, outcome: {cancelledHeight: 300, settledHeight: null, settles: []} as unknown as ScanOutcome};
        const blockTime = vi.fn(async () => null);
        wrap(<TimelinePanel data={{...data, model}} nowMs={NOW} closeTimes={{blockTime, cancelledHeight: vi.fn(async () => null)}} />);
        await waitFor(() => expect(blockTime).toHaveBeenCalled());
        const end = screen.getAllByTestId("timeline-item").find((i) => i.getAttribute("data-kind") === "voting-end")!;
        expect(end).toHaveTextContent("It was cancelled before then.");
    });

    it("Deposit and cost as rows", () => {
        wrap(<MoneyPanel data={dataOf({})} formatCoin={(c) => `${Number(c.amount) / 1e6} BZE`} />);
        expect(screen.getByTestId("money-panel")).toHaveTextContent("Deposit and cost");
        const valueOf = (testId: string) => screen.getByTestId(testId).querySelector("dd")!;
        expect(valueOf("money-deposit").textContent).toBe("9 BZE");
        expect(valueOf("deposit-if-passes").textContent).toBe("Refunded");
        expect(valueOf("deposit-rule").textContent).toBe("Burned");
        expect(within(valueOf("money-cost")).getByText("5 BZE")).toBeInTheDocument();
        expect(screen.getByTestId("money-cost-destination").textContent).toBe("To the DAO's treasury");
        expect(valueOf("money-cost")).not.toHaveTextContent("Never refunded");
    });

    it("the cost has no line beneath it when its destination is not known", () => {
        const data = dataOf({});
        const model = {...data.model, config: {...data.model.config!, cost_destination: null}};
        wrap(<MoneyPanel data={{...data, model}} formatCoin={(c) => `${Number(c.amount) / 1e6} BZE`} />);
        expect(screen.getByTestId("money-cost").querySelector("dd")!.textContent).toBe("5 BZE");
        expect(screen.queryByTestId("money-cost-destination")).toBeNull();
    });
});

describe("WhatItDoes: token messages", () => {
    const DAO = "bze1h0neydaoaccountxxxxxxxxxxxxxxxxxey7q";
    const BOB = "bze1mmdeskxxxxxxxxxxxxxxxxxxxxxxxxxxd3sk";
    const HONEY = "factory/bze1x/uhoney";
    const formatCoin = (c: {amount: string; denom: string}) => `${c.amount} ${c.denom === HONEY ? "HONEY" : c.denom}`;
    const raw = [
        {"@type": "/bze.tokenfactory.MsgChangeAdmin", creator: DAO, denom: HONEY, newAdmin: BOB},
        {"@type": "/bze.tokenfactory.MsgMint", creator: DAO, coins: `500${HONEY}`},
        {"@type": "/bze.tokenfactory.MsgBurn", creator: DAO, coins: `20${HONEY}`},
        {"@type": "/bze.tokenfactory.MsgSetDenomMetadata", creator: DAO, metadata: {base: HONEY, name: "Honey", symbol: "HONEY", description: "Sweet as it gets", uri: "https://example.org/h.png"}},
    ];

    it("each has its own card and title, with the raw JSON still under the cards", () => {
        const actions = describeMessages(raw, {daoAddress: DAO, before: null, formatCoin, tickerOf: (d) => (d === HONEY ? "HONEY" : d)});
        wrap(<WhatItDoes actions={actions} raw={raw} memberCount={null} voting status="VOTING" formatCoin={formatCoin} nameOf={(a) => (a === DAO ? "Honey DAO" : undefined)} daoOf={() => undefined} />);
        const cards = screen.getAllByTestId("action");
        expect(cards.map((c) => within(c).getByTestId("action-title").textContent)).toEqual([
            `Make ${truncateAddress(BOB)} the admin of HONEY`,
            "Mint 500 HONEY to the DAO",
            "Burn 20 HONEY from the DAO",
            "Change HONEY's name / logo / description",
        ]);
        expect(screen.queryByTestId("action-raw")).toBeNull();
        expect(cards[0]).toHaveTextContent("The DAO leaves HONEY's page");
        // a burn's title says it all: the amount and whose tokens they are, with no line under it
        expect(cards[2]).toHaveTextContent("Burn 20 HONEY from the DAO");
        expect(within(cards[2]).queryByTestId("token-detail")).toBeNull();
        expect(cards[3]).toHaveTextContent("It replaces the token's whole metadata");
        expect(cards[3]).toHaveTextContent("Name: Honey");
        expect(cards[3]).toHaveTextContent("Symbol: HONEY");
        expect(cards[3]).toHaveTextContent("URI: https://example.org/h.png");
        expect(cards[3]).toHaveTextContent("Sweet as it gets");
        // the URI is text: never loaded or linked
        expect(cards[3].querySelector("a, img")).toBeNull();
        expect(JSON.parse(screen.getByTestId("raw-messages-json").textContent ?? "null")).toHaveLength(4);
    });

    it("a metadata change of the texts alone says only those", () => {
        const actions: MsgAction[] = [{type: "token_set_metadata", denom: HONEY, token: "HONEY", name: "Sweet", symbol: "HONEY", description: "", uri: "https://example.org/h.png", textsOnly: true}];
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={null} voting status="VOTING" formatCoin={formatCoin} nameOf={() => undefined} daoOf={() => undefined} />);
        const card = screen.getByTestId("action");
        expect(card).toHaveTextContent("Change HONEY's name and description");
        expect(card).toHaveTextContent("Name: Sweet");
        expect(card).not.toHaveTextContent(/Symbol:|URI:|whole metadata/);
    });

    it("a metadata message that changes the symbol says so", () => {
        const actions: MsgAction[] = [{type: "token_set_metadata", denom: HONEY, token: "HONEY", name: "Honey", symbol: "SUGAR", description: "", uri: ""}];
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={null} voting status="VOTING" formatCoin={formatCoin} nameOf={() => undefined} daoOf={() => undefined} />);
        expect(screen.getByTestId("action")).toHaveTextContent("Symbol: SUGAR");
        expect(screen.getByTestId("action")).toHaveTextContent("No description");
    });

    it("minting off and the fees, and a mint's supply before and after while the token is known", () => {
        const actions: MsgAction[] = [
            {type: "token_disable_minting", denom: HONEY, token: "HONEY"},
            {type: "token_set_fees", denom: HONEY, token: "HONEY", fees: {communityPool: "", transferFeePct: "1", gasSurchargePct: "0"}},
            {type: "token_mint", coin: {denom: HONEY, amount: "500"}, to: DAO, subDao: null},
        ];
        const page = (tokenFacts?: (denom: string) => {supply: string; decimals: number; fees: null}) => (
            <WhatItDoes actions={actions} raw={[]} memberCount={null} voting status="VOTING" formatCoin={formatCoin} nameOf={() => undefined} daoOf={() => undefined} tokenFacts={tokenFacts} />
        );
        const {unmount} = wrap(page(() => ({supply: "1000", decimals: 0, fees: null})));
        expect(screen.getAllByTestId("action-title").map((t) => t.textContent)).toEqual(["Turn off minting of HONEY for good", "Change HONEY's fees", "Mint 500 HONEY to the DAO"]);
        expect(screen.getAllByTestId("token-detail").map((t) => t.textContent)).toEqual([
            "Nobody can mint it again", "Transfer fee 1% · Gas surcharge 0% · No community pool", "Supply 1,000 → 1,500",
        ]);
        unmount();
        wrap(page());
        expect(screen.getAllByTestId("token-detail")).toHaveLength(2);
    });

    it("each supply line starts from what the actions before it leave, a SubDAO's included", () => {
        const change = (type: "token_mint" | "token_burn", amount: string): MsgAction => (type === "token_mint"
            ? {type, coin: {denom: HONEY, amount}, to: DAO, subDao: null}
            : {type, coin: {denom: HONEY, amount}, from: DAO, subDao: null});
        const actions: MsgAction[] = [
            change("token_mint", "500"),
            {type: "admin_execute", daoId: "9", actions: [change("token_burn", "200"), change("token_mint", "10")]},
            change("token_mint", "1"),
        ];
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={null} voting status="VOTING" formatCoin={formatCoin} nameOf={() => undefined} daoOf={() => undefined} tokenFacts={() => ({supply: "1000", decimals: 0, fees: null})} />);
        expect(screen.getAllByTestId("token-detail").map((t) => t.textContent)).toEqual(["Supply 1,000 → 1,500", "Supply 1,300 → 1,310", "Supply 1,310 → 1,311"]);
    });

    it("giving the admin up says what ends", () => {
        const actions: MsgAction[] = [{type: "token_change_admin", denom: HONEY, token: "HONEY", newAdmin: ""}];
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={null} voting status="VOTING" formatCoin={formatCoin} nameOf={() => undefined} daoOf={() => undefined} />);
        expect(screen.getByTestId("action-title")).toHaveTextContent("Give up the admin of HONEY");
        expect(screen.getByTestId("action")).toHaveTextContent("Ends minting for good, and every other change");
    });

    it("a metadata change with an empty name and symbol shows no blank label", () => {
        const actions: MsgAction[] = [{type: "token_set_metadata", denom: HONEY, token: "HONEY", name: "", symbol: "", description: "Words only", uri: ""}];
        wrap(<WhatItDoes actions={actions} raw={[]} memberCount={null} voting status="VOTING" formatCoin={formatCoin} nameOf={() => undefined} daoOf={() => undefined} />);
        const card = screen.getByTestId("action");
        expect(card).toHaveTextContent("Words only");
        expect(card).not.toHaveTextContent("Name:");
        expect(card).not.toHaveTextContent("Symbol:");
    });
});
