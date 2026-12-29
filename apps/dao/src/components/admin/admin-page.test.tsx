import {beforeEach, describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import BigNumber from "bignumber.js";
import type {Dao, NominationChain, DaoViewDeps, RelationDeps} from "@bze/bze-ui-kit";

const nav = vi.hoisted(() => ({push: vi.fn(), replace: vi.fn(), tx: vi.fn(), address: undefined as string | undefined}));

vi.mock("next/navigation", () => ({useRouter: () => ({push: nav.push, replace: nav.replace})}));
vi.mock("@interchain-kit/react", () => ({useChain: () => ({address: nav.address})}));
vi.mock("@bze/bze-ui-kit", async (importActual) => ({
    ...(await importActual<typeof import("@bze/bze-ui-kit")>()),
    getChainName: () => "beezee",
    getTxLanding: vi.fn(async () => "notfound"),
    useSDKTx: () => ({tx: nav.tx, progressTrack: ""}),
    useToast: () => ({toast: {error: vi.fn(), success: vi.fn(), clickableSuccess: vi.fn()}}),
    useAssets: () => ({
        getAsset: (denom: string) => (denom === "ubze" ? {denom, decimals: 6} : undefined),
        denomTicker: (denom: string) => (denom === "ubze" ? "BZE" : denom),
    }),
    useAssetsValue: () => ({denomUsdValue: () => new BigNumber(0)}),
}));
vi.mock("@/lib/dao-chain", () => ({liveDaoViewDeps: {}, liveRelationDeps: {}, liveNominationChain: {}, liveProposalDeps: {}, liveSubDaoDeps: {}, liveSubDaoLookup: {}, liveDaoSearch: null}));

import {ALPHA, PARAMS, THIRD, tokenWith, WALLET} from "@/test/composer-fixtures";
import {pageDao} from "@/test/dao-page-fixtures";
import {AdminPage} from "./admin-page";

function deps(dao: Dao): DaoViewDeps {
    return {
        chain: {
            getDao: vi.fn(async (id: string) => (id === dao.id ? dao : null)),
            getParams: vi.fn(async () => PARAMS),
            getController: vi.fn(async () => null),
            getDaoByAddress: vi.fn(async () => null),
            getBalances: vi.fn(async () => [{denom: "ubze", amount: "5000000"}]),
            getOpenProposals: vi.fn(async () => []),
            getStakeSources: vi.fn(async () => []),
            getVotingPower: vi.fn(async () => ({current: "1", proposals: []})),
        },
        scan: {
            daoDetail: vi.fn(async () => null),
            history: vi.fn(async () => ({items: [], next_cursor: null})),
            votesByVoter: vi.fn(async () => ({items: [], next_cursor: null, supported: true})),
        },
    } as unknown as DaoViewDeps;
}

const relationDeps = {
    chain: {
        getDao: vi.fn(async () => null),
        getDaosByAdmin: vi.fn(async () => ({items: [], nextKey: null})),
        getBalances: vi.fn(async () => []),
        getStakeOptions: vi.fn(async () => []),
    },
    scan: {daosNominating: vi.fn(async () => [])},
} as unknown as RelationDeps;

const nominationChain: NominationChain = {getController: async () => null, getDaoByAddress: async () => null};

const page = (dao: Dao) => (
    <ChakraProvider value={defaultSystem}>
        <AdminPage id={dao.id} deps={deps(dao)} relationDeps={relationDeps} nominationChain={nominationChain} />
    </ChakraProvider>
);

beforeEach(() => {
    nav.push.mockReset();
    nav.tx.mockReset();
    window.localStorage.clear();
});

describe("the admin console page", () => {
    const administered = pageDao({admin: WALLET});

    it("shows the console under the shell, with the Admin console tab active", async () => {
        nav.address = WALLET;
        render(page(administered));
        expect(await screen.findByTestId("admin-console")).toHaveAttribute("data-role", "admin");
        expect(screen.getByTestId("admin-console-link")).toHaveAttribute("aria-current", "page");
    });

    it("after a disconnect the tab stays and the console says Connect your wallet", async () => {
        nav.address = WALLET;
        const {rerender} = render(page(administered));
        await screen.findByTestId("admin-console");
        expect(screen.getByTestId("admin-console-link")).toBeInTheDocument();

        nav.address = undefined;
        rerender(page(administered));
        // the tab stays (it follows the last connected wallet) and the console asks to reconnect
        expect(screen.getByTestId("admin-console-link")).toBeInTheDocument();
        expect(screen.getByTestId("admin-console")).toBeInTheDocument();
        expect(screen.getByTestId("admin-needs-wallet")).toBeInTheDocument();
        expect(screen.queryByTestId("execute-panel")).toBeNull();
    });

    it("without any wallet, neither the tab nor the console shows", async () => {
        nav.address = undefined;
        render(page(administered));
        expect(await screen.findByTestId("admin-needs-wallet")).toBeInTheDocument();
        expect(screen.queryByTestId("admin-console")).toBeNull();
        expect(screen.queryByTestId("admin-console-link")).toBeNull();
    });

    it("a stranger's wallet gets no tab and no console", async () => {
        nav.address = THIRD;
        render(page(administered));
        expect(await screen.findByTestId("no-console")).toBeInTheDocument();
        expect(screen.queryByTestId("admin-console-link")).toBeNull();
    });
});

describe("the token forms after a transaction", () => {
    const administered = pageDao({admin: WALLET});
    const openPicker = async () => {
        fireEvent.click(screen.getByTestId("add-action"));
        return screen.findByTestId("action-picker");
    };
    const openFees = async () => {
        fireEvent.click(within(await openPicker()).getByTestId("add-token-fees"));
        await waitFor(() => expect(screen.queryByTestId("action-picker")).toBeNull());
    };

    it("start from what the token has now, not from what the page read first", async () => {
        nav.address = WALLET;
        const before = tokenWith().fees!;
        const chain = {fees: before, mintable: true};
        const list = () => Promise.resolve([{denom: ALPHA, admin: administered.address, mintable: chain.mintable, metadata: tokenWith().metadata}]);
        // like the real one: the list is remembered until it is told to forget it
        let kept: ReturnType<typeof list> | null = null;
        const withTokens: RelationDeps = {
            ...relationDeps,
            tokens: {allMetadata: async () => [tokenWith().metadata], authority: async () => ({admin: administered.address, mintable: chain.mintable}), supply: async () => "210322000000", fees: async () => chain.fees, brandKit: async () => null},
            authorities: {load: () => (kept ??= list()), invalidate: () => { kept = null; }},
        };
        // the transaction runs, but its confirmation never arrives
        nav.tx.mockImplementation(async (_msgs, o) => {
            chain.fees = {...before, transferFee: before.transferFee.plus("0.01")};
            chain.mintable = false;
            o.onBroadcast("H9");
            o.onFailure("slow", {stage: "timeout", txHash: "H9"});
            return false;
        });
        render(<ChakraProvider value={defaultSystem}><AdminPage id={administered.id} deps={deps(administered)} relationDeps={withTokens} nominationChain={nominationChain} /></ChakraProvider>);
        await screen.findByTestId("admin-console");
        await openFees();
        expect(screen.getByTestId("token-transfer-fee")).toHaveValue("0");
        fireEvent.change(screen.getByTestId("token-transfer-fee"), {target: {value: "1"}});
        fireEvent.click(screen.getByTestId("action-commit"));
        fireEvent.click(screen.getByTestId("execute-submit"));
        fireEvent.click(await screen.findByTestId("action-release"));

        // the action that already ran changes nothing any more, so it cannot be sent again
        expect(await screen.findByText("Change a setting: all three are the same as today.")).toBeInTheDocument();
        expect(screen.getByTestId("execute-submit")).toBeDisabled();
        fireEvent.click(screen.getByTestId("action-remove"));
        expect(within(await openPicker()).queryByTestId("add-token-mint")).toBeNull();
        fireEvent.click(within(screen.getByTestId("action-picker")).getByTestId("add-token-fees"));
        expect(await screen.findByTestId("token-transfer-fee")).toHaveValue("1");
    });
});

describe("an unknown DAO", () => {
    const view = (d: DaoViewDeps) => render(
        <ChakraProvider value={defaultSystem}>
            <AdminPage id="9" deps={d} relationDeps={relationDeps} nominationChain={nominationChain} />
        </ChakraProvider>,
    );

    it("shows the shared not found card with one All DAOs button, and no console", async () => {
        nav.address = WALLET;
        view(deps(pageDao()));
        const card = await screen.findByTestId("not-found-card");
        expect(card).toHaveTextContent("DAO not found");
        expect(card).toHaveTextContent("We couldn't find one for this link. It may be on mainnet or testnet only.");
        expect(screen.getByTestId("not-found-card-action")).toHaveTextContent("All DAOs");
        expect(screen.getByTestId("not-found-card-action")).toHaveAttribute("href", "/");
        expect(screen.queryByTestId("dao-shell")).toBeNull();
    });

    it("never shows the card while the DAO is still loading", async () => {
        let release: (dao: null) => void = () => {};
        const d = deps(pageDao());
        d.chain.getDao = vi.fn(() => new Promise<null>((resolve) => { release = resolve; }));
        view(d);
        expect(screen.getByTestId("admin-loading")).toBeInTheDocument();
        expect(screen.queryByTestId("not-found-card")).toBeNull();
        release(null);
        expect(await screen.findByTestId("not-found-card")).toBeInTheDocument();
        expect(screen.queryByTestId("admin-loading")).toBeNull();
    });
});
