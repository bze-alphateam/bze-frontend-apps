import {expect, type MockNetwork, test} from "./support/mock-network";

// The token's DAO on its site. The recorded tokens are administered by a plain account, so these specs
// answer with made-up DAOs: NOAD's admin becomes the account of a DAO its stakers vote in, which runs a
// member list and a DAO nobody votes in yet.

const NOAD = "factory/bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l/noadmin";
const COUNCIL = "bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l";
const CREW = "bze1qpnpkg3fxqmnu32v2ddxz6r0we7cfzuju9qjws";
const GRANTS = "bze1qp5pkg3fxqmnu32v2ddxz6r0we7cfzuje6lt2s";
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

const proposal = () => {
    const now = Math.floor(Date.now() / 1000);
    return {
        id: "20", dao_id: "7", proposer: MEMBERS[0], title: "Pay for the server", summary: "", msgs: [], expedited: false, status: "VOTING",
        submit_height: "100", submit_time: String(now - 3600), voting_end: String(now + 14.5 * 3600), pinned_config: CONFIG,
        pinned_electorate: council.electorate, pinned_denominator: "20000000", pinned_deposit: null, yes: "8000000", no: "2000000", abstain: "0",
        cleanup_cursor: "0",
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
    for (const item of [council, ...subDaos] as (typeof council & { id: string; address: string })[]) {
        const isCouncil = item.address === COUNCIL;
        lcd(`/bze/dao/dao/${item.id}`, {dao: item});
        lcd(`/bze/dao/dao_by_address/${item.address}`, {dao: item});
        lcd(`/bze/dao/dao_controller/${item.id}`, {controller: COUNCIL, end_reason: "SELF_OWNED", path: isCouncil ? [COUNCIL] : [item.address, COUNCIL]});
        lcd(`/bze/dao/proposals/${item.id}`, {proposals: isCouncil ? [proposal()] : [], pagination: LAST_PAGE}, {statuses: "VOTING", "pagination.limit": "50"});
        lcd(`/bze/dao/daos_by_admin/${item.address}`, {daos: isCouncil ? [council, ...subDaos] : [], pagination: LAST_PAGE}, {"pagination.limit": "100"});
        lcd(
            `/cosmos/bank/v1beta1/spendable_balances/${item.address}`,
            {balances: isCouncil ? [{denom: NOAD, amount: "15000000000"}] : [], pagination: LAST_PAGE},
            ALL_IN_ONE_PAGE,
        );
        lcd(`/bze/rewards/denom_reward_participations/${item.address}`, {list: [], pagination: LAST_PAGE}, ALL_IN_ONE_PAGE);
        network.use("scan", {
            path: "/api/scan/daos",
            query: {admin: item.address, limit: "50"},
            status: 200,
            body: {
                items: isCouncil ? subDaos.map((sub) => ({...sub, type: "static_list", self_governed: false, created_time: null, proposals_open: 0})) : [],
                next_cursor: null,
                supported: true,
            },
        });
    }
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

test("the DAO page has an Overview, a Treasury and a SubDAOs tab", async ({page, network}) => {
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
