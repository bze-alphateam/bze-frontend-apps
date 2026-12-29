import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";
import {render, screen, waitFor, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {WalletState} from "@interchain-kit/core";
import BigNumber from "bignumber.js";
import type {Asset, Dao} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {ALPHA, ALPHA_ASSET, CREW, daoReads, daoWrapper, type DaoWorld, proposal, ROOT, WALLET} from "@/test-support/dao";

const BZE_ASSET: Asset = {...ALPHA_ASSET, type: "native", denom: "ubze", name: "BeeZee", ticker: "BZE"};
const ASSETS = [ALPHA_ASSET, BZE_ASSET];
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
vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useAssets: () => ({assets: ASSETS, getAsset, denomTicker}),
    useAssetsValue: () => ({denomUsdValue: () => new BigNumber(0)}),
    useBalances: () => ({getBalanceByDenom, isLoading: false}),
    useSDKTx: () => ({tx: sign}),
    useToast: () => ({toast}),
}));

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

vi.mock("../../activity/inner-site", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../activity/inner-site")>()),
    InnerSite: ({children}: { children: (asset: Asset) => ReactNode }) => <>{children(ALPHA_ASSET)}</>,
}));

let root: Dao = ROOT;
vi.mock("@/hooks/token-site/useTokenDao", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/token-site/useTokenDao")>()),
    useTokenDao: () => ({tokenDao: {status: "qualifies", dao: root}, isLoading: false, reload: vi.fn()}),
}));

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
    it("lists each action with what it does, in the order they run", async () => {
        await open();
        expect(screen.getByRole("heading", {level: 1, name: "New proposal"})).toBeInTheDocument();
        await mint("10000");

        const first = screen.getByRole("group", {name: "Action 1"});
        expect(first).toHaveTextContent("Mint 10,000 ALPHA");
        expect(first).toHaveTextContent("Supply 210,322 → 220,322");

        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), "500");
        await user.type(screen.getByRole("textbox", {name: "To"}), TO);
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

    it("starts the wizard of a new SubDAO", async () => {
        await open({propose: "sub-dao"});
        expect(await dialog("Create a SubDAO")).toBeInTheDocument();
    });

    it("keeps the proposal in the SubDAO it was opened for", async () => {
        await open({dao: CREW.id});
        expect(screen.getByRole("link", {name: "Alpha Dev Crew · proposals"})).toHaveAttribute("href", path({dao: CREW.id, tab: "proposals"}));
        await user.click(button("Add an action"));
        expect(within(await dialog("Add an action")).queryByRole("group", {name: /^Token/})).not.toBeInTheDocument();
    });
});

describe("before you submit", () => {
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

    it("says when every place for a proposal is taken", async () => {
        const open10 = Array.from({length: 10}, (_, i) => proposal({id: String(20 + i)}));
        await open({}, {proposals: {[ROOT.id]: open10}});
        expect(aside()).toHaveTextContent("10 of 10 proposals are open");
    });

    it("says what the deposit still needs", async () => {
        root = {...ROOT, config: {...ROOT.config, proposal_deposit: {denom: ALPHA, amount: "50000000000"}}};
        held = "7500000000";
        await open({}, {daos: [root]});
        expect(aside()).toHaveTextContent("50,000 ALPHA");
        expect(aside()).toHaveTextContent("You hold 7,500 of 50,000 ALPHA.");
        expect(button("Submit proposal")).toBeDisabled();
    });

    it("warns when the treasury holds less than the actions take", async () => {
        await open();
        await pick("Pay from the treasury");
        await user.type(screen.getByRole("textbox", {name: "Amount"}), "20000");
        await user.type(screen.getByRole("textbox", {name: "To"}), TO);
        await user.click(button("Add to proposal"));
        expect(aside()).toHaveTextContent("It holds 15,000 ALPHA. These actions need 20,000 ALPHA.");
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
