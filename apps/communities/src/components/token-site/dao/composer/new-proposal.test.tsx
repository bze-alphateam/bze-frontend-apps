import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";
import {render, screen, waitFor, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {WalletState} from "@interchain-kit/core";
import BigNumber from "bignumber.js";
import {type Asset, AssetsContext, type AssetsContextType, BRANDING_TEMPLATES, type Dao, DEFAULT_DENOM_BRANDING} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {ALPHA, ALPHA_ASSET, CLAIMS, CREW, daoReads, daoWrapper, type DaoWorld, proposal, ROOT, WALLET} from "@/test-support/dao";

const BZE_ASSET: Asset = {...ALPHA_ASSET, type: "native", denom: "ubze", name: "BeeZee", ticker: "BZE"};
const HONEY_ASSET: Asset = {...ALPHA_ASSET, denom: "factory/bze1honey/uhoney", name: "Honey", ticker: "HONEY", verified: true};
const ASSETS = [ALPHA_ASSET, BZE_ASSET, HONEY_ASSET];
const TO = "bze1qqqpkg3fxqmnu32v2ddxz6r0we7cfzuju395lw";

interface Sent {
    typeUrl: string;
    value: { title: string; msgs: unknown[] };
}
interface Callbacks {
    onBroadcast?: (hash: string) => void;
    onSuccess?: (response: object) => void;
    onFailure?: (reason: string, details?: object) => void;
}

const sign = vi.fn<(msgs: Sent[], options: Callbacks) => Promise<boolean>>();
const getAsset = (denom: string) => ASSETS.find((asset) => asset.denom === denom);
const denomTicker = (denom: string) => getAsset(denom)?.ticker ?? denom;
let held = "0";
const getBalanceByDenom = (denom: string) => ({denom, amount: new BigNumber(held)});
const toast = {info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn(), clickableSuccess: vi.fn()};
vi.mock("@bze/bze-ui-kit", async (importOriginal) => {
    const kit = await importOriginal<typeof import("@bze/bze-ui-kit")>();
    return {
        ...kit,
        // the other way round than the page shows them: its short list has an order of its own
        BRANDING_TEMPLATES: [...kit.BRANDING_TEMPLATES].reverse(),
        useAssets: () => ({assets: ASSETS, getAsset, denomTicker}),
        useAssetsValue: () => ({denomUsdValue: () => new BigNumber(0)}),
        useBalances: () => ({getBalanceByDenom, isLoading: false}),
        useSDKTx: () => ({tx: sign}),
        useToast: () => ({toast}),
    };
});

const connect = vi.fn();
let wallet: string | undefined;
vi.mock("@interchain-kit/react", () => ({
    useChain: () => ({status: wallet ? WalletState.Connected : WalletState.Disconnected, address: wallet ?? "", connect}),
}));

let query: Record<string, string> = {};
const router = {push: vi.fn(), replace: vi.fn()};
vi.mock("next/navigation", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/navigation")>()),
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams({denom: ALPHA, ...query}),
}));

vi.mock("@/components/ui/color-mode", () => ({
    useColorMode: () => ({colorMode: "dark", setColorMode: vi.fn(), toggleColorMode: vi.fn()}),
}));

// The wizard of a new SubDAO reads the tokens from the app's own context.
const assetsContext = {assetsMap: new Map(ASSETS.map((asset) => [asset.denom, asset])), isLoading: false} as unknown as AssetsContextType;
// The frame has its own tests; the dialogs need its theme.
vi.mock("../../activity/inner-site", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../activity/inner-site")>()),
    InnerSite: ({children}: { children: (asset: Asset) => ReactNode }) => (
        <AssetsContext.Provider value={assetsContext}>
            <TokenSiteTheme kit={DEFAULT_DENOM_BRANDING}>{children(ALPHA_ASSET)}</TokenSiteTheme>
        </AssetsContext.Provider>
    ),
}));

let root: Dao = ROOT;
vi.mock("@/hooks/token-site/useTokenDao", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/token-site/useTokenDao")>()),
    useTokenDao: () => ({tokenDao: {status: "qualifies", dao: root}, isLoading: false, reload: vi.fn()}),
}));

import {TokenSiteTheme} from "../../kit";
import {DaoPage} from "../dao-page";

forbidNetwork();

