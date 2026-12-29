import type {Page} from "@playwright/test";
import {connectWallet, installFakeKeplr} from "./support/fake-keplr";
import {expect, test, type MockNetwork} from "./support/mock-network";

// The composer's token actions. DAO 2 "Founders" is made the tokenfactory admin of TUSDC (6 decimals); the
// recorded fixtures give every factory token an outside admin.
// a member of DAO 2
const WALLET = "bze1qqqpkg3fxqmnu32v2ddxz6r0we7cfzuju395lw";
const DAO_2_ADDRESS = "bze1qpnpkg3fxqmnu32v2ddxz6r0we7cfzuju9qjws";
const TUSDC = "factory/bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l/testusd";

const COLORS = {background: "#FFFFFF", text: "#111827", primary: "#D97706", secondary: "#6B7280"};

function administer(network: MockNetwork, mintable: boolean) {
    const answer = (path: string, body: unknown) => network.use("lcd", {path, query: {denom: TUSDC}, status: 200, body});
    answer("/bze/tokenfactory/denom_authority", {denomAuthority: {admin: DAO_2_ADDRESS, mintable}});
    answer("/cosmos/bank/v1beta1/supply/by_denom", {amount: {denom: TUSDC, amount: "210322000000"}});
    answer("/bze/tokenfactory/denom_config", {config: {community_pool: "", transfer_fee: "0.000000000000000000", gas_surcharge: "0.000000000000000000"}});
    answer("/bze/tokenfactory/denom_branding", {branding: {font: "roboto", light: COLORS, dark: COLORS}});
}

/** Opens the composer with the wallet connected and its sidebar closed. */
const openComposer = async (page: Page) => {
    await installFakeKeplr(page, WALLET);
    await page.goto("/dao/2/propose");
    await connectWallet(page);
    const backdrop = page.getByTestId("sidebar-backdrop");
    await expect(async () => {
        if ((await backdrop.count()) > 0) await backdrop.click({position: {x: 5, y: 5}});
        await expect(backdrop).toHaveCount(0, {timeout: 1000});
    }).toPass({timeout: 15_000});
};

const openPicker = async (page: Page) => {
    await page.getByTestId("add-action").click();
    return page.getByTestId("action-picker");
};

test("the admin DAO mints and changes the fees of its token", async ({page, network}) => {
    administer(network, true);
    await openComposer(page);

    const group = (await openPicker(page)).getByTestId("picker-group-token");
    await expect(group).toContainText("Token · TUSDC");
    await group.getByTestId("add-token-mint").click();
    await expect(page.getByTestId("action-editor").getByRole("heading")).toHaveText("Mint TUSDC");
    await page.getByTestId("token-amount").fill("10000");
    await expect(page.getByTestId("token-supply")).toHaveText("210,322 → 220,322");
    await page.getByTestId("action-commit").click();
    await expect(page.getByTestId("action-card-title")).toHaveText(/^Mint 10,?000 TUSDC to the DAO$/);
    await expect(page.getByTestId("action-preview")).toHaveText("Supply 210,322 → 220,322");

    await (await openPicker(page)).getByTestId("add-token-fees").click();
    await page.getByTestId("token-transfer-fee").fill("6");
    await expect(page.getByTestId("action-error")).toHaveText("Transfer fee can be at most 5%.");
    await page.getByTestId("token-transfer-fee").fill("1");
    await expect(page.getByTestId("token-fee-changes")).toContainText("Transfer fee 0% → 1%");
    await page.getByTestId("action-commit").click();
    await expect(page.getByTestId("action-card-title").nth(1)).toHaveText("Change TUSDC's fees");
});

test("the admin DAO changes and removes the brand kit of its token", async ({page, network}) => {
    administer(network, true);
    await page.goto("/dao/2/propose");
    await (await openPicker(page)).getByTestId("add-token-brand-kit").click();
    await expect(page.getByTestId("brand-font")).toHaveValue("roboto");
    await page.getByTestId("brand-template-ocean").click();
    await expect(page.getByTestId("brand-light-primary")).toHaveValue("#0369A1");
    await page.getByTestId("action-commit").click();
    await expect(page.getByTestId("action-card-title")).toHaveText("Change TUSDC's brand kit");
    await expect(page.getByTestId("action-preview")).toHaveText("Inter · light and dark colours");

    await (await openPicker(page)).getByTestId("add-token-brand-kit").click();
    await page.getByTestId("brand-kit-mode").click();
    await page.getByTestId("action-commit").click();
    await expect(page.getByTestId("action-card-title").nth(1)).toHaveText("Remove TUSDC's brand kit");
});

test("once minting is off there is no mint action", async ({page, network}) => {
    administer(network, false);
    await openComposer(page);
    const group = (await openPicker(page)).getByTestId("picker-group-token");
    await expect(group.getByTestId("add-token-burn")).toBeVisible();
    await expect(group.getByTestId("add-token-mint")).toHaveCount(0);
    await expect(group.getByTestId("add-token-stop-minting")).toHaveCount(0);
});

test("a DAO that is no token's admin has no Token group", async ({page}) => {
    await openComposer(page);
    const picker = await openPicker(page);
    await expect(picker.getByTestId("picker-group-basics")).toBeVisible();
    await expect(picker.getByTestId("picker-group-token")).toHaveCount(0);
});
