import {useState} from "react";
import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import BigNumber from "bignumber.js";
import {composeActions, DEFAULT_DENOM_BRANDING, findAction, loadRelations, truncateAddress, type ActionContext, type ActionDraft, type RelationDeps} from "@bze/bze-ui-kit";
import {ALPHA, ctxWith, DAO, OTHER, SUB_ADDRESS, SUB_DAO, tokenCtx, tokenWith} from "@/test/composer-fixtures";
import {ActionsList} from "./actions-list";

vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useToast: () => ({toast: vi.fn()}),
}));

const formatCoin = (c: {denom: string; amount: string}) => `${Number(c.amount) / 1e6} ${c.denom === ALPHA ? "ALPHA" : c.denom}`;
const BETA = `factory/${OTHER}/beta`;
const beta = () => {
    const token = tokenWith({denom: BETA});
    return {...token, metadata: {...token.metadata, symbol: "BETA", name: "Beta"}};
};

const Harness = ({ctx, onDrafts = () => {}, staged = true}: {ctx: ActionContext; onDrafts?: (drafts: ActionDraft[]) => void; staged?: boolean}) => {
    const [drafts, setDrafts] = useState<ActionDraft[]>([]);
    return (
        <ChakraProvider value={defaultSystem}>
            <ActionsList
                staged={staged} drafts={drafts} composed={composeActions(drafts, ctx, findAction)} ctx={ctx} maxActions={16} formatCoin={formatCoin}
                onChange={(next) => { setDrafts(next); onDrafts(next); }}
            />
        </ChakraProvider>
    );
};

const openPicker = async () => {
    fireEvent.click(screen.getByTestId("add-action"));
    return screen.findByTestId("action-picker");
};
const choose = async (id: string, group = 0) => {
    const picker = await openPicker();
    fireEvent.click(within(within(picker).getAllByTestId("picker-group-token")[group]).getByTestId(`add-${id}`));
    await waitFor(() => expect(screen.queryByTestId("action-picker")).toBeNull());
    return screen.getByTestId("action-editor");
};
const type = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), {target: {value}});
const commit = () => fireEvent.click(screen.getByTestId("action-commit"));
const title = () => screen.getByTestId("action-card-title").textContent;
const detail = () => screen.getByTestId("action-preview").textContent;

describe("the Token group of the picker", () => {
    it("sits between Basics and This DAO, named after the token", async () => {
        render(<Harness ctx={tokenCtx()} />);
        const picker = await openPicker();
        expect([...picker.querySelectorAll("[data-testid^=picker-group-]")].map((g) => g.getAttribute("data-testid")).slice(0, 3))
            .toEqual(["picker-group-basics", "picker-group-token", "picker-group-this-dao"]);
        expect(within(picker).getByTestId("picker-group-token")).toHaveTextContent("Token · ALPHA");
    });

    it("has no minting rows once minting is off", async () => {
        render(<Harness ctx={tokenCtx({tokens: [tokenWith({mintable: false})]})} />);
        const group = within(await openPicker()).getByTestId("picker-group-token");
        expect(within(group).queryByTestId("add-token-mint")).toBeNull();
        expect(within(group).queryByTestId("add-token-stop-minting")).toBeNull();
        expect(within(group).getByTestId("add-token-burn")).toBeTruthy();
    });

    it("is not there for a DAO that is no token's admin", async () => {
        render(<Harness ctx={ctxWith({tokens: []})} />);
        expect(within(await openPicker()).queryByTestId("picker-group-token")).toBeNull();
    });

    it("is not there when one token's admin could not be read", async () => {
        const deps = (failing: boolean) => ({
            chain: {getDao: async () => null, getDaosByAdmin: async () => ({items: [], nextKey: null}), getBalances: async () => [], getStakeOptions: async () => []},
            scan: {daosNominating: async () => []},
            tokens: {
                allMetadata: async () => [tokenWith().metadata, beta().metadata],
                authority: async (denom: string) => {
                    if (failing && denom === BETA) throw new Error("HTTP 500");
                    return {admin: denom === ALPHA ? DAO.address : OTHER, mintable: true};
                },
                supply: async () => "1",
                fees: async () => tokenWith().fees!,
                brandKit: async () => null,
            },
        }) satisfies RelationDeps;
        const groups = async (failing: boolean) => {
            const {tokens} = await loadRelations(deps(failing), DAO);
            const {unmount} = render(<Harness ctx={tokenCtx({tokens})} />);
            const found = within(await openPicker()).queryAllByTestId("picker-group-token").length;
            unmount();
            return found;
        };
        expect(await groups(false)).toBe(1);
        expect(await groups(true)).toBe(0);
    });

    it("the inline list has the same group", async () => {
        const onDrafts = vi.fn();
        render(<Harness ctx={tokenCtx({tokens: [tokenWith(), beta()]})} staged={false} onDrafts={onDrafts} />);
        const groups = within(await openPicker()).getAllByTestId("picker-group-token");
        fireEvent.click(within(groups[1]).getByTestId("add-token-metadata"));
        expect(onDrafts.mock.lastCall?.[0]).toMatchObject([{type: "token-metadata", fields: {denom: BETA}}]);
        expect(screen.getByTestId("token-name")).toHaveValue("Beta");
    });
});

