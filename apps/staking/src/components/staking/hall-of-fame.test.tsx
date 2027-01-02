import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import type { ValidatorSDKType } from "@bze/bzejs/cosmos/staking/v1beta1/staking";
import { parseHallOfFame, type HallOfFame } from "@/lib/hall-of-fame";

// The section and the badge with Scan's answer handed in (the fetch is mocked one level up, in the
// hook's tests); ui-kit's useAssets is stubbed for the decimals and the ticker.
const { useAssetsMock } = vi.hoisted(() => ({ useAssetsMock: vi.fn() }));

vi.mock("@bze/bze-ui-kit", async (importActual) => {
    const actual = await importActual<typeof import("@bze/bze-ui-kit")>();
    return { ...actual, useAssets: () => useAssetsMock() };
});

import { HallOfFameBadge, HallOfFameSection } from "./hall-of-fame";
import { ValidatorsList } from "./validators-list";

function validator(operator: string, moniker: string, tokens: string, rate = "0.05"): ValidatorSDKType {
    return {
        operator_address: operator,
        tokens,
        jailed: false,
        description: { moniker },
        commission: { commission_rates: { rate } },
    } as unknown as ValidatorSDKType;
}

const ALICE = validator("bzevaloper1alice", "Alice Node", "3000000");
const BOB = validator("bzevaloper1bob", "Bob Stake", "2000000", "0.1");
const CAROL = validator("bzevaloper1carol", "Carol", "9000000");
const VALIDATORS = [CAROL, ALICE, BOB];

const RULES = { proposals: 4, max_missed_blocks: 10, signed_blocks_window: 10000, max_seconds_back: 600, upgrade: { height: 100, name: "v8.3.0" } };

const item = (operator: string, missed: number) => ({
    operator_address: operator,
    moniker: "as Scan names it",
    missed_blocks: missed,
    signed_blocks_window: 10000,
    recent_votes: { voted: 4, of: 4 },
});

// Scan's order (voting power ascending), with a member the chain list doesn't have.
const FAME: HallOfFame = parseHallOfFame({
    items: [item("bzevaloper1bob", 2), item("bzevaloper1gone", 0), item("bzevaloper1alice", 0)],
    next_cursor: null,
    rules: RULES,
});

const wrapper = ({ children }: { children: ReactNode }) => <ChakraProvider value={defaultSystem}>{children}</ChakraProvider>;

function renderSection(fame: HallOfFame | null, onDelegate = vi.fn()) {
    render(<HallOfFameSection fame={fame} validators={VALIDATORS} logos={{}} onDelegate={onDelegate} />, { wrapper });
    return onDelegate;
}

beforeEach(() => {
    useAssetsMock.mockReset();
    useAssetsMock.mockReturnValue({ nativeAsset: { denom: "ubze", ticker: "BZE", decimals: 6 } });
});

describe("HallOfFameSection", () => {
    it("lists the members in Scan's order with their voting power, commission and missed blocks, skipping unknown ones", () => {
        renderSection(FAME);

        const cards = screen.getAllByTestId("hall-of-fame-card");
        expect(cards).toHaveLength(2);
        expect(cards[0]).toHaveTextContent("Bob Stake");
        expect(cards[1]).toHaveTextContent("Alice Node");
        expect(screen.queryByText("Carol")).not.toBeInTheDocument();

        expect(within(cards[0]).getByText("Voting power").nextSibling).toHaveTextContent("2 BZE");
        expect(within(cards[0]).getByText("Commission").nextSibling).toHaveTextContent("10%");
        expect(within(cards[0]).getByTestId("hall-of-fame-missed")).toHaveTextContent("Missed 2 of the last 10,000 blocks (10 allowed)");
        expect(within(cards[1]).getByTestId("hall-of-fame-missed")).toHaveTextContent("Missed no blocks in the last 10,000 blocks (10 allowed)");
    });

    it("explains the rule with the values Scan sent", () => {
        renderSection(FAME);
        expect(screen.getByTestId("hall-of-fame-rule")).toHaveTextContent(
            "Active validators that voted on every one of the last 4 proposals, whatever their vote, missed no more than 10 of the last 10,000 blocks and came back within 10 minutes of the v8.3.0 upgrade halt.",
        );
    });

    it("follows different rules, so nothing in the explanation is hardcoded", () => {
        renderSection(
            parseHallOfFame({
                items: [{ ...item("bzevaloper1alice", 0), recent_votes: { voted: 6, of: 6 } }],
                rules: { proposals: 6, max_missed_blocks: 50, signed_blocks_window: 20000, max_seconds_back: 300, upgrade: null },
            }),
        );
        const text = screen.getByTestId("hall-of-fame-rule");
        expect(text).toHaveTextContent(
            "Active validators that voted on every one of the last 6 proposals, whatever their vote, missed no more than 50 of the last 20,000 blocks.",
        );
        expect(text).not.toHaveTextContent(/upgrade|10,000|\b4\b/);
        expect(screen.getByTestId("hall-of-fame-missed")).toHaveTextContent("(50 allowed)");
    });

    it("opens the delegate form for the validator whose Delegate was pressed", async () => {
        const user = userEvent.setup();
        const onDelegate = renderSection(FAME);

        await user.click(screen.getByRole("button", { name: "Delegate to Alice Node" }));

        expect(onDelegate).toHaveBeenCalledTimes(1);
        expect(onDelegate).toHaveBeenCalledWith(ALICE);
    });

    it("shows nothing while Scan hasn't answered or failed, or when no member is a known validator", () => {
        renderSection(null);
        expect(screen.queryByTestId("hall-of-fame")).not.toBeInTheDocument();

        renderSection(parseHallOfFame({ items: [item("bzevaloper1gone", 0)], rules: RULES }));
        expect(screen.queryByTestId("hall-of-fame")).not.toBeInTheDocument();
        expect(screen.queryByText(/Hall of Fame/)).not.toBeInTheDocument();
    });
});