const path = (extra: Record<string, string> = {}) => `/token/dao?${new URLSearchParams({denom: ALPHA, ...extra})}`;
const user = userEvent.setup();
const button = (name: string | RegExp) => screen.getByRole("button", {name});
const dialog = (name: string) => screen.findByRole("dialog", {name});
const aside = () => screen.getByRole("region", {name: "Before you submit"});

/** Opens the composer; a wallet with stake unless `power` says otherwise. */
async function open({propose = "new", ...search}: Record<string, string> = {}, world: Partial<DaoWorld> = {}) {
    query = {propose, ...search};
    window.history.replaceState(null, "", path(query));
    render(<DaoPage/>, {wrapper: daoWrapper(daoReads({power: {[ROOT.id]: "2500000000"}, ...world}))});
    await screen.findByRole("region", {name: "Before you submit"});
}

/** Picks a row of the "Add an action" picker. */
async function pick(row: string | RegExp) {
    await user.click(button("Add an action"));
    await user.click(within(await dialog("Add an action")).getByRole("button", {name: row}));
}

/** An address goes in as a wallet gives it, not key by key. */
async function paste(box: HTMLElement, text: string) {
    await user.click(box);
    await user.paste(text);
}

async function mint(amount: string) {
    await pick("Mint");
    await user.type(screen.getByRole("textbox", {name: "How many?"}), amount);
    await user.click(button("Add to proposal"));
}

beforeEach(() => {
    wallet = WALLET;
    root = ROOT;
    held = "0";
    window.localStorage.clear();
    for (const fn of [sign, connect, router.push, router.replace, ...Object.values(toast)]) fn.mockReset();
});

describe("a new proposal of a token's DAO", () => {
    it("says what an action does", async () => {
        await open();
        expect(screen.getByRole("heading", {level: 1, name: "New proposal"})).toBeInTheDocument();
        await mint("10000");

        const first = screen.getByRole("group", {name: "Action 1"});
        expect(first).toHaveTextContent("Mint 10,000 ALPHA");
        expect(first).toHaveTextContent("Supply 210,322 → 220,322");
    });

    it("lists the actions in the order they run", async () => {
        await open();
        await mint("10000");
        expect(screen.getByRole("group", {name: "Action 1"})).toHaveTextContent("Mint 10,000 ALPHA");

        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), "500");
        await paste(screen.getByRole("textbox", {name: "To"}), TO);
        await user.click(button("Add to proposal"));
        expect(screen.getByRole("group", {name: "Action 2"})).toHaveTextContent("Pay 500 ALPHA");

        await user.click(button("Move action 2 up"));
        expect(screen.getByRole("group", {name: "Action 1"})).toHaveTextContent("Pay 500 ALPHA");
        await user.click(button("Remove action 1"));
        expect(screen.getAllByRole("group", {name: /^Action/})).toHaveLength(1);
    });

    it("offers what the token allows after the actions before", async () => {
        await open();
        await pick("Turn off minting for good");
        await user.click(button("Add to proposal"));

        await user.click(button("Add an action"));
        const token = within(await dialog("Add an action")).getByRole("group", {name: "Token · ALPHA"});
        expect(within(token).queryByRole("button", {name: "Mint"})).not.toBeInTheDocument();
        expect(within(token).getByRole("button", {name: "Burn"})).toBeInTheDocument();
    });

    it("says why an action can't be added, and adds nothing", async () => {
        await open();
        await pick("Pay from the treasury");
        await user.click(button("Add to proposal"));

        expect(within(await dialog("Pay from the treasury")).getByRole("alert")).toBeInTheDocument();
        expect(screen.queryByRole("group", {name: "Action 1"})).not.toBeInTheDocument();
    });

    it("asks before it drops a form with something in it", async () => {
        await open();
        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), "500");
        await user.keyboard("{Escape}");

        await user.click(within(await dialog("Discard this action?")).getByRole("button", {name: "Keep editing"}));
        expect(screen.getByRole("textbox", {name: "Amount"})).toHaveValue("500");
        await user.keyboard("{Escape}");
        await user.click(button("Discard"));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("closes an untouched form at once", async () => {
        await open();
        await pick("Pay from the treasury");
        await user.keyboard("{Escape}");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("shows the short list of templates first, in its own order", async () => {
        await open();
        await pick("Edit brand kit");
        const templates = within(screen.getByRole("group", {name: "Start from a template"}));
        const names = () => templates.getAllByRole("button").map((item) => item.textContent);
        expect(names()).toEqual(["Honey", "Ocean", "Mint", "Royal", `All ${BRANDING_TEMPLATES.length} templates`]);

        await user.click(templates.getByRole("button", {name: /^All/}));
        expect(names().slice(0, 4)).toEqual(["Honey", "Ocean", "Mint", "Royal"]);
        expect(names()).toHaveLength(BRANDING_TEMPLATES.length);
    });

    it("gives the brand kit a page and comes back to the proposal as it was", async () => {
        await open();
        await user.type(screen.getByRole("textbox", {name: "Title"}), "New colours");
        await pick("Edit brand kit");

        expect(screen.getByRole("heading", {level: 1, name: "Brand kit"})).toBeInTheDocument();
        expect(screen.getByRole("region", {name: "Preview"})).toBeInTheDocument();
        await user.click(button("New proposal"));
        expect(screen.getByRole("textbox", {name: "Title"})).toHaveValue("New colours");
    });
});

