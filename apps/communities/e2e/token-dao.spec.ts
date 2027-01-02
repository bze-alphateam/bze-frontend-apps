import {expect, type MockNetwork, test} from "./support/mock-network";

// The token's DAO on its site. The recorded tokens are administered by a plain account, so these specs
// answer with made-up DAOs: NOAD's admin becomes the account of a DAO its stakers vote in, which runs a
// member list and a DAO nobody votes in yet.

const NOAD = "factory/bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l/noadmin";
const COUNCIL = "bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l";
const CREW = "bze1qpnpkg3fxqmnu32v2ddxz6r0we7cfzuju9qjws";
const GRANTS = "bze1qp5pkg3fxqmnu32v2ddxz6r0we7cfzuje6lt2s";
const CLAIMS = "bze1qp3pkg3fxqmnu32v2ddxz6r0we7cfzuj335hss";
const MEMBERS = ["bze1qqqpkg3fxqmnu32v2ddxz6r0we7cfzuju395lw", "bze1qqq3kg3fxqmnu32v2ddxz6r0we7cfzujuzps7g"];
const TX = "EDA31BBD24F96E51707CCC623670317FDE5AE23DC5F9EEB46E8B224AB159B3C0";

const tokenPage = `/token?denom=${encodeURIComponent(NOAD)}`;
const daoPage = (extra: Record<string, string> = {}) => `/token/dao?${new URLSearchParams({denom: NOAD, ...extra})}`;

const ALL_IN_ONE_PAGE = {
    "pagination.count_total": "false", "pagination.key": "", "pagination.offset": "0", "pagination.limit": "500", "pagination.reverse": "false",
};
const LAST_PAGE = {next_key: null, total: "0"};

const CONFIG = {
    min_quorum: "0.334000000000000000", threshold: "0.500000000000000000", voting_period: "172800s", allow_expedite: false, expedited_period: "0s",
    expedite_quorum: "0.000000000000000000", expedite_threshold: "0.000000000000000000", open_submission: false, proposal_cost: null,
    proposal_deposit: null, deposit_refund_policy: "ALWAYS", cost_destination: "TREASURY", kept_deposit_destination: "TREASURY",
};
const dao = (over: object) => ({
    pending_admin: "", description: "", config: CONFIG, members: [], electorate: null, created_at: "1793000000", admin_seq: "0", pending_admin_seq: "0", ...over,
});

const council = dao({
    id: "7", address: COUNCIL, admin: COUNCIL, type: "DAO_TYPE_STAKE", name: "NOAD Council", description: "Looks after NOAD.",
    electorate: {sr_ids: [], dr_denom: NOAD},
});
const crew = dao({id: "8", address: CREW, admin: COUNCIL, type: "DAO_TYPE_STATIC_LIST", name: "NOAD Dev Crew", members: MEMBERS});
const grants = dao({id: "9", address: GRANTS, admin: COUNCIL, type: "DAO_TYPE_STAKE", name: "NOAD Grants", electorate: {sr_ids: [], dr_denom: ""}});

/** Names the council as its admin, which never agreed: one of the members created it. */
const claims = dao({id: "12", address: CLAIMS, admin: COUNCIL, type: "DAO_TYPE_STATIC_LIST", name: "Official NOAD Fund", members: MEMBERS});

const proposal = () => {
    const now = Math.floor(Date.now() / 1000);
    return {
        id: "20", dao_id: "7", proposer: MEMBERS[0], title: "Pay for the server", summary: "One year of hosting.",
        msgs: [{"@type": "/cosmos.bank.v1beta1.MsgSend", from_address: COUNCIL, to_address: MEMBERS[1], amount: [{denom: NOAD, amount: "500000000"}]}], expedited: false, status: "VOTING",
        submit_height: "100", submit_time: String(now - 3600), voting_end: String(now + 14.5 * 3600), pinned_config: CONFIG,
        pinned_electorate: council.electorate, pinned_denominator: "20000000", pinned_deposit: null, yes: "8000000", no: "2000000", abstain: "0",
        cleanup_cursor: "0",
    };
};