describe("ValidatorsList Hall of Fame badge", () => {
    it("crowns the members only, with a button explaining their place", () => {
        render(<ValidatorsList validators={VALIDATORS} onStake={vi.fn()} logos={{}} fame={FAME} />, { wrapper });

        expect(screen.getAllByRole("button", { name: "Hall of Fame member" })).toHaveLength(2);
        const alice = screen.getByText("Alice Node").parentElement as HTMLElement;
        expect(within(alice).getByRole("button", { name: "Hall of Fame member" })).toHaveAccessibleDescription(
            /Voted on all of the last 4 proposals.*Missed no blocks in the last 10,000 blocks \(10 allowed\)/,
        );
        const carol = screen.getByText("Carol").parentElement as HTMLElement;
        expect(within(carol).queryByTestId("hall-of-fame-badge")).not.toBeInTheDocument();
    });

    it("crowns nobody while the Hall of Fame is unknown or failed", () => {
        render(<ValidatorsList validators={VALIDATORS} onStake={vi.fn()} logos={{}} fame={null} />, { wrapper });
        expect(screen.queryByTestId("hall-of-fame-badge")).not.toBeInTheDocument();
    });
});

describe("HallOfFameBadge", () => {
    const renderBadge = (onRowClick = vi.fn()) => {
        render(
            <div>
                {/* The card the badge sits in: its own click must never fire from the crown. */}
                <div onClick={onRowClick} data-testid="row">
                    <HallOfFameBadge member={FAME.items[0]} rules={FAME.rules} />
                </div>
                <button type="button">elsewhere</button>
            </div>,
            { wrapper },
        );
        return onRowClick;
    };
    const explanation = () => screen.getByRole("tooltip", { hidden: true });

    it("opens on a tap without clicking the row, and closes on a tap elsewhere", async () => {
        const user = userEvent.setup();
        const onRowClick = renderBadge();
        expect(explanation()).not.toBeVisible();

        await user.click(screen.getByRole("button", { name: "Hall of Fame member" }));
        expect(explanation()).toBeVisible();
        expect(explanation()).toHaveTextContent("Missed 2 of the last 10,000 blocks (10 allowed)");
        expect(screen.getByRole("button", { name: "Hall of Fame member" })).toHaveAttribute("aria-expanded", "true");
        expect(onRowClick).not.toHaveBeenCalled();

        await user.click(screen.getByRole("button", { name: "elsewhere" }));
        expect(explanation()).not.toBeVisible();
    });

    it("opens on keyboard focus and closes on Escape", async () => {
        const user = userEvent.setup();
        renderBadge();

        await user.tab();
        expect(screen.getByRole("button", { name: "Hall of Fame member" })).toHaveFocus();
        expect(explanation()).toBeVisible();

        await user.keyboard("{Escape}");
        expect(explanation()).not.toBeVisible();
    });

    it("opens on hover and closes when the pointer leaves", async () => {
        const user = userEvent.setup();
        renderBadge();

        await user.hover(screen.getByRole("button", { name: "Hall of Fame member" }));
        expect(explanation()).toBeVisible();
        await user.unhover(screen.getByRole("button", { name: "Hall of Fame member" }));
        expect(explanation()).not.toBeVisible();
    });
});