describe("the warnings of an action", () => {
    it("says that a payment to the DAO's own account moves nothing", async () => {
        root = {...ROOT, address: TO, admin: TO};
        await open({}, {daos: [root], chain: {getBalances: async () => [{denom: ALPHA, amount: "15000000000"}]}});
        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), "5");
        await paste(screen.getByRole("textbox", {name: "To"}), TO);

        const warning = "The recipient is the DAO's own account: the payment would move nothing.";
        expect(within(await dialog("Pay from the treasury")).getByRole("note")).toHaveTextContent(warning);
        await user.click(button("Add to proposal"));
        expect(within(screen.getByRole("group", {name: "Action 1"})).getByRole("note")).toHaveTextContent(warning);
    });

    it("says that a new name is already another token's", async () => {
        await open();
        await pick("Edit name and description");
        const name = screen.getByRole("textbox", {name: "Name"});
        await user.clear(name);
        await user.type(name, "Honey");

        const warning = "Honey is already the name of HONEY (verified). Holders may confuse the two.";
        expect(within(await dialog("Edit name and description")).getByRole("note")).toHaveTextContent(warning);
        await user.click(button("Add to proposal"));
        expect(within(screen.getByRole("group", {name: "Action 1"})).getByRole("note")).toHaveTextContent(warning);
    });

    it("says once what a new admin of the DAO can do, before and after somebody is named", async () => {
        await open();
        await pick("Change admin");
        const form = within(await dialog("Change admin"));
        const notice = "Once they accept, they can do anything as the DAO, including spending the treasury.";
        expect(form.getByText(notice)).toBeInTheDocument();

        await paste(form.getByRole("textbox", {name: "Nominate as admin"}), TO);
        expect(form.getByText(notice)).toBeInTheDocument();
        expect(form.queryByTestId("action-warning")).not.toBeInTheDocument();
        await user.click(form.getByRole("button", {name: "Add to proposal"}));
        expect(within(screen.getByRole("group", {name: "Action 1"})).getByTestId("action-warning")).toHaveTextContent("An external admin can run any message as the DAO");
    });

    it("still says that another nomination of the DAO is pending", async () => {
        root = {...ROOT, pending_admin: WALLET};
        await open({}, {daos: [root]});
        await pick("Change admin");
        const form = within(await dialog("Change admin"));
        await paste(form.getByRole("textbox", {name: "Nominate as admin"}), TO);
        expect(form.getByTestId("action-warning")).toHaveTextContent("A nomination is already pending");
    });

    it("says what an outside admin of a SubDAO can do", async () => {
        await open({propose: `manage-${CREW.id}`});
        const manage = within(await dialog("Manage Alpha Dev Crew"));
        await user.click(manage.getByRole("tab", {name: "Change admin"}));
        expect(manage.queryByTestId("action-warning")).not.toBeInTheDocument();
        await paste(manage.getByRole("textbox", {name: "New admin"}), TO);

        const warning = "An external admin can run any message as Alpha Dev Crew, including spending its treasury.";
        expect(manage.getByTestId("action-warning")).toHaveTextContent(warning);
        await user.click(manage.getByRole("button", {name: "Add to proposal"}));
        expect(within(screen.getByRole("group", {name: "Action 1"})).getByTestId("action-warning")).toHaveTextContent(warning);
    });

    it("says that nobody can vote without a source, once in the form, once in the SubDAO's list and on the proposal", async () => {
        const stakers: Dao = {...CREW, type: "DAO_TYPE_STAKE", members: [], electorate: {sr_ids: [], dr_denom: ALPHA}};
        await open({propose: `voters-${CREW.id}`}, {daos: [ROOT, stakers]});
        const manage = within(await dialog("Manage Alpha Dev Crew"));
        await user.click(manage.getByRole("checkbox", {name: /Compounded reward/}));

        const warning = "No source is picked: nobody can vote";
        expect(manage.getByText(warning, {exact: false})).toBeInTheDocument();
        await user.click(manage.getByRole("button", {name: "Add to the list"}));
        const signs = "Alpha Dev Crew signs these actions";
        expect(within(manage.getByRole("group", {name: "Action 1"})).getByText(warning, {exact: false})).toBeInTheDocument();
        expect(manage.getAllByText(warning, {exact: false})).toHaveLength(1);
        expect(manage.getByText(signs, {exact: false})).toBeInTheDocument();

        await user.click(manage.getByRole("button", {name: "Edit action 1"}));
        expect(manage.queryByRole("group", {name: "Action 1"})).not.toBeInTheDocument();
        expect(manage.getAllByText(warning, {exact: false})).toHaveLength(1);
        await user.click(manage.getByRole("button", {name: "Cancel"}));
        await user.click(manage.getByRole("button", {name: "Add to proposal"}));
        expect(within(screen.getByRole("group", {name: "Action 1"})).getByText(warning, {exact: false})).toBeInTheDocument();
    });
});

