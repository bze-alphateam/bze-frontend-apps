import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import BigNumber from "bignumber.js";
import type { Asset } from "@bze/bze-ui-kit";
import { rulesFor } from "@/test-support/css-rules";

// The details read the asset's markets and pools and each row's assets through ui-kit.
// Those hooks are fed one BZE/USDC market and one BZE/USDC pool; the logos stay real.
const { BZE, USDC } = vi.hoisted(() => {
    const asset = (denom: string, ticker: string) => ({
        type: "Native", denom, decimals: 6, name: ticker, ticker, logo: "", stable: false, verified: true, supply: 1000n,
    });
    return { BZE: asset("ubze", "BZE"), USDC: asset("uusdc", "USDC") };
});

// The token-control check per denom (BFE-106): an answer, or none yet (loading).
const tokenControl = vi.hoisted(() => ({
    calls: [] as (string | undefined)[],
    retries: 0,
    answer: (() => undefined) as (denom: string) => unknown,
}));

vi.mock("@bze/bze-ui-kit", async (importActual) => {
    const actual = await importActual<typeof import("@bze/bze-ui-kit")>();
    const assets: Record<string, unknown> = { ubze: BZE, uusdc: USDC };
    return {
        ...actual,
        useTokenControl: (denom: string | undefined) => {
            tokenControl.calls.push(denom);
            const control = denom ? tokenControl.answer(denom) : undefined;
            return { control, loading: control === undefined, retry: () => { tokenControl.retries++; } };
        },
        useAsset: (denom: string) => ({ asset: assets[denom], isLoading: false }),
        getDaoApp: () => ({ href: "https://dao.example/" }),
        useAssetMarkets: () => ({
            assetMarketsData: [],
            asset24hTradedVolume: new BigNumber(0),
            assetMarkets: [{ base: "ubze", quote: "uusdc" }],
        }),
        useAssetLiquidityPools: () => ({
            assetPools: [{ id: "ubze_uusdc", base: "ubze", quote: "uusdc", reserve_base: "0", reserve_quote: "0" }],
            asset24HoursVolume: new BigNumber(0),
            assetPoolsData: new Map(),
        }),
        useMarket: () => ({
            marketSymbol: "BZE/USDC",
            market: { base: "ubze", quote: "uusdc" },
            marketData: undefined,
            isLoading: false,
        }),
    };
});

vi.mock("@/hooks/useNavigation", () => ({
    useNavigation: () => ({ toLpPage: vi.fn(), toMarketPage: vi.fn() }),
}));

import { AssetDetails } from "./asset-details";

function renderDetails() {
    return render(
        <ChakraProvider value={defaultSystem}>
            <AssetDetails asset={BZE as unknown as Asset} />
        </ChakraProvider>,
    );
}

describe("AssetDetails pair logos", () => {
    it("draws an order book market's pair like the markets list, untiled", () => {
        renderDetails();

        const logo = within(screen.getByRole("button", { name: "BZE/USDC market" })).getByTestId("pair-logo");
        const token = logo.firstElementChild!.firstElementChild as HTMLElement;
        expect(rulesFor(token)).toMatch(/width:\s*var\(--chakra-sizes-8\)/);
        // The old row framed a smaller pair in its own bordered tile.
        expect(rulesFor(logo.parentElement as HTMLElement)).not.toMatch(/border-width/);
    });

    it("draws a liquidity pool's pair the same way", () => {
        renderDetails();

        const logo = within(screen.getByRole("button", { name: "BZE/USDC liquidity pool" })).getByTestId("pair-logo");
        const token = logo.firstElementChild!.firstElementChild as HTMLElement;
        expect(rulesFor(token)).toMatch(/width:\s*var\(--chakra-sizes-8\)/);
    });
});

