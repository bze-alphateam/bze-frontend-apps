import {beforeEach, describe, expect, it, vi} from "vitest";
import type {ReactNode} from "react";
import {render, screen} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {type Asset, DEFAULT_DENOM_BRANDING} from "@bze/bze-ui-kit";

const useAsset = vi.fn();
vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useAsset: (denom: string) => useAsset(denom),
    useLiquidityPools: () => ({pools: [], isLoading: false}),
}));
vi.mock("@/hooks/token-site/useTokenBrandKit", () => ({useTokenBrandKit: () => DEFAULT_DENOM_BRANDING}));
vi.mock("@/hooks/token-site/useEarnOpportunities", () => ({useEarnOpportunities: () => ({opportunities: [], isLoading: false})}));
const useTokenDao = vi.fn();
vi.mock("@/hooks/token-site/useTokenDao", () => ({useTokenDao: (denom?: string) => useTokenDao(denom)}));
vi.mock("@/hooks/token-site/useTokenFeeMode", () => ({TokenFeeModeProvider: ({children}: { children: ReactNode }) => <>{children}</>}));
vi.mock("@/hooks/token-site/useTokenWallet", () => ({TokenWalletProvider: ({children}: { children: ReactNode }) => <>{children}</>}));
vi.mock("@/hooks/useNavigation", () => ({
    tokenPagePath: (denom: string) => `/token?denom=${encodeURIComponent(denom)}`,
    useNavigation: () => ({navigate: vi.fn()}),
}));
vi.mock("@/components/ui/color-mode", () => ({useColorMode: () => ({colorMode: "dark", setColorMode: vi.fn(), toggleColorMode: vi.fn()})}));
// The frame's own chrome is covered by the token page tests.
vi.mock("../site-header", () => ({
    SiteHeader: ({sections, current}: { sections: { id: string; label: string }[]; current?: string }) => (
        <header>{sections.map(({id, label}) => <span key={id} aria-current={id === current ? "page" : undefined}>{label}</span>)}</header>
    ),
}));
vi.mock("../site-footer", () => ({SiteFooter: () => <footer/>}));
vi.mock("../wallet", () => ({WalletDrawer: () => null}));
vi.mock("@/components/ui/navigation/navbar", () => ({TopNavBar: () => <nav aria-label="BeeZee top bar"/>}));

import {InnerSite} from "./inner-site";

const DENOM = "factory/bze1owner/uinner";
const ASSET = {type: "factory", denom: DENOM, decimals: 6, name: "Inner Token", ticker: "INR", logo: "", stable: false, verified: true} as Asset;

const renderSite = () => render(
    <ChakraProvider value={defaultSystem}>
        <InnerSite denom={DENOM}>{(asset) => <p>Activity of {asset.ticker}</p>}</InnerSite>
    </ChakraProvider>,
);

beforeEach(() => {
    useAsset.mockReset();
    useTokenDao.mockReset().mockReturnValue({tokenDao: {status: "none", reason: "not-a-dao"}, isLoading: false, reload: vi.fn()});
});

describe("InnerSite", () => {
    it("keeps showing a known token while the wallet balances reload", () => {
        useAsset.mockReturnValue({asset: ASSET, isLoading: true});
        renderSite();

        expect(screen.getByText("Activity of INR")).toBeInTheDocument();
        expect(screen.queryByTestId("token-site-loading")).not.toBeInTheDocument();
    });

    it("links the DAO after Stake only for a token whose stakers vote in its DAO", () => {
        useAsset.mockReturnValue({asset: ASSET, isLoading: false});
        const {unmount} = renderSite();
        expect(screen.queryByText("DAO")).not.toBeInTheDocument();
        expect(screen.getByText("Activity")).toHaveAttribute("aria-current", "page");
        unmount();

        useTokenDao.mockReturnValue({tokenDao: {status: "qualifies", dao: {id: "7"}}, isLoading: false, reload: vi.fn()});
        render(<ChakraProvider value={defaultSystem}><InnerSite denom={DENOM} current="dao">{() => null}</InnerSite></ChakraProvider>);

        expect(screen.getByText("Stake").nextElementSibling).toHaveTextContent("DAO");
        expect(screen.getByText("DAO")).toHaveAttribute("aria-current", "page");
    });

    it("shows the loading state, not \"Token not found\", while the assets load", () => {
        useAsset.mockReturnValue({asset: undefined, isLoading: true});
        renderSite();

        expect(screen.getByTestId("token-site-loading")).toBeInTheDocument();
        expect(screen.queryByTestId("not-found-card")).not.toBeInTheDocument();
        expect(screen.queryByText("Token not found")).not.toBeInTheDocument();
        expect(screen.queryByRole("navigation", {name: "BeeZee top bar"})).not.toBeInTheDocument();
    });

    it("shows the app's top bar and the shared not found card once the assets loaded without the token", () => {
        useAsset.mockReturnValue({asset: undefined, isLoading: false});
        renderSite();

        expect(screen.getByRole("navigation", {name: "BeeZee top bar"})).toBeInTheDocument();
        expect(screen.getByTestId("not-found-card")).toBeInTheDocument();
        expect(screen.getByText("Token not found")).toBeInTheDocument();
        expect(screen.getByText("We couldn't find one for this link. It may be on mainnet or testnet only.")).toBeInTheDocument();
        expect(screen.getByRole("link", {name: /Browse all tokens/})).toHaveAttribute("href", "/");
        expect(screen.queryByText(/Activity of/)).not.toBeInTheDocument();
    });
});