describe("the voting rules", () => {
    it("names a rule in an error as its field does", async () => {
        await open();
        await pick("Change the voting rules");
        const form = within(await dialog("Change the voting rules"));
        const turnout = form.getByRole("textbox", {name: "Turnout"});
        await user.clear(turnout);
        await user.type(turnout, "0");
        expect(form.getByRole("alert")).toHaveTextContent("Turnout must be above 0% and at most 100%.");

        await user.clear(turnout);
        await user.type(turnout, "40");
        const time = form.getByRole("textbox", {name: "Voting time"});
        await user.clear(time);
        await user.type(time, "x");
        expect(form.getByRole("alert")).toHaveTextContent("Voting time must be a number of days.");
    });
});

describe("what the address starts with", () => {
    it("opens a payment once: the address no longer asks for it", async () => {
        await open({propose: "payment"});
        expect(await dialog("Pay from the treasury")).toBeInTheDocument();
        expect(window.location.pathname + window.location.search).toBe(path({propose: "new"}));
    });

    it("runs actions as a SubDAO", async () => {
        await open({propose: `manage-${CREW.id}`});
        const manage = within(await dialog("Manage Alpha Dev Crew"));
        await user.click(manage.getByRole("button", {name: "Add an action"}));
        await user.click(manage.getByRole("button", {name: "Edit DAO"}));
        await user.type(manage.getByRole("textbox", {name: "Name"}), " 2");
        await user.click(manage.getByRole("button", {name: "Add to the list"}));
        await user.click(manage.getByRole("button", {name: "Add to proposal"}));

        expect(screen.getByRole("group", {name: "Action 1"})).toHaveTextContent("As Alpha Dev Crew");
    });

    it("offers no action as a DAO that only names this one as its admin", async () => {
        await open({propose: `manage-${CLAIMS.id}`}, {daos: [ROOT, CREW, CLAIMS]});
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        await user.click(button("Add an action"));
        const picker = await dialog("Add an action");
        expect(picker).toHaveTextContent(CREW.name);
        expect(picker).not.toHaveTextContent(CLAIMS.name);
    });

    it("says whose treasury a SubDAO's payment comes from", async () => {
        const {relations} = daoReads();
        const chain = {...relations.chain, getBalances: async () => [{denom: "ubze", amount: "500000000"}]};
        await open({propose: `manage-${CREW.id}`}, {reads: {relations: {...relations, chain}}});
        const manage = within(await dialog("Manage Alpha Dev Crew"));
        await user.click(manage.getByRole("button", {name: "Add an action"}));
        await user.click(manage.getByRole("button", {name: "Pay from the treasury"}));
        await user.type(manage.getByRole("textbox", {name: "Amount"}), "200");
        await paste(manage.getByRole("textbox", {name: "To"}), TO);
        await user.click(manage.getByRole("button", {name: "Add to the list"}));

        expect(manage.getByRole("group", {name: "Action 1"})).toHaveTextContent(/Pay 200 BZE\s*from Alpha Dev Crew to bze1/);
        await user.click(manage.getByRole("button", {name: "Add to proposal"}));
        expect(screen.getByRole("group", {name: "Action 1"})).toHaveTextContent(/As Alpha Dev Crew: pay 200 BZE\s*to bze1/);
    });

    it("opens the voters of a SubDAO once: coming back to its actions shows the list", async () => {
        await open({propose: `voters-${CREW.id}`});
        const manage = within(await dialog("Manage Alpha Dev Crew"));
        const members = manage.getByRole("group", {name: "Change the members"});
        await user.click(within(members).getByRole("button", {name: "Cancel"}));

        await user.click(manage.getByRole("tab", {name: "Change admin"}));
        await user.click(manage.getByRole("tab", {name: "Run actions"}));
        expect(manage.queryByRole("group", {name: "Change the members"})).not.toBeInTheDocument();
        expect(manage.getByRole("button", {name: "Add an action"})).toBeInTheDocument();
    });

    it("starts the wizard of a new SubDAO", async () => {
        await open({propose: "sub-dao"});
        expect(await dialog("Create a SubDAO")).toBeInTheDocument();
    });

    it("keeps the proposal in the SubDAO it was opened for", async () => {
        await open({dao: CREW.id});
        expect(screen.getByRole("link", {name: "Alpha Dev Crew · proposals"})).toHaveAttribute("href", path({dao: CREW.id, tab: "proposals"}));
        await user.click(button("Add an action"));
        const picker = within(await dialog("Add an action"));
        expect(picker.getByRole("group", {name: "This DAO"})).toBeInTheDocument();
        expect(picker.queryByRole("group", {name: /^Token/})).not.toBeInTheDocument();
    });
});

