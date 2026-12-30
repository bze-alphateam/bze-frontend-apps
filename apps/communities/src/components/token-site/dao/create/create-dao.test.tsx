import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";
import {render, screen, waitFor, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {WalletState} from "@interchain-kit/core";
import BigNumber from "bignumber.js";
import {type Asset, type Dao, DEFAULT_DENOM_BRANDING, type TokenDao, type KeyValueStorage, type TokenDaoSetupDeps, truncateAddress, withPageMemory} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {ALPHA, ALPHA_ASSET, daoReads, daoWrapper, ROOT, STAKING, WALLET} from "@/test-support/dao";

const BZE_ASSET: Asset = {...ALPHA_ASSET, type: "native", denom: "ubze", name: "BeeZee", ticker: "BZE"};
const ASSETS = [ALPHA_ASSET, BZE_ASSET];
const HASH = "A".repeat(64);
/** The DAO that gets created. */
const NEW: Dao = {...ROOT, id: "12", address: "bze1newdaonewdaonewdao", admin: "bze1newdaonewdaonewdao", name: "Alpha Voters"};
const CREATED = [{type: "bze.dao.EventDaoCreated", attributes: [{key: "id", value: `"${NEW.id}"`}, {key: "address", value: `"${NEW.address}"`}]}];

interface Sent {
    typeUrl: string;
    value: Record<string, unknown>;
}
interface Callbacks {
    onBroadcast?: (hash: string) => void;
    onSuccess?: (response: object) => void;
    onFailure?: (reason: string, details?: object) => void;
}
const sign = vi.fn<(msgs: Sent[], options: Callbacks) => Promise<boolean>>();
const getAsset = (denom: string) => ASSETS.find((asset) => asset.denom === denom);
let cannotPay = false;
vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useAssets: () => ({assets: ASSETS, getAsset, denomTicker: (denom: string) => getAsset(denom)?.ticker ?? denom, denomDecimals: () => 6}),
    useAssetsValue: () => ({denomUsdValue: () => new BigNumber(0)}),
    useBalances: () => ({getBalanceByDenom: (denom: string) => ({denom, amount: new BigNumber("8200000000")}), isLoading: false}),
    useSDKTx: () => ({tx: sign}),
    useDaoCreationFee: () => ({
        fee: {denom: "ubze", amount: "50000000000"}, hasFee: true, gas: {displayAmount: new BigNumber("0.002"), ticker: "BZE"},
        estimate: {resolvedFee: {denom: "ubze", amount: "50000000000"}}, payDenom: "ubze", text: {amount: "50,000 BZE"}, cannotPay,
    }),
}));

let wallet: string | undefined;
vi.mock("@interchain-kit/react", () => ({
    useChain: () => ({status: wallet ? WalletState.Connected : WalletState.Disconnected, address: wallet ?? "", connect: vi.fn()}),
}));
vi.mock("next/navigation", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/navigation")>()),
    useSearchParams: () => new URLSearchParams({denom: ALPHA, create: "new"}),
}));
vi.mock("@/components/ui/color-mode", () => ({
    useColorMode: () => ({colorMode: "dark", setColorMode: vi.fn(), toggleColorMode: vi.fn()}),
}));
// The frame has its own tests; the notes need its theme.
vi.mock("../../activity/inner-site", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../activity/inner-site")>()),
    InnerSite: ({children}: { children: (asset: Asset) => ReactNode }) => <TokenSiteTheme kit={DEFAULT_DENOM_BRANDING}>{children(ALPHA_ASSET)}</TokenSiteTheme>,
}));
let tokenDao: TokenDao | undefined;
/** What a reload finds; the same as before when unset. */
let tokenDaoNow: TokenDao | undefined;
vi.mock("@/hooks/token-site/useTokenDao", async (importOriginal) => {
    const {useState} = await import("react");
    return {
        ...(await importOriginal<typeof import("@/hooks/token-site/useTokenDao")>()),
        useTokenDao: () => {
            const [, draw] = useState(0);
            const reload = async () => {
                tokenDao = tokenDaoNow ?? tokenDao;
                draw((n) => n + 1);
            };
            return {tokenDao, isLoading: false, reload};
        },
    };
});
const reloadToken = vi.fn(async () => {});
vi.mock("@/hooks/token-site/useReloadToken", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/token-site/useReloadToken")>()),
    useReloadToken: () => reloadToken,
}));