/** The same proposal as BZE Scan lists it. */
const scanProposal = () => {
    const {id, dao_id, title, proposer, expedited, submit_time, voting_end, yes, no, abstain, pinned_denominator} = proposal();
    const iso = (seconds: string) => new Date(Number(seconds) * 1000).toISOString();
    return {
        id: Number(id), dao_id: Number(dao_id), title, status: "voting", proposer, proposer_label: null, expedited, submit_time: iso(submit_time), voting_end: iso(voting_end),
        yes, no, abstain, denominator: pinned_denominator, settled_height: null, message_types: ["/cosmos.bank.v1beta1.MsgSend"],
    };
};

function answerWithDaos(network: MockNetwork) {
    const lcd = (path: string, body: unknown, query: Record<string, string> = {}) => network.use("lcd", {path, query, status: 200, body});

    lcd("/bze/dao/params", {params: {
        max_sr_per_dao: "5", max_static_members: "128", max_open_proposals: "10", max_msgs_per_proposal: "16", max_proposal_bytes: "20000",
        max_title_len: "140", max_summary_len: "5000", min_voting_period: "3600s", max_voting_period: "7776000s", execution_window: "1209600s",
        cleanup_batch_size: "100", dao_creation_fee: {denom: "ubze", amount: "50000000000"}, dao_creation_fee_destination: "burner",
        min_electorate_lock_days: 5, min_expedite_delay: "86400s",
    }});
    const subDaos = [crew, grants];
    const administered = [...subDaos, claims];
    for (const item of [council, ...administered] as (typeof council & { id: string; address: string })[]) {
        const isCouncil = item.address === COUNCIL;
        lcd(`/bze/dao/dao/${item.id}`, {dao: item});
        lcd(`/bze/dao/dao_by_address/${item.address}`, {dao: item});
        lcd(`/bze/dao/dao_controller/${item.id}`, {controller: COUNCIL, end_reason: "SELF_OWNED", path: isCouncil ? [COUNCIL] : [item.address, COUNCIL]});
        lcd(`/bze/dao/proposals/${item.id}`, {proposals: isCouncil ? [proposal()] : [], pagination: LAST_PAGE}, {statuses: "VOTING", "pagination.limit": "50"});
        lcd(`/bze/dao/daos_by_admin/${item.address}`, {daos: isCouncil ? [council, ...administered] : [], pagination: LAST_PAGE}, {"pagination.limit": "100"});
        lcd(
            `/cosmos/bank/v1beta1/spendable_balances/${item.address}`,
            {balances: isCouncil ? [{denom: NOAD, amount: "15000000000"}] : [], pagination: LAST_PAGE},
            ALL_IN_ONE_PAGE,
        );
        lcd(`/bze/rewards/denom_reward_participations/${item.address}`, {list: [], pagination: LAST_PAGE}, ALL_IN_ONE_PAGE);
        // the token-control check (BFE-106) reads the grants every DAO on the admin chain gave
        lcd(`/cosmos/authz/v1beta1/grants/granter/${item.address}`, {grants: [], pagination: LAST_PAGE}, {"pagination.limit": "100"});
        network.use("scan", {
            path: "/api/scan/daos",
            query: {admin: item.address, limit: "50"},
            status: 200,
            body: {
                items: isCouncil ? administered.map((sub) => ({...sub, type: "static_list", self_governed: false, created_time: null, proposals_open: 0})) : [],
                next_cursor: null,
                supported: true,
            },
        });
    }
    const scan = (path: string, body: unknown, query: Record<string, string> = {}) => network.use("scan", {path: `/api/scan/${path}`, query, status: 200, body});
    for (const {id} of [council, ...subDaos] as (typeof council & { id: string })[]) {
        const isCouncil = id === "7";
        scan(`daos/${id}`, {id: Number(id), proposals_open: isCouncil ? 1 : 0, proposals_total: isCouncil ? 5 : 0});
    }
    const firstPage = {page: "1", limit: "20"};
    // Who created each DAO: the council's proposal #19 the two it runs, a member the third.
    const createdBy = (id: string, message: unknown) => scan(`daos/${id}/history`, {
        items: [{height: 90, tx_index: 0, msg_index: 0, seq: 0, type: "EventDaoCreated", attrs: {id, admin: COUNCIL}, tx_hash: TX, time: "2026-10-26T00:00:00Z", message, proposal_id: null}],
        next_cursor: null, total: 1,
    }, {...firstPage, include: "proposals"});
    for (const id of ["8", "9"]) createdBy(id, {sender: MEMBERS[0], proposal_id: "19"});
    createdBy("12", {creator: MEMBERS[0], admin: COUNCIL, name: "Official NOAD Fund", config: CONFIG});
    scan("dao-proposals/19", {id: 19, dao_id: 7, status: "executed", msgs: ["NOAD Dev Crew", "NOAD Grants"].map((name) => ({"@type": "/bze.dao.MsgCreateDao", creator: COUNCIL, admin: COUNCIL, name}))});
    const statusCounts = {voting: 1, executed: 3, rejected: 1};
    scan("daos/7/proposals", {items: [scanProposal()], next_cursor: null, total: 1, status_counts: statusCounts}, firstPage);
    scan("daos/7/proposals", {items: [], next_cursor: null, total: 0, status_counts: statusCounts}, {status: "cancelled", ...firstPage});
    lcd("/bze/dao/proposal/20", {proposal: proposal(), voting_ended: false, retry_deadline: "0", expedite_settleable: false});
    scan("dao-proposals/20", {
        ...scanProposal(), dao: {id: 7, name: "NOAD Council", type: "stake"}, summary: "", msgs: [], submit_height: 100, submit_tx_hash: TX, pinned_config: CONFIG,
        voting_ended: false, expedite_settleable: false, retry_deadline: null, settled_tx_hash: null, expedited_early: null, executed: null, execution_error: null,
        deposit_refunded: null, deposit_destination: null, deposit_amount: null, cancelled_height: null, cleaned_height: null, votes_count: 1,
        weight_denom: {denom: NOAD, symbol: "NOAD", exponent: 6}, checks: null,
    });
    scan("dao-proposals/20/votes", {
        items: [{
            voter: MEMBERS[0], voter_label: null, option: "YES", weight: "8000000", effective_weight: "8000000", height: 150, tx_hash: TX, time: "2026-12-28T10:00:00Z",
        }],
        next_cursor: null, weight_denom: null, total: 1, option_counts: {yes: 1, no: 0, abstain: 0},
    }, firstPage);
    network.use("scan", {
        path: `/api/scan/accounts/${COUNCIL}/activity`,
        query: {page: "1", limit: "20"},
        status: 200,
        body: {
            items: [{
                time: "2026-11-12T09:00:00Z", height: 120, tx_index: 0, tx_hash: TX, kind: "transfer", category: "received", is_signer: false, success: true,
                counterparty: {address: MEMBERS[0], label: null, moniker: null}, deltas: [{denom: NOAD, amount: "15000000000", symbol: "NOAD", exponent: 6}],
                msg_types: ["/cosmos.bank.v1beta1.MsgSend"], details: null, fee: null,
            }],
            next_cursor: null,
            total: 1,
        },
    });
}