describe("before you submit", () => {
    const WITH_DEPOSIT: Dao = {...ROOT, config: {...ROOT.config, proposal_deposit: {denom: ALPHA, amount: "50000000000"}}};

    it("asks for a wallet", async () => {
        wallet = undefined;
        await open();
        await user.click(within(aside()).getByRole("button", {name: "Connect wallet"}));
        expect(connect).toHaveBeenCalled();
    });

    it("sends a wallet without a stake to stake first", async () => {
        await open({}, {power: {}});
        await waitFor(() => expect(aside()).toHaveTextContent("Only stakers can propose"));
        expect(within(aside()).getByRole("link", {name: "Stake ALPHA"})).toHaveAttribute("href", expect.stringMatching(/^\/token\?.*#stake$/));
        expect(screen.queryByRole("button", {name: "Submit proposal"})).not.toBeInTheDocument();
    });

    it("says it all to a wallet without a stake: what it takes to propose and what the deposit still needs", async () => {
        root = WITH_DEPOSIT;
        held = "7500000000";
        await open({}, {daos: [root], power: {}});
        await waitFor(() => expect(aside()).toHaveTextContent("Only stakers can propose"));
        expect(aside()).toHaveTextContent("Not enough for the deposit");
        expect(aside()).toHaveTextContent("You hold 7,500 of 50,000 ALPHA.");
    });

    it("says who can propose first, then the deposit, then the treasury", async () => {
        root = WITH_DEPOSIT;
        held = "7500000000";
        await open({}, {daos: [root], power: {}});
        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), "20000");
        await paste(screen.getByRole("textbox", {name: "To"}), TO);
        await user.click(button("Add to proposal"));
        await waitFor(() => expect(aside()).toHaveTextContent(/Only stakers can propose.*Not enough for the deposit.*The treasury may be short/));
    });

    it("says when every place for a proposal is taken", async () => {
        const open10 = Array.from({length: 10}, (_, i) => proposal({id: String(20 + i)}));
        await open({}, {proposals: {[ROOT.id]: open10}});
        expect(aside()).toHaveTextContent("10 of 10 proposals are open");
    });

    it("says what the deposit still needs", async () => {
        root = WITH_DEPOSIT;
        held = "7500000000";
        await open({}, {daos: [root]});
        expect(within(aside()).getByTestId("dao-row-deposit")).toHaveTextContent("50,000 ALPHA");
        expect(aside()).toHaveTextContent("Not enough for the deposit");
        expect(aside()).toHaveTextContent("You hold 7,500 of 50,000 ALPHA.");
        expect(button("Submit proposal")).toBeDisabled();
    });

    it("warns when the treasury holds less than the actions take", async () => {
        await open();
        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), "20000");
        await paste(screen.getByRole("textbox", {name: "To"}), TO);
        await user.click(button("Add to proposal"));
        expect(aside()).toHaveTextContent("Spends 20,000 ALPHA. The treasury holds 15,000 ALPHA. Short by 5,000 ALPHA.");
    });
});