import {TokenSiteTheme} from "../../kit";
import {DaoPage} from "../dao-page";

forbidNetwork();

const user = userEvent.setup();
const button = (name: string | RegExp) => screen.getByRole("button", {name});
const press = (name: string | RegExp) => user.click(button(name));
const heading = (name: string) => screen.findByRole("heading", {name});
const path = (extra: Record<string, string> = {}) => `/token/dao?${new URLSearchParams({denom: ALPHA, ...extra})}`;

/** What became of the create transaction, as the chain and BZE Scan answer it. */
let chain: Partial<TokenDaoSetupDeps>;
const open = (setupStorage?: KeyValueStorage) => {
    const reads = daoReads(setupStorage && {reads: {setupStorage}});
    // Read at call time: a transaction changes the answers.
    const setup: TokenDaoSetupDeps = {
        ...reads.setup,
        denomAdmin: (denom) => (chain.denomAdmin ?? reads.setup.denomAdmin)(denom),
        getSources: () => (chain.getSources ?? reads.setup.getSources)(),
        getDao: (id) => (chain.getDao ?? reads.setup.getDao)(id),
        landing: (hash) => (chain.landing ?? reads.setup.landing)(hash),
        events: (hash) => (chain.events ?? reads.setup.events)(hash),
    };
    return render(<DaoPage/>, {wrapper: daoWrapper({...reads, setup})});
};
const CREATE_KEY = `bze-dao:token-dao:${ALPHA}:${WALLET}:create`;
const remember = (kind?: string) => window.localStorage.setItem(CREATE_KEY, JSON.stringify({v: 1, hash: HASH, ...(kind ? {kind} : {})}));
/** A browser whose storage is full, as one page sees it. */
const fullStorage = () => withPageMemory(() => ({getItem: () => null, setItem: () => { throw new Error("full"); }, removeItem: () => {}}));
/** A read that answers when told to. */
function held<T>() {
    let answer!: (value: T) => void;
    const promise = new Promise<T>((resolve) => { answer = resolve; });
    return {read: () => promise, answer};
}
const landed: Partial<TokenDaoSetupDeps> = {landing: async () => "landed", events: async () => CREATED, getDao: async () => NEW};

async function toReview(name = "Alpha Voters") {
    await user.type(await screen.findByRole("textbox", {name: "Name"}), name);
    await press("Continue");
    await heading("Whose stake votes?");
    await press("Continue");
    await heading("How are decisions made?");
    await press("Review");
    await heading("Review");
}

beforeEach(() => {
    wallet = WALLET;
    tokenDao = {status: "none", reason: "not-a-dao", admin: WALLET};
    tokenDaoNow = undefined;
    cannotPay = false;
    chain = {};
    window.localStorage.clear();
    sign.mockReset();
    reloadToken.mockClear();
});