test("a token whose admin is no DAO has no DAO section, no link and says so on the DAO page", async ({page}) => {
    await page.goto(tokenPage);
    await expect(page.getByTestId("supply-control")).toHaveText(/^Admin bze1z3/);
    await expect(page.locator("#dao")).toHaveCount(0);
    await expect(page.locator("header").getByRole("link", {name: "DAO", exact: true})).toHaveCount(0);

    await page.goto(daoPage());
    await expect(page.getByRole("heading", {level: 1, name: "NOAD has no DAO"})).toBeVisible();
});

test("only the token's admin can create its DAO", async ({page}) => {
    await page.goto(daoPage({create: "new"}));

    await expect(page.getByRole("heading", {level: 1, name: "Create a DAO for NOAD"})).toBeVisible();
    await expect(page.getByRole("heading", {name: "Only NOAD's admin can do this"})).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await page.getByRole("link", {name: "Back to NOAD"}).click();
    await expect(page).toHaveURL(tokenPage);
});

test("a token with a DAO needs no other one", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(daoPage({create: "new"}));

    await expect(page.getByRole("heading", {name: "NOAD already has a DAO"})).toBeVisible();
    await page.getByRole("link", {name: "Open the DAO"}).click();
    await expect(page.getByRole("heading", {level: 1, name: "NOAD Council"})).toBeVisible();
});