describe("the token forms", () => {
    it("mint: where it goes, the supply after, and the card in the proposal's words", async () => {
        render(<Harness ctx={tokenCtx()} />);
        const editor = await choose("token-mint");
        expect(within(editor).getByRole("heading")).toHaveTextContent("Mint ALPHA");
        expect(editor).toHaveTextContent("The DAO's treasury");
        expect(screen.getByTestId("token-supply")).toHaveTextContent("210,322");
        expect(screen.queryByTestId("token-denom")).toBeNull();
        type("token-amount", "10000");
        expect(screen.getByTestId("token-supply")).toHaveTextContent("210,322 → 220,322");
        commit();
        expect(title()).toBe("Mint 10000 ALPHA to the DAO");
        expect(detail()).toBe("Supply 210,322 → 220,322");
        expect(screen.queryByTestId("action-json")).toBeNull();
    });

    it("burn: never more than the treasury holds", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-burn");
        expect(screen.getByTestId("token-held")).toHaveTextContent("The treasury holds 15,000 ALPHA");
        type("token-amount", "15001");
        expect(screen.getByTestId("action-error")).toHaveTextContent("The treasury holds less than this.");
        commit();
        expect(screen.queryByTestId("action-row")).toBeNull();
        type("token-amount", "1000");
        expect(screen.getByTestId("token-supply")).toHaveTextContent("210,322 → 209,322");
        commit();
        expect(title()).toBe("Burn 1000 ALPHA from the DAO");
    });

    it("burn: what the rest of the list takes and mints counts", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-burn");
        type("token-amount", "10000");
        commit();
        await choose("token-burn");
        type("token-amount", "10000");
        expect(screen.getByTestId("action-error")).toHaveTextContent("Together with the actions before it, this takes more ALPHA than the treasury holds.");
        commit();
        // still open: it was not added
        fireEvent.click(screen.getByTestId("action-cancel"));
        expect(screen.getAllByTestId("action-row")).toHaveLength(1);

        await choose("token-mint");
        type("token-amount", "5000");
        commit();
        await choose("token-burn");
        expect(screen.getByTestId("token-held")).toHaveTextContent("The treasury holds 20,000 ALPHA, counting what this list mints before it");
        type("token-amount", "10000");
        commit();
        expect(screen.getAllByTestId("action-row")).toHaveLength(3);
        expect(screen.queryByTestId("action-error")).toBeNull();
    });

    it("a token whose decimals nobody knows takes no amount", async () => {
        const token = tokenWith();
        render(<Harness ctx={tokenCtx({tokens: [{...token, metadata: {...token.metadata, display: ""}}], decimalsOf: () => null})} />);
        await choose("token-mint");
        expect(screen.getByTestId("token-decimals-unknown")).toHaveTextContent("The decimals of ALPHA are not known");
        expect(screen.queryByTestId("token-amount")).toBeNull();
        commit();
        expect(screen.queryByTestId("action-row")).toBeNull();
    });

    it("turn off minting: what ends, what stays, no phrase to type", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-stop-minting");
        expect(screen.getByTestId("token-ends")).toHaveTextContent("Minting ALPHA, by anyone, ever");
        expect(screen.getByTestId("token-stays")).toHaveTextContent("The DAO stays ALPHA's admin");
        expect(screen.getByTestId("token-supply")).toHaveTextContent("210,322 ALPHA");
        commit();
        expect(title()).toBe("Turn off minting of ALPHA for good");
        expect(detail()).toBe("Nobody can mint it again");
    });

    it("name and description: counters, and the ticker stays", async () => {
        render(<Harness ctx={tokenCtx()} />);
        const editor = await choose("token-metadata");
        expect(screen.getByTestId("token-name-count")).toHaveTextContent("9 / 64 characters");
        expect(editor).toHaveTextContent("The ticker can't change.");
        // nothing changed yet: said only when it is added
        expect(screen.queryByTestId("action-error")).toBeNull();
        commit();
        expect(screen.getByTestId("action-error")).toHaveTextContent("same as today");
        type("token-name", "Alpha Crew");
        commit();
        expect(title()).toBe("Change ALPHA's name and description");
        expect(detail()).toBe("Name: Alpha Crew");
    });

    it("fees: lists what changes, and the defaults are one click away", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-fees");
        expect(screen.queryByTestId("token-fee-changes")).toBeNull();
        type("token-transfer-fee", "1");
        expect(screen.getByTestId("token-fee-changes")).toHaveTextContent("Transfer fee 0% → 1%");
        fireEvent.click(screen.getByTestId("token-fees-reset"));
        expect(screen.getByTestId("token-transfer-fee")).toHaveValue("0");
        type("token-transfer-fee", "1");
        commit();
        expect(title()).toBe("Change ALPHA's fees");
        expect(detail()).toBe("Transfer fee 0% → 1%");
    });

    it("brand kit: a template fills the font and both palettes, then a colour can be changed", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-brand-kit");
        // no kit yet: nothing to remove, and it starts from Honey
        expect(screen.queryByTestId("brand-kit-mode")).toBeNull();
        expect(screen.getByTestId("brand-template-honey")).toHaveAttribute("aria-pressed", "true");
        expect(screen.queryByTestId("brand-template-ink-paper")).toBeNull();
        fireEvent.click(screen.getByTestId("brand-templates-all"));
        expect(screen.getAllByTestId(/^brand-template-/)).toHaveLength(20);
        fireEvent.click(screen.getByTestId("brand-template-ocean"));
        expect(screen.getByTestId("brand-font")).toHaveValue("inter");
        expect(screen.getByTestId("brand-dark-primary")).toHaveValue("#38BDF8");
        expect(screen.getByTestId("brand-preview-light")).toHaveTextContent("AlphaTeamStake your ALPHAGet ALPHA");
        type("brand-dark-primary", "#38B");
        expect(screen.getByTestId("action-error")).toHaveTextContent("Dark primary: Use a 6-digit hex colour");
        type("brand-dark-primary", "#38BDFF");
        commit();
        expect(title()).toBe("Change ALPHA's brand kit");
        expect(detail()).toBe("Inter · light and dark colours");
    });

    it("brand kit: removing the one it has", async () => {
        render(<Harness ctx={tokenCtx({tokens: [tokenWith({brandKit: {kit: DEFAULT_DENOM_BRANDING}})]})} />);
        const editor = await choose("token-brand-kit");
        fireEvent.click(screen.getByTestId("brand-kit-mode"));
        expect(within(editor).getByRole("heading")).toHaveTextContent("Remove brand kit");
        expect(screen.getByTestId("brand-kit-remove")).toHaveTextContent("ALPHA goes back to the default look.");
        commit();
        expect(title()).toBe("Remove ALPHA's brand kit");
        expect(screen.queryByTestId("action-preview")).toBeNull();
    });

    it("brand kit: one that could not be read can be neither edited nor removed", async () => {
        render(<Harness ctx={tokenCtx({tokens: [tokenWith({brandKit: null})]})} />);
        await choose("token-brand-kit");
        expect(screen.getByTestId("brand-kit-unread")).toHaveTextContent("The brand kit of ALPHA could not be read.");
        expect(screen.queryByTestId("brand-kit-mode")).toBeNull();
        expect(screen.queryByTestId("brand-dark-primary")).toBeNull();
        commit();
        expect(screen.queryByTestId("action-row")).toBeNull();
    });

    it("brand kit: a second one starts from the first, and an applied template stays whole when it is moved", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-brand-kit");
        type("brand-dark-primary", "#123456");
        commit();
        await choose("token-brand-kit");
        expect(screen.getByTestId("brand-dark-primary")).toHaveValue("#123456");
        fireEvent.click(screen.getByTestId("brand-template-ocean"));
        commit();
        fireEvent.click(screen.getAllByTestId("action-move-up")[1]);
        fireEvent.click(screen.getAllByTestId("action-edit")[0]);
        expect(screen.getByTestId("brand-template-ocean")).toHaveAttribute("aria-pressed", "true");
    });

    it("a second fees action starts from the first one's values, and follows it when it is moved or removed", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-fees");
        type("token-transfer-fee", "1");
        commit();
        await choose("token-fees");
        expect(screen.getByTestId("token-transfer-fee")).toHaveValue("1");
        type("token-gas-surcharge", "50");
        commit();
        const details = () => screen.getAllByTestId("action-preview").map((e) => e.textContent);
        expect(details()).toEqual(["Transfer fee 0% → 1%", "Gas surcharge 0% → 50%"]);
        // the second one first: each still changes its own setting only
        fireEvent.click(screen.getAllByTestId("action-move-up")[1]);
        expect(details()).toEqual(["Gas surcharge 0% → 50%", "Transfer fee 0% → 1%"]);
        // without the transfer fee action nothing of it is left
        fireEvent.click(screen.getAllByTestId("action-remove")[1]);
        expect(details()).toEqual(["Gas surcharge 0% → 50%"]);
        fireEvent.click(screen.getByTestId("action-edit"));
        expect(screen.getByTestId("token-transfer-fee")).toHaveValue("0");
        expect(screen.getByTestId("token-gas-surcharge")).toHaveValue("50");
    });

    it("what an earlier action ends is not offered any more, and is refused when it is moved before", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-mint");
        type("token-amount", "5");
        commit();
        await choose("token-stop-minting");
        commit();
        expect(within(await openPicker()).queryByTestId("add-token-mint")).toBeNull();
        fireEvent.click(within(screen.getByTestId("action-picker")).getByRole("button", {name: "Close"}));
        await waitFor(() => expect(screen.queryByTestId("action-picker")).toBeNull());
        fireEvent.click(screen.getAllByTestId("action-move-up")[1]);
        expect(within(screen.getAllByTestId("action-row")[1]).getByTestId("action-error")).toHaveTextContent("An earlier action turns off minting ALPHA for good.");
    });

    it("an open form follows the token: an untouched value is the new one, a typed one stays", async () => {
        const {rerender} = render(<Harness ctx={tokenCtx()} />);
        await choose("token-fees");
        type("token-gas-surcharge", "50");
        const {fees} = tokenWith();
        rerender(<Harness ctx={tokenCtx({tokens: [tokenWith({fees: {...fees!, transferFee: fees!.transferFee.plus("0.01")}})]})} />);
        expect(screen.getByTestId("token-transfer-fee")).toHaveValue("1");
        expect(screen.getByTestId("token-gas-surcharge")).toHaveValue("50");
        commit();
        expect(detail()).toBe("Gas surcharge 0% → 50%");
    });

    it("\"Reset to defaults\" sets all three fees: a fee that changes afterwards is still reset", async () => {
        const at = (transferFee: number) => tokenCtx({tokens: [tokenWith({fees: {communityPool: "", transferFee: new BigNumber(transferFee), gasSurcharge: new BigNumber(0.1)}})]});
        const {rerender} = render(<Harness ctx={at(0)} />);
        await choose("token-fees");
        fireEvent.click(screen.getByTestId("token-fees-reset"));
        rerender(<Harness ctx={at(0.05)} />);
        expect(screen.getByTestId("token-transfer-fee")).toHaveValue("0");
        // touching another field does not undo that
        type("token-gas-surcharge", "20");
        expect(screen.getByTestId("token-transfer-fee")).toHaveValue("0");
        commit();
        expect(detail()).toBe("Transfer fee 5% → 0% · Gas surcharge 10% → 20%");
    });

    it("a name typed back to what it was stays the user's", async () => {
        const {rerender} = render(<Harness ctx={tokenCtx()} />);
        await choose("token-metadata");
        type("token-name", "Alpha Crew");
        type("token-name", "AlphaTeam");
        const token = tokenWith();
        rerender(<Harness ctx={tokenCtx({tokens: [{...token, metadata: {...token.metadata, name: "Renamed", description: "Rewritten"}}]})} />);
        expect(screen.getByTestId("token-name")).toHaveValue("AlphaTeam");
        expect(screen.getByTestId("token-description")).toHaveValue("Rewritten");
    });

    it("the supply counts what the list mints before the action", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-mint");
        type("token-amount", "10000");
        commit();
        await choose("token-stop-minting");
        expect(screen.getByTestId("token-supply")).toHaveTextContent("220,322 ALPHA");
        fireEvent.click(screen.getByTestId("action-cancel"));
        await choose("token-mint");
        type("token-amount", "1");
        commit();
        expect(screen.getAllByTestId("action-preview").map((e) => e.textContent)).toEqual(["Supply 210,322 → 220,322", "Supply 220,322 → 220,323"]);
    });

    it("transfer and renounce the token's admin", async () => {
        render(<Harness ctx={tokenCtx()} />);
        await choose("token-transfer-admin");
        expect(screen.getByTestId("token-admin-now")).toHaveTextContent(DAO.name);
        expect(screen.getByTestId("token-transfer-note")).toHaveTextContent("The DAO can no longer change ALPHA, and it leaves ALPHA's page together with its SubDAOs.");
        type("token-new-admin", OTHER);
        commit();
        expect(title()).toBe(`Make ${truncateAddress(OTHER)} the admin of ALPHA`);
        fireEvent.click(screen.getByTestId("action-remove"));

        await choose("token-renounce-admin");
        expect(screen.getByTestId("token-ends")).toHaveTextContent("The DAO on ALPHA's page");
        commit();
        expect(title()).toBe("Give up the admin of ALPHA");
        expect(detail()).toBe("Ends minting for good, and every other change");
    });

    it("with several tokens the form names the one picked and can switch", async () => {
        render(<Harness ctx={tokenCtx({tokens: [tokenWith(), beta()]})} />);
        await choose("token-metadata", 1);
        expect(screen.getByTestId("token-denom")).toHaveValue(BETA);
        expect(screen.getByTestId("token-name")).toHaveValue("Beta");
        expect(screen.queryByTestId("action-error")).toBeNull();
        type("token-denom", ALPHA);
        expect(screen.getByTestId("token-name")).toHaveValue("AlphaTeam");
    });

    it("a SubDAO's token is offered only among the SubDAO's own actions", async () => {
        const ctx = tokenCtx({subDaos: [SUB_DAO], tokens: [tokenWith({admin: SUB_ADDRESS})]});
        render(<Harness ctx={ctx} />);
        const picker = await openPicker();
        expect(within(picker).queryByTestId("picker-group-token")).toBeNull();
        fireEvent.click(within(picker).getByTestId(`manage-sub-dao-${SUB_DAO.dao.id}`));
        await waitFor(() => expect(screen.queryByTestId("action-picker")).toBeNull());
        fireEvent.click(within(screen.getByTestId("nested-actions")).getByTestId("add-action"));
        expect(within(await screen.findByTestId("action-picker")).getByTestId("picker-group-token")).toHaveTextContent("Token · ALPHA");
    });
});

describe("Change admin, the DAO's own", () => {
    it("says it is not the token's, only when the DAO is a token's admin", async () => {
        const open = async (ctx: ActionContext) => {
            const {unmount} = render(<Harness ctx={ctx} />);
            fireEvent.click(within(await openPicker()).getByTestId("add-nominate-admin"));
            const subtitle = (await screen.findByTestId("action-editor")).querySelector("[data-testid=action-subtitle]")?.textContent ?? null;
            unmount();
            return subtitle;
        };
        expect(await open(tokenCtx())).toBe(`Of ${DAO.name}, not of ALPHA`);
        expect(await open(ctxWith())).toBeNull();
    });
});