describe("creating a token's DAO", () => {
    it("asks for a name, the voters and the rules, then sends a DAO nobody else controls", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            chain = landed;
            options.onBroadcast?.(HASH);
            options.onSuccess?.({height: 5, txhash: HASH, code: 0, events: CREATED});
            return true;
        });
        open();
        expect(await heading("Create a DAO for ALPHA")).toBeInTheDocument();

        await user.type(await screen.findByRole("textbox", {name: "Name"}), "Alpha Voters");
        expect(screen.getByText("12 / 64 characters")).toBeInTheDocument();
        await press("Continue");

        expect(await heading("Whose stake votes?")).toHaveFocus();
        expect(screen.getByRole("checkbox", {name: /Holders pool/})).toBeChecked();
        // Nobody stakes in it: it can be picked, but isn't to start with.
        expect(await screen.findByRole("checkbox", {name: /Fixed-term program, pays BZE/})).not.toBeChecked();
        expect(screen.getByRole("checkbox", {name: /Unlocks in 3 days\. A DAO needs 5 or more\./})).toBeDisabled();
        expect(screen.getByText("12,500 ALPHA")).toBeInTheDocument();
        await press("Continue");

        await heading("How are decisions made?");
        expect(screen.getByRole("radio", {name: /Token community/})).toBeChecked();
        await press("Review");

        await heading("Review");
        expect(screen.getByTestId("dao-row-review-voters")).toHaveTextContent("ALPHA stakersHolders pool");
        expect(screen.getByTestId("dao-row-deposit")).toHaveTextContent("50 ALPHA");
        await press("Create the DAO");

        expect(await heading("Alpha Voters is created")).toBeInTheDocument();
        const [message] = sign.mock.calls[0][0];
        expect(message.typeUrl).toBe("/bze.dao.MsgCreateDao");
        expect(message.value).toMatchObject({creator: WALLET, admin: "", name: "Alpha Voters", electorate: {srIds: [], drDenom: ALPHA}});
    });

    it("says what is missing instead of going on", async () => {
        open();
        await screen.findByRole("textbox", {name: "Name"});
        await press("Continue");
        expect(screen.getByRole("alert")).toHaveTextContent("Enter a name.");

        await user.type(screen.getByRole("textbox", {name: "Name"}), "Alpha Voters");
        await press("Continue");
        await user.click(await screen.findByRole("checkbox", {name: /Holders pool/}));
        await press("Continue");
        expect(screen.getByRole("alert")).toHaveTextContent("Pick at least one.");
        await user.click(screen.getByRole("checkbox", {name: /14 days to unlock/}));
        await press("Continue");
        expect(screen.getByRole("alert")).toHaveTextContent("Nobody stakes in these yet. Pick one that has stake.");
        await user.click(screen.getByRole("checkbox", {name: /Holders pool/}));
        await press("Continue");

        await heading("How are decisions made?");
        await user.clear(screen.getAllByRole("textbox", {name: "Turnout"})[0]);
        await press("Review");
        expect(screen.getByRole("alert")).toHaveTextContent("Fix 1 field to continue.");
    });

    it("leads back to a step that is done, which a phone folds away", async () => {
        open();
        await toReview();
        expect(screen.getByText("3 steps done")).toBeInTheDocument();
        await press("Show the steps done");
        await press("Edit Name");
        expect(await screen.findByRole("textbox", {name: "Name"})).toHaveValue("Alpha Voters");
    });

    it("can't be sent without the creation fee", async () => {
        cannotPay = true;
        open();
        await toReview();
        expect(screen.getByTestId("create-short")).toHaveTextContent("You need 50,000 BZEYou hold 8,200 BZE.");
        expect(screen.queryByRole("button", {name: "Create the DAO"})).not.toBeInTheDocument();
        await press("Back");
        expect(await heading("How are decisions made?")).toBeInTheDocument();
        expect(screen.queryByTestId("create-short")).not.toBeInTheDocument();
    });

    it("keeps the form after the wallet declined", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onFailure?.("Request rejected", {stage: "sign"});
            return false;
        });
        open();
        await toReview();
        await press("Create the DAO");
        expect(await screen.findByTestId("create-failed")).toHaveTextContent("Request rejected");
        await waitFor(() => expect(button("Create the DAO")).toBeEnabled());
    });

    it("does not send an unconfirmed one again, and goes on once it landed", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onBroadcast?.(HASH);
            options.onFailure?.("timed out", {stage: "timeout", txHash: HASH});
            return false;
        });
        const {unmount} = open();
        await toReview();
        await press("Create the DAO");
        expect(await screen.findByTestId("create-unconfirmed")).toBeInTheDocument();
        expect(screen.queryByRole("button", {name: "Create the DAO"})).not.toBeInTheDocument();
        unmount();

        // Remembered across a reload.
        open();
        expect(await screen.findByTestId("create-unconfirmed")).toBeInTheDocument();
        chain = landed;
        await press("Check again");
        expect(await heading("Alpha Voters is created")).toBeInTheDocument();
    });

    it("can be sent again when the chain refused the unconfirmed one", async () => {
        sign.mockImplementationOnce(async (_msgs, options) => {
            options.onBroadcast?.(HASH);
            options.onFailure?.("timed out", {stage: "timeout", txHash: HASH});
            return false;
        });
        open();
        await toReview();
        await press("Create the DAO");
        await screen.findByTestId("create-unconfirmed");
        chain = {landing: async () => "failed"};
        await press("Check again");

        expect(await screen.findByTestId("create-failed")).toHaveTextContent("The chain refused the transaction.");
        await waitFor(() => expect(button("Create the DAO")).toBeEnabled());
        sign.mockResolvedValue(false);
        await press("Create the DAO");
        await waitFor(() => expect(sign).toHaveBeenCalledTimes(2));
    });

    it("says a refusal once, not on every visit", async () => {
        remember();
        chain = {landing: async () => "failed"};
        const {unmount} = open();
        expect(await screen.findByTestId("create-failed")).toHaveTextContent("The chain refused the transaction.");
        await user.type(screen.getByRole("textbox", {name: "Name"}), "Alpha Voters");
        await press("Continue");
        await heading("Whose stake votes?");
        expect(screen.queryByTestId("create-failed")).not.toBeInTheDocument();
        unmount();

        open();
        await screen.findByRole("textbox", {name: "Name"});
        expect(window.localStorage.getItem(CREATE_KEY)).toBeNull();
        expect(screen.queryByTestId("create-failed")).not.toBeInTheDocument();
    });

    it("asks before an unconfirmed one is given up", async () => {
        remember();
        open();
        const again = "I checked: it did not land, let me create it again";
        await screen.findByTestId("create-unconfirmed");
        await press(again);
        const dialog = await screen.findByRole("dialog", {name: "Create it again?"});
        expect(dialog).toHaveTextContent("If the first one landed, you pay the creation fee twice.");
        await user.click(within(dialog).getByRole("button", {name: "Keep waiting"}));
        expect(window.localStorage.getItem(CREATE_KEY)).not.toBeNull();
        expect(screen.getByTestId("create-unconfirmed")).toBeInTheDocument();

        await press(again);
        await user.click(within(await screen.findByRole("dialog", {name: "Create it again?"})).getByRole("button", {name: "Create again"}));
        expect(await screen.findByRole("textbox", {name: "Name"})).toBeInTheDocument();
        expect(window.localStorage.getItem(CREATE_KEY)).toBeNull();
    });

    it("gives up only the transaction it asked about", async () => {
        remember();
        open();
        await screen.findByTestId("create-unconfirmed");
        await press("I checked: it did not land, let me create it again");
        const dialog = await screen.findByRole("dialog", {name: "Create it again?"});
        // Another tab sent a new one in the meantime.
        const other = JSON.stringify({v: 1, hash: "B".repeat(64)});
        window.localStorage.setItem(CREATE_KEY, other);
        await user.click(within(dialog).getByRole("button", {name: "Create again"}));

        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        await waitFor(() => expect(screen.getByRole("link", {name: "See the transaction"}).getAttribute("href")).toContain("B".repeat(64)));
        expect(window.localStorage.getItem(CREATE_KEY)).toBe(other);
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("never goes back to the form after a confirmed create, whatever is read next", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            // Read without an error, but not as a DAO that can run the token.
            chain = {...landed, getDao: async () => ({...NEW, admin: "bze1someone"})};
            options.onBroadcast?.(HASH);
            options.onSuccess?.({height: 5, txhash: HASH, code: 0, events: CREATED});
            return true;
        });
        open();
        await toReview();
        await press("Create the DAO");
        expect(await heading("The DAO was created")).toBeInTheDocument();
        expect(screen.queryByRole("button", {name: "Create the DAO"})).not.toBeInTheDocument();
    });

    it("never offers a second one after the chain confirmed the first, also when the node lags behind", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onBroadcast?.(HASH);
            options.onSuccess?.({height: 5, txhash: HASH, code: 0, events: CREATED});
            return true;
        });
        const {unmount} = open();
        await toReview();
        await press("Create the DAO");
        expect(await heading("The DAO was created")).toBeInTheDocument();
        expect(screen.queryByRole("button", {name: /create it again/})).not.toBeInTheDocument();
        unmount();

        open();
        expect(await heading("The DAO was created")).toBeInTheDocument();
        chain = landed;
        await press("Retry");
        expect(await heading("Alpha Voters is created")).toBeInTheDocument();
    });
});