test("the token page sums up the DAO its stakers vote in, right under Stake", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(tokenPage);

    const section = page.locator("#dao");
    await expect(section.getByRole("heading", {level: 2, name: "NOAD Council"})).toBeVisible();
    await expect(section.getByTestId("dao-stat-open")).toContainText("1");
    await expect(section.getByTestId("dao-stat-subdaos")).toContainText("2");
    await expect(section.getByTestId("dao-stat-power").getByRole("button", {name: "Connect"})).toBeVisible();
    await expect(section.getByTestId("open-proposal")).toContainText("Ends in 14 hours · 80% yes · 50% turnout");
    await expect(page.locator("#stake + #dao")).toHaveCount(1);
    await expect(page.locator("header").getByRole("link", {name: "DAO", exact: true})).toHaveAttribute("href", "#dao");

    await section.getByRole("link", {name: "Open the DAO"}).first().click();
    await expect(page.getByRole("heading", {level: 1, name: "NOAD Council"})).toBeVisible();
    await expect(page).toHaveURL(daoPage());
});

test("the DAO page has an Overview, a Proposals, a Treasury and a SubDAOs tab", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(daoPage());

    const tabs = page.getByRole("navigation", {name: "DAO"});
    await expect(tabs.getByRole("link", {name: "Overview"})).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("region", {name: "Open proposals"})).toContainText("Pay for the server");
    await expect(page.getByRole("region", {name: "Who votes"})).toContainText("Holders pool");
    await expect(page.getByRole("region", {name: "Rules"})).toContainText("33.4%");

    await tabs.getByRole("link", {name: "Treasury"}).click();
    await expect(page.getByRole("region", {name: "Balance"})).toContainText("15,000");
    const row = page.getByTestId("treasury-row");
    await expect(row).toContainText("+15,000 NOAD");
    await expect(row).toHaveAttribute("href", `/token/tx?${new URLSearchParams({denom: NOAD, hash: TX})}`);

    await tabs.getByRole("link", {name: /SubDAOs/}).click();
    await expect(page.getByRole("article")).toHaveCount(2);
    await expect(page.getByRole("article", {name: "NOAD Grants"})).toContainText("No voters yet");
});

test("the Proposals tab lists the proposals and keeps its filter in the address", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(daoPage());
    const tab = page.getByRole("navigation", {name: "DAO"}).getByRole("link", {name: /Proposals/});
    await expect(tab).toContainText("1/5");
    await tab.click();

    const list = page.getByRole("region", {name: "Proposals"});
    await expect(list.getByTestId("proposal-row")).toContainText("#20");
    await expect(list.getByTestId("proposal-row")).toContainText("Pay for the server");
    await expect(list.getByRole("button", {name: "All 5"})).toHaveAttribute("aria-pressed", "true");
    await list.getByRole("button", {name: "Cancelled 0"}).click();
    await expect(list.getByText("No proposals with this status")).toBeVisible();
    await expect(page).toHaveURL(daoPage({tab: "proposals", status: "cancelled"}));
});

