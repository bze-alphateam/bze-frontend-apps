import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import BigNumber from "bignumber.js";

const ASSETS: Record<string, { denom: string; ticker: string; name: string; decimals: number }> = {
    ubze: { denom: "ubze", ticker: "BZE", name: "BeeZee", decimals: 6 },
    "ibc/ABC": { denom: "ibc/ABC", ticker: "ATOM", name: "Atom", decimals: 6 },
};

// Message type URLs on the x/circuit disable list.
const pausedMock = vi.hoisted(() => ({ urls: [] as string[] }));

vi.mock("@interchain-kit/react", () => ({ useChain: () => ({ address: "bze1me" }) }));
vi.mock("@/components/ui/asset_logo", () => ({ AssetLogo: () => null }));
vi.mock("@/components/ui/burner/dialog", () => ({
    BurnerDialog: ({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) => <div><h2>{title}</h2>{children}{footer}</div>,
    CoinRow: () => null,
    InsetRow: () => null,
}));
vi.mock("@bze/bze-ui-kit", async (importActual) => {
    const actual = await importActual<typeof import("@bze/bze-ui-kit")>();
    return {
        ...actual,
        useAssets: () => ({ getAsset: (d: string) => ASSETS[d], denomDecimals: () => 6 }),
        useBalances: () => ({ assetsBalances: Object.values(ASSETS).map(a => ({ ...a, amount: new BigNumber(5_000_000) })) }),
        useBalance: () => ({ balance: { amount: new BigNumber(5_000_000) } }),
        useMaxSpendable: () => ({ inputValue: "5" }),
        useCanAffordTx: () => ({ canAfford: true }),
        useToast: () => ({ toast: { error: vi.fn() } }),
        useBZETx: () => ({ tx: vi.fn() }),
        usePausedMessages: (urls: string[]) => {
            const paused = urls.filter(u => pausedMock.urls.includes(u));
            return { paused, isPaused: paused.length > 0 };
        },
    };
});

import { BurnModal } from "./burn-modal";

const renderModal = (preselectedCoin?: string) =>
    render(<BurnModal isOpen onClose={vi.fn()} preselectedCoin={preselectedCoin}/>, {
        wrapper: ({ children }: { children: ReactNode }) => <ChakraProvider value={defaultSystem}>{children}</ChakraProvider>,
    });

beforeEach(() => {
    pausedMock.urls = [];
    // jsdom lacks what Chakra's Select (zag) touches when it opens.
    Element.prototype.scrollTo = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("BurnModal wording", () => {
    it("uses Lock wording for a preselected IBC coin", () => {
        renderModal("ibc/ABC");

        expect(screen.getByRole("heading", { name: "Lock ATOM" })).toBeInTheDocument();
        expect(screen.getByText("Amount of ATOM to Lock")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Lock it!/ })).toBeInTheDocument();
        expect(screen.getByText("Warning: locked forever")).toBeInTheDocument();
        expect(screen.queryByText(/Burn it!/)).not.toBeInTheDocument();
    });

    it("keeps Burn wording for a preselected native coin", () => {
        renderModal("ubze");

        expect(screen.getByRole("heading", { name: "Burn BZE" })).toBeInTheDocument();
        expect(screen.getByText("Amount of BZE to Burn")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Burn it!/ })).toBeInTheDocument();
        expect(screen.getByText("Warning: No Take-Backs!")).toBeInTheDocument();
    });

    it("starts with Burn wording and switches to Lock wording when an IBC coin is picked", async () => {
        const { default: userEvent } = await import("@testing-library/user-event");
        const user = userEvent.setup();
        renderModal();

        expect(screen.getByRole("heading", { name: "Burn your tokens" })).toBeInTheDocument();
        expect(screen.getByText("Select Token to Burn")).toBeInTheDocument();

        await user.click(screen.getByRole("combobox"));
        await user.click(await screen.findByText(/ATOM - /));

        expect(screen.getByRole("heading", { name: "Lock your tokens" })).toBeInTheDocument();
        expect(screen.getByText("Select Token to Lock")).toBeInTheDocument();
        expect(screen.getByText("Amount of ATOM to Lock")).toBeInTheDocument();
    });
});

describe("BurnModal with the burn message paused", () => {
    const NOTICE = "This action is paused on BeeZee for now.";
    const fill = async () => {
        const { fireEvent } = await import("@testing-library/react");
        fireEvent.change(screen.getByPlaceholderText("0.00 BZE"), { target: { value: "1" } });
    };

    it("shows the notice and disables Burn it! when MsgFundBurner is on the disable list", async () => {
        pausedMock.urls = ["/bze.burner.MsgFundBurner"];
        renderModal("ubze");
        await fill();

        expect(screen.getByText(NOTICE)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Burn it!/ })).toBeDisabled();
    });

    it("is unchanged when another message type is paused", async () => {
        pausedMock.urls = ["/bze.burner.MsgJoinRaffle"];
        renderModal("ubze");
        await fill();

        expect(screen.queryByText(NOTICE)).toBeNull();
        expect(screen.getByRole("button", { name: /Burn it!/ })).toBeEnabled();
    });

    it("is unchanged when nothing is paused", async () => {
        renderModal("ubze");
        await fill();

        expect(screen.queryByText(NOTICE)).toBeNull();
        expect(screen.getByRole("button", { name: /Burn it!/ })).toBeEnabled();
    });
});

// A guard, not proof of the clipping fix: jsdom has no layout and BurnerDialog is mocked, so the
// clipping itself is never exercised here. It keeps the list's max height tied to the room the
// popper measured. The Burner dialog scrolls inside, so its positioner clips anything past the
// screen edge, and a list with a fixed 24rem height hid its last coins on short screens.
describe("BurnModal coin picker", () => {
    it("keeps the coin list's max height tied to --available-height", async () => {
        const { fireEvent } = await import("@testing-library/react");
        renderModal();
        fireEvent.click(screen.getByRole("combobox"));

        expect(getComputedStyle(screen.getByRole("listbox", { hidden: true })).maxHeight).toContain("var(--available-height");
    });
});