describe("a browser that can't keep the transaction", () => {
    it("still offers no second one after a timeout", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onBroadcast?.(HASH);
            options.onFailure?.("timed out", {stage: "timeout", txHash: HASH});
            return false;
        });
        const storage = fullStorage();
        const {unmount} = open(storage);
        await toReview();
        await press("Create the DAO");
        expect(await screen.findByTestId("create-unconfirmed")).toBeInTheDocument();
        expect(screen.queryByRole("button", {name: "Create the DAO"})).not.toBeInTheDocument();
        unmount();

        // Back on the page without a reload.
        open(storage);
        expect(await screen.findByTestId("create-unconfirmed")).toBeInTheDocument();
    });

    it("still offers no second one after a confirmed create", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onBroadcast?.(HASH);
            options.onSuccess?.({height: 5, txhash: HASH, code: 0, events: CREATED});
            return true;
        });
        const storage = fullStorage();
        const {unmount} = open(storage);
        await toReview();
        await press("Create the DAO");
        expect(await heading("The DAO was created")).toBeInTheDocument();
        unmount();

        open(storage);
        expect(await heading("The DAO was created")).toBeInTheDocument();
        expect(screen.queryByRole("button", {name: /create it again/})).not.toBeInTheDocument();
    });
});

describe("a form that was open for a while", () => {
    it("signs nothing once the page was left during the check", async () => {
        sign.mockResolvedValue(false);
        const admin = held<string>();
        const {unmount} = open();
        await toReview("Left Behind");
        chain = {denomAdmin: admin.read};
        await press("Create the DAO");
        expect(screen.getByTestId("create-working")).toHaveTextContent("Checking first");
        unmount();
        admin.answer(WALLET);

        // A whole second run gives the first one every chance to sign.
        chain = {};
        open();
        await toReview("Second Try");
        await press("Create the DAO");
        await screen.findByTestId("create-failed");
        expect(sign.mock.calls.map(([[message]]) => message.value.name)).toEqual(["Second Try"]);
    });

    it("signs once for a double click", async () => {
        sign.mockResolvedValue(false);
        const admin = held<string>();
        open();
        await toReview();
        chain = {denomAdmin: admin.read};
        await user.dblClick(button("Create the DAO"));
        admin.answer(WALLET);
        await screen.findByTestId("create-failed");
        expect(sign).toHaveBeenCalledTimes(1);
    });

    it("signs nothing while the staking can't be read, and comes back to the form as it was", async () => {
        open();
        await toReview();
        chain = {getSources: async () => { throw new Error("down"); }};
        await press("Create the DAO");
        expect(await screen.findByText("Couldn't load ALPHA's DAO.")).toBeInTheDocument();
        expect(sign).not.toHaveBeenCalled();

        chain = {};
        await press("Retry");
        expect(await heading("Review")).toBeInTheDocument();
        expect(screen.getByTestId("dao-row-review-name")).toHaveTextContent("Alpha Voters");
        await waitFor(() => expect(button("Create the DAO")).toBeEnabled());
    });

    it("signs nothing when another tab created the DAO", async () => {
        open();
        await toReview();
        remember();
        chain = landed;
        await press("Create the DAO");
        expect(await heading("Alpha Voters is created")).toBeInTheDocument();
        expect(sign).not.toHaveBeenCalled();
    });

    it("signs nothing while another tab's transaction is on its way", async () => {
        open();
        await toReview();
        remember();
        await press("Create the DAO");
        expect(await screen.findByTestId("create-unconfirmed")).toBeInTheDocument();
        expect(sign).not.toHaveBeenCalled();
    });

    it("never offers a second one when another tab saw the first confirmed", async () => {
        open();
        await toReview();
        remember("confirmed");
        await press("Create the DAO");
        expect(await heading("The DAO was created")).toBeInTheDocument();
        expect(screen.queryByRole("button", {name: /create it again/})).not.toBeInTheDocument();
        expect(sign).not.toHaveBeenCalled();
    });

    it("signs nothing when the token has another admin by now", async () => {
        open();
        await toReview();
        chain = {denomAdmin: async () => "bze1someone"};
        tokenDaoNow = {status: "none", reason: "not-a-dao", admin: "bze1someone"};
        await press("Create the DAO");
        expect(await heading("Only ALPHA's admin can do this")).toBeInTheDocument();
        expect(sign).not.toHaveBeenCalled();
    });

    it("signs nothing when that can't be told, and keeps the form", async () => {
        open();
        await toReview();
        chain = {denomAdmin: async () => undefined};
        await press("Create the DAO");
        expect(await screen.findByTestId("create-failed")).toHaveTextContent("The DAO could not be checked. Try again in a moment.");
        expect(sign).not.toHaveBeenCalled();
        await waitFor(() => expect(button("Create the DAO")).toBeEnabled());
    });
});