test("a proposal has its own page on the token's site", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(tokenPage);
    await page.getByTestId("open-proposal").getByRole("link", {name: "Pay for the server"}).click();

    await expect(page.getByRole("heading", {level: 1, name: "Pay for the server"})).toBeVisible();
    await expect(page).toHaveURL(daoPage({proposal: "20"}));
    await expect(page.getByTestId("proposal-action")).toContainText("Pay 500 NOAD");
    await expect(page.getByRole("region", {name: "Summary"})).toContainText("One year of hosting.");
    await expect(page.getByRole("region", {name: "Tally"})).toContainText("10 of 20 NOAD voted");
    await expect(page.getByTestId("tally-verdict")).toHaveText("If voting ended now, it would pass.");
    await expect(page.getByTestId("vote-row")).toContainText("8 NOAD");
    await expect(page.getByRole("region", {name: "Your vote"}).getByRole("button", {name: "Connect to vote"})).toBeVisible();
    await expect(page.getByTestId("step-submitted").getByRole("link")).toHaveAttribute("href", `/token/tx?${new URLSearchParams({denom: NOAD, hash: TX})}`);

    await page.getByRole("link", {name: "NOAD Council · proposals"}).click();
    await expect(page.getByTestId("proposal-row")).toHaveCount(1);
});

test("a phone shows the vote first and the proposals as cards", async ({page, network}) => {
    await page.setViewportSize({width: 390, height: 844});
    answerWithDaos(network);
    await page.goto(daoPage({tab: "proposals"}));
    await page.getByTestId("proposal-card").click();

    const vote = page.getByRole("region", {name: "Your vote"});
    await expect(vote).toBeVisible();
    const top = async (name: string) => (await page.getByRole("region", {name}).boundingBox())!.y;
    expect((await vote.boundingBox())!.y).toBeLessThan(await top("Tally"));
    expect(await top("Tally")).toBeLessThan(await top("What it does if it passes"));
    expect(await top("What it does if it passes")).toBeLessThan(await top("Votes"));
});

test("another DAO's proposal has no page on the token's site", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(daoPage({dao: "8", proposal: "20"}));

    await expect(page.getByRole("heading", {level: 1, name: "This is not a proposal of NOAD Dev Crew"})).toBeVisible();
});

test("a SubDAO opens on the same page and leads back to the DAO that runs it", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(daoPage({tab: "subdaos"}));
    await page.getByRole("link", {name: "Open NOAD Dev Crew"}).click();

    await expect(page.getByRole("heading", {level: 1, name: "NOAD Dev Crew"})).toBeVisible();
    await expect(page).toHaveURL(daoPage({dao: "8"}));
    await expect(page.getByRole("region", {name: "Who votes"})).toContainText("2 members");

    await page.getByRole("region", {name: "NOAD Dev Crew"}).getByRole("link", {name: "NOAD Council"}).first().click();
    await expect(page.getByRole("heading", {level: 1, name: "NOAD Council"})).toBeVisible();
});

test("a DAO that only names the token's DAO as its admin is not on the site", async ({page, network}) => {
    answerWithDaos(network);
    await page.goto(daoPage({tab: "subdaos"}));
    await expect(page.getByRole("article")).toHaveCount(2);
    await expect(page.getByRole("navigation", {name: "DAO"}).getByRole("link", {name: /SubDAOs/})).toContainText("2");
    await expect(page.getByText("Official NOAD Fund")).toHaveCount(0);

    await page.goto(daoPage({dao: "12"}));
    await expect(page.getByRole("heading", {level: 1, name: "This is not one of NOAD's DAOs"})).toBeVisible();
    await expect(page.getByText("Official NOAD Fund")).toHaveCount(0);
});

test("without BZE Scan no DAO is shown as a SubDAO", async ({page, network}) => {
    answerWithDaos(network);
    for (const id of ["8", "9", "12"]) {
        network.use("scan", {path: `/api/scan/daos/${id}/history`, query: {page: "1", limit: "20", include: "proposals"}, status: 502, body: {error: {code: "upstream_error", message: "BZE Scan unavailable"}}});
    }
    await page.goto(daoPage({tab: "subdaos"}));
    await expect(page.getByText("Couldn't load the SubDAOs.")).toBeVisible({timeout: 15_000});
    await expect(page.getByRole("article")).toHaveCount(0);

    await page.goto(daoPage({dao: "8"}));
    await expect(page.getByText("Couldn't check if this is one of NOAD's DAOs.")).toBeVisible({timeout: 15_000});
    await expect(page.getByRole("button", {name: "Retry"})).toBeVisible();
});