describe("a payment from tokens partly minted here", () => {
    const pay = async (amount: string) => {
        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), amount);
        await paste(screen.getByRole("textbox", {name: "To"}), TO);
        await user.click(button("Add to proposal"));
    };

    it("says what is paid, held, minted and missing", async () => {
        await open();
        await mint("1000");
        await pay("20000");
        expect(aside()).toHaveTextContent("Spends 20,000 ALPHA. The treasury holds 15,000 ALPHA, plus 1,000 minted here. Short by 4,000 ALPHA.");
    });

    it("leaves out a mint that comes after the payment", async () => {
        await open();
        await pay("20000");
        await mint("1000");
        expect(aside()).toHaveTextContent("Spends 20,000 ALPHA. The treasury holds 15,000 ALPHA. Short by 5,000 ALPHA.");
    });

    it("says how much of a mint helps when only a later payment can use it", async () => {
        await open();
        await pay("20000");
        await mint("1000");
        await pay("500");
        expect(aside()).toHaveTextContent("Spends 20,500 ALPHA. The treasury holds 15,000 ALPHA; 500 ALPHA of the mint helps cover it. Short by 5,000 ALPHA.");
    });
});

describe("submitting", () => {
    const submit = async () => {
        await user.type(screen.getByRole("textbox", {name: "Title"}), "Mint some more");
        await mint("10000");
        await user.click(button("Submit proposal"));
    };
    const events = [{type: "bze.dao.EventProposalSubmitted", attributes: [{key: "id", value: '"31"'}]}];

    it("opens the new proposal once it landed", async () => {
        sign.mockImplementation(async (_msgs, {onBroadcast, onSuccess}) => {
            onBroadcast?.("AB");
            onSuccess?.({txhash: "AB", events});
            return true;
        });
        await open();
        await submit();

        await waitFor(() => expect(router.push).toHaveBeenCalledWith(path({proposal: "31"})));
        expect(router.push).toHaveBeenCalledTimes(1);
        const [[msg]] = sign.mock.calls[0];
        expect(msg.typeUrl).toBe("/bze.dao.MsgSubmitProposal");
        expect(msg.value.title).toBe("Mint some more");
        expect(msg.value.msgs).toHaveLength(1);
    });

    it("can be tried again after a refusal", async () => {
        sign.mockImplementation(async (_msgs, {onFailure}) => {
            onFailure?.("Rejected in the wallet", {stage: "sign"});
            return false;
        });
        await open();
        await submit();

        expect(await screen.findByTestId("submit-failed")).toHaveTextContent("Rejected in the wallet");
        expect(button("Submit proposal")).toBeEnabled();
        expect(router.push).not.toHaveBeenCalled();
    });

    it("never sends twice while a transaction may still land, and finds it", async () => {
        sign.mockImplementation(async (_msgs, {onBroadcast, onFailure}) => {
            onBroadcast?.("AB");
            onFailure?.("No answer in time", {stage: "timeout", txHash: "AB"});
            return false;
        });
        await open({}, {reads: {transactions: {landing: async () => "landed", events: async () => events}}});
        await submit();

        const panel = await screen.findByTestId("submit-unconfirmed");
        expect(button("Submit proposal")).toBeDisabled();
        await user.click(within(panel).getByRole("button", {name: "Check again"}));
        await waitFor(() => expect(router.push).toHaveBeenCalledWith(path({proposal: "31"})));
    });
});