describe("making the new DAO the token's admin", () => {
    beforeEach(() => {
        remember();
        chain = landed;
    });

    it("signs the change of admin, then shows the DAO as the token's", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onBroadcast?.(HASH);
            options.onSuccess?.({height: 6, txhash: HASH, code: 0});
            return true;
        });
        open();
        expect(await heading("One more step")).toBeInTheDocument();
        expect(screen.getByText("You stop being ALPHA's admin. From then on its stakers decide, by vote. You can't undo this.")).toBeInTheDocument();
        expect(screen.getByTestId("dao-row-new-admin")).toHaveTextContent(`Alpha Voters${truncateAddress(NEW.address)}`);
        expect(button("Copy the DAO address")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Later"})).toBeInTheDocument();
        await press("Make it ALPHA's admin");

        expect(await heading("Alpha Voters runs ALPHA")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: "Open the DAO"})).toHaveAttribute("href", path());
        expect(screen.getByRole("link", {name: "New proposal"})).toHaveAttribute("href", path({propose: "new"}));
        expect(sign.mock.calls[0][0]).toEqual([{typeUrl: "/bze.tokenfactory.MsgChangeAdmin", value: {creator: WALLET, denom: ALPHA, newAdmin: NEW.address}}]);
        expect(reloadToken).toHaveBeenCalledTimes(1);
    });

    it("can be tried again after the wallet declined", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onFailure?.("Request rejected", {stage: "sign"});
            return false;
        });
        open();
        await heading("One more step");
        await press("Make it ALPHA's admin");
        expect(await screen.findByTestId("hand-over-failed")).toHaveTextContent("Not sentRequest rejected");
        expect(button("Make it ALPHA's admin")).toBeEnabled();
    });

    it("waits for an unconfirmed one", async () => {
        sign.mockImplementation(async (_msgs, options) => {
            options.onBroadcast?.(HASH);
            options.onFailure?.("timed out", {stage: "timeout", txHash: HASH});
            return false;
        });
        open();
        await heading("One more step");
        await press("Make it ALPHA's admin");
        const panel = await screen.findByTestId("hand-over-unconfirmed");
        expect(within(panel).getByRole("link", {name: "See the transaction"})).toBeInTheDocument();
        expect(button("Make it ALPHA's admin")).toBeDisabled();
        await press("I checked: it did not land, let me send it again");
        expect(button("Make it ALPHA's admin")).toBeEnabled();
    });
});

