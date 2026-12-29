import {describe, expect, it, vi} from "vitest";
import {type ReactNode, useState} from "react";
import {act, render, screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {createHiveGlowSystem, type DenomBranding, InfoTip} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";
import {rulesFor} from "@/test-support/css-rules";

vi.mock("@/components/ui/color-mode", () => ({
    useColorMode: () => ({colorMode: "dark", setColorMode: vi.fn(), toggleColorMode: vi.fn()}),
}));

import {TokenSiteTheme, TsDialog, TsDrawer} from "./index";

forbidNetwork();

const KIT: DenomBranding = {
    font: "inter",
    light: {background: "#FFFFFF", text: "#000000", primary: "#123456", secondary: "#654321"},
    dark: {background: "#0A0A0A", text: "#FAFAFA", primary: "#ABCDEF", secondary: "#FEDCBA"},
};

function renderInTheme(ui: ReactNode) {
    return render(<ChakraProvider value={defaultSystem}><TokenSiteTheme kit={KIT}>{ui}</TokenSiteTheme></ChakraProvider>);
}

describe("TsDialog", () => {
    it("keeps the focus where it is when only its close handler changes", async () => {
        function Counter() {
            const [count, setCount] = useState(0);
            return <TsDialog open sheet title="Vote" subtitle="#20 · Sell some" onClose={() => setCount(-1)}><button onClick={() => setCount(count + 1)}>{`Count ${count}`}</button></TsDialog>;
        }
        renderInTheme(<Counter/>);
        await userEvent.click(screen.getByRole("button", {name: "Count 0"}));

        expect(screen.getByRole("button", {name: "Count 1"})).toHaveFocus();
        expect(screen.getByRole("dialog", {name: "Vote"})).toHaveTextContent("#20 · Sell some");
        await userEvent.keyboard("{Escape}");
        expect(screen.getByRole("button", {name: "Count -1"})).toBeInTheDocument();
    });
});

describe("Escape with something open inside the layer", () => {
    it("closes the tip first, then the dialog", async () => {
        const onClose = vi.fn();
        renderInTheme(<TsDialog open title="Rules" onClose={onClose}><InfoTip label="About Turnout">Who must vote.</InfoTip></TsDialog>);
        await userEvent.click(screen.getByRole("button", {name: "About Turnout"}));
        expect(screen.getByText("Who must vote.")).toBeInTheDocument();

        await userEvent.keyboard("{Escape}");
        expect(screen.queryByText("Who must vote.")).not.toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
        await userEvent.keyboard("{Escape}");
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe("the focus of a layer whose content changes by itself", () => {
    function Steps() {
        const [sent, setSent] = useState(false);
        return sent ? <p>Confirm in your wallet</p> : <button onClick={() => setSent(true)}>Send</button>;
    }

    it.each([["dialog", TsDialog], ["drawer", TsDrawer]])("goes back into the %s when the focused element is gone", async (_, Layer) => {
        renderInTheme(<Layer open title="Vote" onClose={vi.fn()}><Steps/></Layer>);
        await userEvent.click(screen.getByRole("button", {name: "Send"}));

        expect(screen.getByText("Confirm in your wallet")).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole("dialog", {name: "Vote"})).toHaveFocus());
    });

    it("stays where it is when something else in it changes, or when it is outside the layer", async () => {
        const page = (text: ReactNode) => (
            <ChakraProvider value={defaultSystem}>
                <TokenSiteTheme kit={KIT}><button>Outside</button><TsDialog open title="Vote" onClose={vi.fn()}><button>Yes</button>{text}</TsDialog></TokenSiteTheme>
            </ChakraProvider>
        );
        const {rerender} = render(page(null));

        for (const [name, text] of [["Yes", <p key="odd">odd</p>], ["Outside", <span key="even">even</span>]] as const) {
            const button = screen.getByRole("button", {name});
            act(() => button.focus());
            await act(async () => rerender(page(text)));
            expect(screen.getByText(text.key!)).toBeInTheDocument();
            expect(button).toHaveFocus();
        }
    });
});

describe("TsDrawer", () => {
    it("renders outside the themed element and carries the theme variables itself", () => {
        renderInTheme(<TsDrawer open onClose={vi.fn()} title="Your wallet"><p>balance</p></TsDrawer>);

        const dialog = screen.getByRole("dialog", {name: "Your wallet"});
        expect(screen.getByTestId("token-site")).not.toContainElement(dialog);

        const layer = dialog.closest<HTMLElement>("[data-testid='token-site-layer']")!;
        expect(layer.style.getPropertyValue("--ts-dark-bg")).toBe("#0A0A0A");
        expect(layer.style.getPropertyValue("--ts-dark-pri")).toBe("#ABCDEF");
        expect(layer.style.getPropertyValue("--ts-light-bg")).toBe("#FFFFFF");
        expect(layer.style.getPropertyValue("--ts-dark-font")).toBe("'Inter', system-ui, sans-serif");
        expect(dialog).toHaveTextContent("balance");
    });

    it("renders nothing while closed", () => {
        renderInTheme(<TsDrawer open={false} onClose={vi.fn()} title="Your wallet"><p>balance</p></TsDrawer>);

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("closes from the close button and with Escape", async () => {
        const user = userEvent.setup();
        const onClose = vi.fn();
        renderInTheme(<TsDrawer open onClose={onClose} title="Your wallet"><p>balance</p></TsDrawer>);

        await user.click(screen.getByRole("button", {name: "Close"}));
        await user.keyboard("{Escape}");

        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it("closes when the backdrop is clicked", async () => {
        const user = userEvent.setup();
        const onClose = vi.fn();
        renderInTheme(<TsDrawer open onClose={onClose} title="Your wallet"><p>balance</p></TsDrawer>);

        const layer = screen.getByRole("dialog").closest<HTMLElement>("[data-testid='token-site-layer']")!;
        await user.click(layer.firstElementChild as HTMLElement);

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("keeps Tab inside the drawer and gives focus back to the opener on close", async () => {
        const user = userEvent.setup();

        function Harness() {
            const [open, setOpen] = useState(false);
            return (
                <>
                    <button type="button" onClick={() => setOpen(true)}>Open wallet</button>
                    <button type="button">Page link</button>
                    <TsDrawer open={open} onClose={() => setOpen(false)} title="Your wallet" icon={<span data-testid="mark"/>}>
                        <button type="button">Claim all</button>
                        <button type="button">Disconnect</button>
                    </TsDrawer>
                </>
            );
        }
        renderInTheme(<Harness/>);

        const opener = screen.getByRole("button", {name: "Open wallet"});
        await user.click(opener);
        const dialog = screen.getByRole("dialog", {name: "Your wallet"});
        expect(dialog).toContainElement(screen.getByTestId("mark"));
        expect(dialog).toHaveFocus();

        await user.tab();
        expect(screen.getByRole("button", {name: "Close"})).toHaveFocus();
        await user.tab();
        await user.tab();
        expect(screen.getByRole("button", {name: "Disconnect"})).toHaveFocus();
        await user.tab();
        expect(screen.getByRole("button", {name: "Close"})).toHaveFocus();
        await user.tab({shift: true});
        expect(screen.getByRole("button", {name: "Disconnect"})).toHaveFocus();

        await user.keyboard("{Escape}");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(opener).toHaveFocus();
    });
});

describe("TsDialog", () => {
    it("carries the theme variables in its portal too", () => {
        renderInTheme(<TsDialog open onClose={vi.fn()} title="Confirm burn"><p>sure?</p></TsDialog>);

        const layer = screen.getByRole("dialog", {name: "Confirm burn"}).closest<HTMLElement>("[data-testid='token-site-layer']")!;
        expect(layer.style.getPropertyValue("--ts-dark-sec")).toBe("#FEDCBA");
    });

    it("dims the page with the app's dark backdrop, not with the token's text colour", () => {
        render(
            <ChakraProvider value={createHiveGlowSystem("communities")}>
                <TokenSiteTheme kit={KIT}><TsDialog open onClose={vi.fn()} title="Confirm burn"><p>sure?</p></TsDialog></TokenSiteTheme>
            </ChakraProvider>,
        );

        const rules = rulesFor(screen.getByTestId("token-site-backdrop"));
        expect(rules).toMatch(/var\(--chakra-colors-hg-backdrop\)/);
        expect(rules).not.toMatch(/color-mix/);
    });
});