describe("AssetDetails: who can change a factory token (BFE-106)", () => {
    const FACTORY = { ...BZE, type: "Factory", denom: "factory/bze1creator/utok", ticker: "UTOK" } as unknown as Asset;
    const HONEY = { id: "7", name: "Honey Guild" };
    const renderFactory = (asset: Asset = FACTORY) => render(
        <ChakraProvider value={defaultSystem}>
            <AssetDetails asset={asset} />
        </ChakraProvider>,
    );
    const noticeOf = (title: string) => screen.getByText(title).closest("[data-testid=notice]") as HTMLElement;

    beforeEach(() => {
        tokenControl.calls = [];
        tokenControl.retries = 0;
        tokenControl.answer = () => undefined;
    });

    it("asks nothing for a native token", () => {
        renderFactory(BZE as unknown as Asset);
        expect(tokenControl.calls.every((d) => d === undefined)).toBe(true);
    });

    it("renounced: green, unchanged", () => {
        tokenControl.answer = () => ({ kind: "none", mintable: false });
        renderFactory();
        expect(noticeOf("Decentralized Supply")).toHaveAttribute("data-status", "success");
        expect(screen.getByText(/Ownership has been renounced/)).toBeInTheDocument();
        expect(screen.getByText("Nobody")).toBeInTheDocument();
    });

    it("a wallet admin that can mint: the centralized warning with the address", () => {
        tokenControl.answer = () => ({ kind: "wallet", admin: "bze1person", mintable: true });
        renderFactory();
        expect(noticeOf("Centralized Supply Control")).toHaveAttribute("data-status", "warning");
        expect(screen.getByText("bze1person")).toBeInTheDocument();
    });

    it("a wallet admin with minting off still warns, about fees and details", () => {
        tokenControl.answer = () => ({ kind: "wallet", admin: "bze1person", mintable: false });
        renderFactory();
        expect(noticeOf("Minting is off, but one address can change this token")).toHaveAttribute("data-status", "warning");
        expect(screen.queryByText("Decentralized Supply")).not.toBeInTheDocument();
    });

    it("a DAO no single address can act for: named, linked, and the vote line", () => {
        tokenControl.answer = () => ({ kind: "vote", admin: "bze1daoaccount", mintable: true, dao: HONEY, chain: [HONEY] });
        renderFactory();
        const link = screen.getByRole("link", { name: "Open DAO Honey Guild" });
        expect(screen.getByText("Run by Honey Guild")).toBeInTheDocument();
        expect(link).toHaveAttribute("href", "https://dao.example/dao/7");
        expect(link).toHaveAttribute("data-app", "dao");
        expect(noticeOf("Supply changes need a DAO vote")).toHaveAttribute("data-status", "info");
        expect(screen.queryByText("bze1daoaccount")).not.toBeInTheDocument();
    });

    it("a DAO one address can act for: the orange warning with its reason", () => {
        tokenControl.answer = () => ({
            kind: "one-address", admin: "bze1daoaccount", mintable: true, dao: HONEY,
            reason: { kind: "admin-account", dao: HONEY, account: "bze1boss" },
        });
        renderFactory();
        expect(noticeOf("One address can mint without a vote")).toHaveAttribute("data-status", "warning");
        expect(screen.getByText(/DAO Honey Guild has an admin account/)).toBeInTheDocument();
        expect(screen.queryByText("Supply changes need a DAO vote")).not.toBeInTheDocument();
    });

    it("a stake DAO on a token one account can still mint names that token by its ticker", () => {
        tokenControl.answer = () => ({
            kind: "one-address", admin: "bze1daoaccount", mintable: false, dao: HONEY,
            reason: { kind: "mintable-stake", dao: HONEY, denom: "uusdc", admin: "bze1whale" },
        });
        renderFactory();
        expect(screen.getByText(/voted by the stakers of USDC/)).toBeInTheDocument();
    });

    it("a member-list DAO: the neutral info note describing the list", () => {
        tokenControl.answer = () => ({
            kind: "member-list", admin: "bze1daoaccount", mintable: false, dao: HONEY, chain: [HONEY],
            lists: [{ dao: HONEY, members: 5, needed: 3 }],
        });
        renderFactory();
        expect(noticeOf("Changes need a vote of a fixed member list")).toHaveAttribute("data-status", "info");
        expect(screen.getByText(/fixed list of 5 members: a proposal needs the votes of at least 3 of them/)).toBeInTheDocument();
    });

    it("a failed check: the neutral note with the DAO's name and a retry, never the vote line", () => {
        tokenControl.answer = () => ({ kind: "unknown", admin: "bze1daoaccount", mintable: true, dao: HONEY });
        renderFactory();
        expect(noticeOf("Could not check who controls DAO Honey Guild")).toHaveAttribute("data-status", "info");
        expect(screen.queryByText("Supply changes need a DAO vote")).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
        expect(tokenControl.retries).toBe(1);
    });

    it("shows no claim while the check runs", () => {
        renderFactory();
        expect(screen.getByText("…")).toBeInTheDocument();
        expect(screen.queryByTestId("notice")).not.toBeInTheDocument();
    });
});