describe("who can create it, and when", () => {
    it.each<[string, () => void, string, string]>([
        ["without a wallet", () => { wallet = undefined; }, "Only ALPHA's admin can do this", "Back to ALPHA"],
        ["with another wallet", () => { wallet = "bze1someone"; }, "Only ALPHA's admin can do this", "Back to ALPHA"],
        ["for a token that has one", () => { tokenDao = {status: "qualifies", dao: ROOT}; }, "ALPHA already has a DAO", "Open the DAO"],
        ["for a token without an admin", () => { tokenDao = {status: "none", reason: "no-admin"}; }, "ALPHA can't have a DAO", "Back to ALPHA"],
        ["for a token another DAO runs", () => { tokenDao = {status: "admin-dao-other-voters", dao: ROOT, reason: "member-list"}; }, "AlphaTeam Council runs ALPHA", "Back to ALPHA"],
        ["with nothing long enough to vote with", () => { chain = {getSources: async () => STAKING.slice(2)}; }, "ALPHA can't vote yet", "Go to Stake"],
        ["with nothing staked", () => { chain = {getSources: async () => [STAKING[1]]}; }, "Nobody stakes ALPHA yet", "Stake ALPHA"],
        ["with stake only where it can't vote", () => { chain = {getSources: async () => [STAKING[1], STAKING[2]]}; }, "No ALPHA is staked where it can vote yet", "Stake ALPHA"],
    ])("has no form %s", async (_, arrange, title, link) => {
        arrange();
        open();
        expect(await heading(title)).toBeInTheDocument();
        expect(screen.getByRole("link", {name: link})).toBeInTheDocument();
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("has no form while it can't tell whether there is a DAO already", async () => {
        chain = {getSources: async () => { throw new Error("down"); }};
        open();
        expect(await screen.findByText("Couldn't load ALPHA's DAO.")).toBeInTheDocument();
        chain = {};
        await press("Retry");
        expect(await screen.findByRole("textbox", {name: "Name"})).toBeInTheDocument();
    });
});
