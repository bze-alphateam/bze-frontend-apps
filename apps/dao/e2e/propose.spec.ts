import {expect, SPENDABLE_BALANCES_QUERY, test} from "./support/mock-network";
import {connectWallet as connect, installFakeKeplr} from "./support/fake-keplr";
import type {Page} from "@playwright/test";
import {bzeWallets} from "./support/wallets";
import daoTwo from "./fixtures/lcd/dao.dao.2.json";

// The proposal composer (BFE-375) against hand-written chain and Scan answers (testnet has no DAO yet, see
// fixtures/README.md). DAO 2 "Founders" is a free, self-owned member list the e2e wallet belongs to, with
// 5,000 TBZE in its treasury (the e2e build is a testnet one: the ticker is TBZE); DAO 4 "Stakers club" is a stake DAO that charges 5 TBZE and holds 9 TBZE as a deposit,
// and the e2e wallet has stake in it.
const WALLET = "bze1qqqpkg3fxqmnu32v2ddxz6r0we7cfzuju395lw";
const DAO_2_ADDRESS = "bze1qpnpkg3fxqmnu32v2ddxz6r0we7cfzuju9qjws";
const [, , , STRANGER] = bzeWallets(4);

/** DAO 4's expedited rules, as the info tip lists them. */
const EXPEDITED = ["Voting time: 1 day", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all voting power", "Earliest settle: 1 day after submission"];

/** Opens the picker dialog and picks an entry: its form card opens below the list. */
async function pick(page: Page, id: string): Promise<void> {
    await page.getByTestId("add-action").click();
    await page.getByTestId("action-picker").getByTestId(`add-${id}`).click();
}

/** Connects the fake wallet and closes its sidebar (a click on the backdrop), or the backdrop swallows the clicks that follow. */
async function connectWallet(page: Page): Promise<void> {
    await connect(page);
    const backdrop = page.getByTestId("sidebar-backdrop");
    await expect(async () => {
        if ((await backdrop.count()) > 0) await backdrop.click({position: {x: 5, y: 5}});
        await expect(backdrop).toHaveCount(0, {timeout: 1000});
    }).toPass({timeout: 15_000});
}

test.describe("the entry point", () => {
    test("the DAO page's Proposals tab links to the composer for a connected wallet", async ({page}) => {
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/4?tab=proposals");
        await connectWallet(page);
        await expect(page.getByRole("link", {name: "New proposal"})).toHaveAttribute("href", "/dao/4/propose");
    });

    test("the composer's top is the proposal page's: back to the DAO's Proposals tab, then the title, no breadcrumb", async ({page}) => {
        await page.goto("/dao/2/propose");
        const back = page.getByTestId("propose-back");
        await expect(back).toHaveText("Founders · proposals");
        await expect(back).toHaveAttribute("href", "/dao/2?tab=proposals");
        await expect(page.getByTestId("propose-title")).toHaveText("New proposal");
        await expect(page.getByText("← Founders")).toHaveCount(0);
    });
});

test.describe("a member of a free DAO", () => {
    test("writes a proposal with no actions and sees there is nothing to pay", async ({page}) => {
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/2/propose");
        await connectWallet(page);

        await expect(page.getByTestId("actions-header")).toHaveText("Actions");
        await expect(page.getByTestId("no-actions")).toHaveText("No actions: if it passes, nothing runs. Add an action to make it do something.");
        await expect(page.getByTestId("action-row")).toHaveCount(0);
        await expect(page.getByTestId("expedite-box")).toHaveCount(0);
        await expect(page.getByTestId("expedite-not-allowed")).toHaveText("This DAO doesn't allow expedited proposals.");
        await expect(page.getByTestId("submit-proposal")).toBeDisabled();
        await expect(page.getByTestId("submit-problem")).toHaveText("Enter a title.");
        await expect(page.getByTestId("ledger-note")).toHaveText("Ledger isn't supported yet. Use a software wallet.");
        await expect(page.getByTestId("submit-panel").getByRole("note")).toHaveCount(0);

        await page.getByTestId("proposal-title").fill("Plant a hive garden");
        await page.getByTestId("proposal-summary-input").fill("Flowers for everyone.\nSee https://getbze.com/garden <b>now</b>");
        await expect(page.getByTestId("title-count")).toHaveText("19 / 140 characters");
        await expect(page.getByTestId("summary-count")).toHaveText(/^\d+ \/ 5,000 characters$/);

        await expect(page.getByTestId("summary-write")).toHaveAttribute("aria-pressed", "true");
        await page.getByTestId("summary-preview-toggle").click();
        await expect(page.getByTestId("summary-preview-toggle")).toHaveAttribute("aria-pressed", "true");
        const preview = page.getByTestId("summary-preview");
        await expect(preview).toContainText("<b>now</b>");
        await expect(preview.locator("b")).toHaveCount(0);
        await expect(preview.getByRole("link")).toHaveAttribute("href", "https://getbze.com/garden");

        await expect(page.getByTestId("cost-deposit")).toHaveText("DepositNone");
        await expect(page.getByTestId("cost-cost")).toHaveText("CostNone");
        await expect(page.getByTestId("draft-note")).toHaveCount(0);
        await expect(page.getByTestId("submit-proposal")).toBeEnabled();
    });

    test("the layout is the board's: the main card and the Before you submit aside side by side", async ({page}) => {
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/2/propose");
        await connectWallet(page);
        const card = await page.getByTestId("proposal-card").boundingBox();
        const aside = await page.getByTestId("composer-aside").boundingBox();
        expect(card && aside && aside.x > card.x + card.width - 1).toBe(true);
        await expect(page.getByTestId("submit-panel")).toContainText("Before you submit");
        await expect(page.getByTestId("size-meter")).toHaveCount(0);
    });

    test("the picker has no Text only entry: no actions already is a text proposal", async ({page}) => {
        await page.goto("/dao/2/propose");
        await page.getByTestId("add-action").click();
        await expect(page.getByTestId("action-picker")).toBeVisible();
        await expect(page.getByTestId("add-text-only")).toHaveCount(0);
        await expect(page.getByTestId("action-picker")).not.toContainText(/text only/i);
    });

    test("pays from the treasury: the review says what the DAO would do and warns past the balance", async ({page}) => {
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/2/propose");
        await connectWallet(page);

        await page.getByTestId("proposal-title").fill("Pay the gardener");
        await pick(page, "pay");

        const editor = page.getByTestId("action-editor");
        await expect(editor).toContainText("Paid from the DAO's address");
        await expect(page.getByTestId("pay-held")).toHaveText("Treasury holds 5,000 TBZE.");

        // the coin field lists the treasury's coins, and Max fills the whole balance
        await page.getByTestId("pay-denom").click();
        await expect(page.getByTestId("pay-denom-list").getByRole("option").first()).toContainText("TBZE");
        await page.keyboard.press("Escape");
        await page.getByTestId("pay-max").click();
        await expect(page.getByTestId("pay-amount")).toHaveValue("5000");

        // an incomplete payment is not added
        await page.getByTestId("action-commit").click();
        await expect(page.getByTestId("action-error")).toBeVisible();
        await expect(page.getByTestId("action-row")).toHaveCount(0);

        await page.getByTestId("pay-to").fill(STRANGER);
        await page.getByTestId("pay-amount").fill("0.0000001");
        await expect(page.getByTestId("action-error")).toContainText("at most 6 decimals");
        await page.getByTestId("pay-amount").fill("9000");
        await expect(page.getByTestId("action-warning")).toContainText("holds less than this today");
        await page.getByTestId("pay-amount").fill("25.5");
        await expect(page.getByTestId("action-warning")).toHaveCount(0);
        await page.getByTestId("action-commit").click();

        const row = page.getByTestId("action-row");
        await expect(row).toHaveCount(1);
        await expect(row.getByTestId("action-card-title")).toHaveText("Pay from the treasury");
        await expect(row.getByTestId("action-preview")).toContainText("25.5 TBZE to");
        await expect(page.getByTestId("size-meter")).toHaveCount(0);
        await expect(page.getByTestId("submit-proposal")).toBeEnabled();

        // edit it past the treasury: still allowed, with the warning on the card
        await row.getByTestId("action-edit").click();
        await page.getByTestId("pay-amount").fill("9000");
        await page.getByTestId("action-commit").click();
        await expect(row.getByTestId("action-warning")).toContainText("holds less than this today");
        await expect(page.getByTestId("submit-proposal")).toBeEnabled();

        // Cancel keeps the card as it was
        await row.getByTestId("action-edit").click();
        await page.getByTestId("pay-to").fill("cosmos1notmine");
        await expect(page.getByTestId("action-error")).toContainText("not a valid BeeZee address");
        await page.getByTestId("action-cancel").click();
        await expect(row.getByTestId("action-preview")).toContainText(/9,?000 TBZE to/);
    });

    test("actions can be moved and removed", async ({page}) => {
        await page.goto("/dao/2/propose");
        for (const amount of ["1", "2"]) {
            await pick(page, "pay");
            await page.getByTestId("pay-amount").fill(amount);
            await page.getByTestId("pay-to").fill(STRANGER);
            await page.getByTestId("action-commit").click();
        }
        await expect(page.getByTestId("action-row")).toHaveCount(2);
        await expect(page.getByRole("button", {name: "Move action 1 up"})).toBeDisabled();
        await page.getByRole("button", {name: "Move action 2 up"}).click();
        await expect(page.getByTestId("action-preview").first()).toContainText("2 TBZE");
        await page.getByRole("button", {name: "Remove action 1"}).click();
        await expect(page.getByTestId("action-row")).toHaveCount(1);
        await expect(page.getByTestId("action-preview")).toContainText("1 TBZE");
    });

    test("a custom message must be signed by the DAO and shows what it decodes to", async ({page}) => {
        await page.goto("/dao/2/propose");
        await page.getByTestId("proposal-title").fill("Raw send");
        await pick(page, "custom");

        await expect(page.getByTestId("custom-json")).toHaveValue("");
        await expect(page.getByTestId("advanced-pill")).toHaveText("Advanced");
        await expect(page.getByTestId("action-row")).toHaveCount(0);

        const message = {
            "@type": "/cosmos.bank.v1beta1.MsgSend",
            from_address: DAO_2_ADDRESS,
            to_address: STRANGER,
            amount: [{denom: "ubze", amount: "1500000"}],
        };
        await page.getByTestId("custom-json").fill(JSON.stringify({...message, from_address: STRANGER}));
        await expect(page.getByTestId("action-error")).toContainText("must be signed by the DAO only");

        await page.getByTestId("custom-json").fill(JSON.stringify(message));
        await expect(page.getByTestId("action-error")).toHaveCount(0);
        await expect(page.getByTestId("action-editor")).toContainText("Looks right");
        await expect(page.getByTestId("action-decoded")).toContainText("Send 1.5 TBZE from the DAO");

        await page.getByTestId("custom-json").fill(JSON.stringify({...message, from_address: WALLET}));
        await expect(page.getByTestId("action-error")).toContainText(`"from_address" is ${WALLET}`);
        await page.getByTestId("custom-json").fill("{not json");
        await expect(page.getByTestId("action-error")).toContainText("not valid JSON");

        await page.getByTestId("custom-json").fill(JSON.stringify(message));
        await page.getByTestId("action-commit").click();
        await expect(page.getByTestId("action-card-title")).toHaveText("Custom message (advanced)");
        await expect(page.getByTestId("action-preview")).toContainText("1.5 TBZE to");
    });

    test("the message builder builds a custom message without typing JSON", async ({page}) => {
        await page.goto("/dao/2/propose");
        await page.getByTestId("proposal-title").fill("Built send");
        await pick(page, "custom");

        await page.getByTestId("custom-build").click();
        const builder = page.getByTestId("message-builder");
        await builder.getByTestId("builder-search").fill("change admin");
        await expect(builder.getByTestId("builder-type-/bze.tokenfactory.MsgChangeAdmin")).toBeVisible();
        await builder.getByTestId("builder-search").fill("bank send tokens");
        await builder.getByTestId("builder-type-/cosmos.bank.v1beta1.MsgSend").click();
        await expect(builder.getByTestId("message-builder-subtitle")).toHaveText("/cosmos.bank.v1beta1.MsgSend");

        // the signer is the DAO and cannot be changed
        await expect(builder.getByTestId("builder-input-from_address")).toHaveValue(DAO_2_ADDRESS);
        await expect(builder.getByTestId("builder-input-from_address")).toHaveAttribute("readonly", "");

        await builder.getByTestId("builder-input-to_address").fill(STRANGER);
        await builder.getByTestId("builder-add-amount").click();
        const denom = builder.getByTestId("builder-input-amount[0].denom");
        if (!(await denom.isVisible())) await builder.getByTestId("builder-coin-mode-amount[0]").click();
        await denom.fill("ubze");
        // half a coin is refused before anything else
        await builder.getByTestId("builder-use").click();
        await expect(builder.getByTestId("builder-problem-amount[0].amount")).toContainText("amount");
        await builder.getByTestId("builder-input-amount[0].amount").fill("1500000");
        await builder.getByTestId("builder-use").click();
        await expect(builder).toHaveCount(0);

        await expect(page.getByTestId("custom-build-line")).toHaveText("Built: Bank: send tokens.");
        await expect(page.getByTestId("custom-json")).toHaveValue(/"from_address": "bze1/);
        await expect(page.getByTestId("action-error")).toHaveCount(0);
        await expect(page.getByTestId("action-decoded")).toContainText("Send 1.5 TBZE from the DAO");
        await page.getByTestId("action-commit").click();
        await expect(page.getByTestId("action-card-title")).toHaveText("Custom message (advanced)");
        await expect(page.getByTestId("action-preview")).toContainText("1.5 TBZE to");
    });

    test("raw JSON names the field a key in the other spelling meant", async ({page}) => {
        await page.goto("/dao/2/propose");
        await pick(page, "custom");
        await expect(page.getByTestId("custom-json-help")).toContainText("Field names exactly as in the chain's proto files");
        await page.getByTestId("custom-json").fill(JSON.stringify({"@type": "/bze.tokenfactory.MsgChangeAdmin", creator: DAO_2_ADDRESS, denom: "factory/x/utok", new_admin: STRANGER}));
        await expect(page.getByTestId("action-error")).toContainText('Did you mean "newAdmin"?');
    });

    test("nothing is kept on the device: a reload starts a blank form", async ({page}) => {
        await page.goto("/dao/2/propose");
        await page.getByTestId("proposal-title").fill("Forget me");
        await pick(page, "pay");
        await page.getByTestId("pay-amount").fill("7");
        await page.getByTestId("pay-to").fill(STRANGER);
        await page.getByTestId("action-commit").click();
        await expect(page.getByTestId("action-row")).toHaveCount(1);

        await page.reload();
        await expect(page.getByTestId("proposal-title")).toHaveValue("");
        await expect(page.getByTestId("action-row")).toHaveCount(0);
        await expect(page.getByTestId("draft-restored")).toHaveCount(0);
        await expect(page.getByTestId("draft-card")).toHaveCount(0);
    });

    test("a draft saved by an older version of the page is ignored", async ({page}) => {
        await page.addInitScript(() => window.localStorage.setItem("bze-dao:proposal-draft:2", JSON.stringify({v: 1, title: "Old draft", summary: "", expedited: false, actions: []})));
        await page.goto("/dao/2/propose");
        await expect(page.getByTestId("proposal-title")).toHaveValue("");
        await expect(page.getByTestId("draft-restored")).toHaveCount(0);
    });

    test("Clear all removes one action at once, and asks first for two or more", async ({page}) => {
        await page.goto("/dao/2/propose");
        await expect(page.getByTestId("actions-clear-all")).toHaveCount(0);
        for (const amount of ["7", "8"]) {
            await pick(page, "pay");
            await page.getByTestId("pay-amount").fill(amount);
            await page.getByTestId("pay-to").fill(STRANGER);
            await page.getByTestId("action-commit").click();
        }
        await expect(page.getByTestId("action-row")).toHaveCount(2);

        await page.getByTestId("actions-clear-all").click();
        await expect(page.getByTestId("clear-all-confirm")).toContainText("Remove all 2 actions?");
        await page.getByTestId("clear-all-keep").click();
        await expect(page.getByTestId("action-row")).toHaveCount(2);

        await page.getByTestId("actions-clear-all").click();
        await page.getByTestId("clear-all-confirm-button").click();
        await expect(page.getByTestId("action-row")).toHaveCount(0);
        await expect(page.getByTestId("no-actions")).toBeVisible();

        await pick(page, "pay");
        await page.getByTestId("pay-amount").fill("1");
        await page.getByTestId("pay-to").fill(STRANGER);
        await page.getByTestId("action-commit").click();
        await page.getByTestId("actions-clear-all").click();
        await expect(page.getByTestId("clear-all-confirm")).toHaveCount(0);
        await expect(page.getByTestId("action-row")).toHaveCount(0);
    });
});

test.describe("who may propose", () => {
    test("a wallet that is not a member is told how to become one instead of getting a button", async ({page, network}) => {
        // the e2e wallet is a member of DAO 2: answer the DAO without it
        network.use("lcd", {
            path: "/bze/dao/dao/2",
            status: 200,
            body: {dao: {...daoTwo.body.dao, members: [STRANGER]}},
        });
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/2/propose");
        await connectWallet(page);

        await expect(page.getByTestId("gate-not-a-voter")).toContainText("Only members can propose");
        await expect(page.getByTestId("gate-not-a-voter")).toHaveText("Only members can proposeAsk a member to propose adding you.");
        await expect(page.getByTestId("gate-not-a-voter").getByRole("link")).toHaveCount(0);
        await expect(page.getByTestId("submit-proposal")).toHaveCount(0);
    });

    test("no wallet: the form is there, the button asks to connect", async ({page}) => {
        await page.goto("/dao/2/propose");
        await expect(page.getByTestId("gate-wallet")).toBeVisible();
        await expect(page.getByTestId("submit-proposal")).toHaveCount(0);
    });
});

test.describe("a stake DAO that charges for proposals", () => {
    test("shows the cost, the deposit and what the wallet has, and the expedited rules", async ({page, network}) => {
        network.use("lcd", {
            path: `/cosmos/bank/v1beta1/spendable_balances/${WALLET}`,
            query: SPENDABLE_BALANCES_QUERY,
            status: 200,
            body: {balances: [{denom: "ubze", amount: "12000000"}], pagination: {next_key: null, total: "1"}},
        });
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/4/propose");
        await connectWallet(page);

        await page.getByTestId("proposal-title").fill("Fund the festival");

        await expect(page.getByTestId("cost-cost").getByTestId("cost-value")).toHaveText("5 TBZE");
        await expect(page.getByTestId("cost-cost").getByTestId("cost-detail")).toHaveText("To the DAO's treasury");
        await expect(page.getByTestId("cost-deposit").getByTestId("cost-value")).toHaveText("9 TBZE");
        await expect(page.getByTestId("cost-deposit").getByTestId("cost-detail")).toHaveText("Refunded only if it passes · else burned");
        await expect(page.getByTestId("cost-balance")).toHaveText("You hold12 TBZE · 2 TBZE missing");
        await expect(page.getByTestId("proposal-slots")).toHaveText(/^Open proposals\d+ of 10$/);
        await expect(page.getByTestId("submit-proposal")).toBeDisabled();

        // the details open on a click and from the keyboard, and close on a second click and on Escape
        const info = page.getByRole("button", {name: "About expedited proposals"});
        const tip = page.getByTestId("expedite-info-text");
        await expect(tip).toHaveCount(0);
        await info.click();
        await expect(tip.locator("> span")).toHaveText(EXPEDITED);
        await info.click();
        await expect(tip).toHaveCount(0);
        await page.getByTestId("expedited-switch").focus();
        await page.keyboard.press("Tab");
        await expect(info).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(tip).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(tip).toHaveCount(0);

        await page.getByTestId("expedited-switch").check();
        await expect(page.getByTestId("expedited-switch")).toBeChecked();
    });

    test("enough balance enables the button", async ({page, network}) => {
        network.use("lcd", {
            path: `/cosmos/bank/v1beta1/spendable_balances/${WALLET}`,
            query: SPENDABLE_BALANCES_QUERY,
            status: 200,
            body: {balances: [{denom: "ubze", amount: "14000000"}], pagination: {next_key: null, total: "1"}},
        });
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/4/propose");
        await connectWallet(page);
        await page.getByTestId("proposal-title").fill("Fund the festival");
        await expect(page.getByTestId("cost-balance")).toHaveText("You hold14 TBZE ✓");
        await expect(page.getByTestId("submit-proposal")).toBeEnabled();
    });

    test("the rules form offers four presets in a 2 × 2 grid, every name on one line", async ({page}) => {
        await installFakeKeplr(page, WALLET);
        await page.goto("/dao/4/propose");
        await connectWallet(page);
        await pick(page, "update-rules");
        const cards = page.getByRole("radiogroup", {name: "Rules preset"}).getByRole("radio");
        await expect(cards).toHaveText([/^Current rules/, /^Small council/, /^Simple majority/, /^Token community/]);
        const boxes = await Promise.all([0, 1, 2, 3].map(async (i) => (await cards.nth(i).boundingBox())!));
        expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(2);
        expect(new Set(boxes.map((b) => Math.round(b.x))).size).toBe(2);
        for (let i = 0; i < 4; i++) {
            expect(await cards.nth(i).locator("strong").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        }
    });
});

test.describe("on a phone (board I5)", () => {
    test.beforeEach(async ({page}) => {
        await page.setViewportSize({width: 390, height: 1400});
    });

    test("no Write / Preview switch, a 4-row summary and its one counter line", async ({page}) => {
        await page.goto("/dao/2/propose");
        await page.getByTestId("proposal-summary-input").fill("Flowers.");
        await expect(page.getByTestId("summary-view")).toBeHidden();
        await expect(page.getByTestId("summary-count")).toHaveText("8 / 5,000 characters");
        await expect(page.getByTestId("summary-count-phone")).toHaveCount(0);
        const box = await page.getByTestId("proposal-summary-input").boundingBox();
        expect(box && box.height).toBeLessThan(130);
    });

    test("a summary left in Preview on a wide screen is editable again on a phone", async ({page}) => {
        await page.setViewportSize({width: 1280, height: 900});
        await page.goto("/dao/2/propose");
        await page.getByTestId("proposal-summary-input").fill("Flowers.");
        await page.getByTestId("summary-preview-toggle").click();
        await expect(page.getByTestId("proposal-summary-input")).toBeHidden();
        await page.setViewportSize({width: 390, height: 1400});
        await expect(page.getByTestId("proposal-summary-input")).toBeVisible();
        await expect(page.getByTestId("summary-preview")).toBeHidden();
        await page.getByTestId("proposal-summary-input").fill("Flowers for all.");
        await expect(page.getByTestId("summary-count")).toHaveText("16 / 5,000 characters");
    });

    test("an action card has no buttons on a phone", async ({page}) => {
        await page.goto("/dao/2/propose");
        await pick(page, "pay");
        await page.getByTestId("pay-amount").fill("1");
        await page.getByTestId("pay-to").fill(STRANGER);
        await page.getByTestId("action-commit").click();
        await expect(page.getByTestId("action-row")).toHaveCount(1);
        await expect(page.getByTestId("action-buttons")).toBeHidden();
    });

    test("the expedited row has no paragraph, and the money rows keep their one line beneath", async ({page}) => {
        // no wallet: a phone's header connects through its menu, and none of this needs one
        await page.goto("/dao/4/propose");
        await expect(page.getByTestId("expedited-switch")).toBeAttached();
        await expect(page.getByTestId("expedite-info-text")).toHaveCount(0);

        const deposit = page.getByTestId("cost-deposit");
        await expect(deposit.getByTestId("cost-value")).toHaveText("9 TBZE");
        await expect(deposit.getByTestId("cost-detail")).toHaveText("Refunded only if it passes · else burned");
        await expect(deposit.getByTestId("cost-detail")).toBeVisible();
        await expect(page.getByTestId("cost-cost").getByTestId("cost-value")).toHaveText("5 TBZE");
        expect(await deposit.evaluate((el) => getComputedStyle(el).paddingTop)).toBe("6px");

        await expect(page.getByTestId("proposal-slots")).toBeHidden();
        await expect(page.getByTestId("gate-wallet")).toBeVisible();
    });
});

test.describe("on a touch screen", () => {
    test.use({hasTouch: true});

    test("a tap on the expedited info opens its details and leaves the switch alone", async ({page}) => {
        await page.goto("/dao/4/propose");
        await page.getByTestId("expedite-info").tap();
        await expect(page.getByTestId("expedite-info-text").locator("> span")).toHaveText(EXPEDITED);
        await expect(page.getByTestId("expedited-switch")).not.toBeChecked();
    });
});

test.describe("failures", () => {
    test("a DAO that does not exist", async ({page}) => {
        await page.goto("/dao/9/propose");
        await expect(page.getByTestId("not-found-card")).toContainText("DAO not found");
        await expect(page.getByTestId("not-found-card")).toContainText("We couldn't find one for this link. It may be on mainnet or testnet only.");
        await expect(page.getByTestId("not-found-card").getByRole("link", {name: "All DAOs"})).toHaveAttribute("href", "/");
    });
});