/** What the composer reads besides the DAO's page. */
function answerComposer(network: MockNetwork) {
    const lcd = (path: string, body: unknown, query: Record<string, string> = {}) => network.use("lcd", {path, query, status: 200, body});
    lcd(`/bze/dao/daos_by_admin/${COUNCIL}`, {daos: [council, crew, grants, claims], pagination: LAST_PAGE}, {"pagination.limit": "50"});
    lcd("/bze/rewards/all_staking_rewards", {list: [], pagination: LAST_PAGE}, ALL_IN_ONE_PAGE);
    for (const address of [COUNCIL, GRANTS]) lcd(`/bze/rewards/staking_reward_participant/${address}`, {list: [], pagination: LAST_PAGE}, ALL_IN_ONE_PAGE);
    network.use("scan", {path: "/api/scan/daos", query: {pending_admin: COUNCIL, limit: "20"}, status: 200, body: {items: [], next_cursor: null, supported: true}});
    // The council's account is the admin of every recorded factory token.
    for (const name of ["noadmin", "testusd", "uxfct", "vidulum"]) {
        const denom = `factory/${COUNCIL}/${name}`;
        lcd("/cosmos/bank/v1beta1/supply/by_denom", {amount: {denom, amount: "1000000000"}}, {denom});
    }
}

test("a new proposal takes actions and waits for a wallet", async ({page, network}) => {
    answerWithDaos(network);
    answerComposer(network);
    await page.goto(daoPage());
    await page.getByRole("region", {name: "Open proposals"}).getByRole("link", {name: "New proposal"}).click();
    await expect(page.getByRole("heading", {level: 1, name: "New proposal"})).toBeVisible();
    await expect(page).toHaveURL(daoPage({propose: "new"}));

    await page.getByRole("textbox", {name: "Title"}).fill("Pay for the server");
    await page.getByRole("button", {name: "Add an action"}).click();
    await page.getByRole("dialog", {name: "Add an action"}).getByRole("button", {name: "Pay from the treasury"}).click();

    const form = page.getByRole("dialog", {name: "Pay from the treasury"});
    await form.getByRole("textbox", {name: "Amount"}).fill("500");
    await form.getByRole("textbox", {name: "To"}).fill(MEMBERS[1]);
    await form.getByRole("button", {name: "Add to proposal"}).click();
    await expect(page.getByRole("group", {name: "Action 1"})).toContainText("Pay 500 NOAD");

    const aside = page.getByRole("region", {name: "Before you submit"});
    await expect(aside).toContainText("1 of 10");
    await expect(aside.getByRole("button", {name: "Connect wallet"})).toBeVisible();
    await expect(aside.getByRole("button", {name: "Submit proposal"})).toHaveCount(0);
});

test("a proposal that acts for a SubDAO opens from the SubDAOs tab", async ({page, network}) => {
    answerWithDaos(network);
    answerComposer(network);
    // The form looks up whether the nominee is a DAO: this one is a plain account.
    network.use("lcd", {path: `/bze/dao/dao_by_address/${MEMBERS[1]}`, status: 404, body: {code: 5, message: "dao not found: key not found", details: []}});
    await page.goto(daoPage({tab: "subdaos"}));
    await page.getByRole("link", {name: "Manage NOAD Dev Crew by proposal"}).click();

    const manage = page.getByRole("dialog", {name: "Manage NOAD Dev Crew"});
    await expect(manage).toBeVisible();
    await expect(page).toHaveURL(daoPage({propose: "new"}));

    const warning = "An external admin can run any message as NOAD Dev Crew";
    await manage.getByRole("tab", {name: "Change admin"}).click();
    await manage.getByRole("textbox", {name: "New admin"}).fill(MEMBERS[1]);
    await expect(manage).toContainText(warning);
    await manage.getByRole("button", {name: "Add to proposal"}).click();
    await expect(page.getByRole("group", {name: "Action 1"})).toContainText(warning);
});
