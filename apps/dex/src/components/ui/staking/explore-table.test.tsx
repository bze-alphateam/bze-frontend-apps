import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import BigNumber from "bignumber.js";
import type { StakingRow } from "@/lib/staking-list";

// The assets and the Staking app's address are mocked; the table itself is real.
vi.mock("@bze/bze-ui-kit", async (importActual) => ({
    ...(await importActual<typeof import("@bze/bze-ui-kit")>()),
    useAsset: () => ({ asset: undefined, isLoading: false }),
    useAssets: () => ({ denomTicker: () => "BZE", denomDecimals: () => 6 }),
    useLiquidityPools: () => ({ getPoolByLpDenom: () => undefined }),
    getStakingApp: () => ({ href: "https://staking.example" }),
}));

import { ExploreTable } from "./staking-table";

const native = {
    id: "native", kind: "native", name: "BZE Native Staking", stakingDenom: "ubze", isLp: false, verified: true,
    status: "running", apr: 10, earn: ["ubze"], daily: [], totalStaked: "1000000", totalStakedUsd: new BigNumber(0),
    lockDays: 21, minStake: "0", searchTerms: ["BZE"],
} as unknown as StakingRow;

describe("ExploreTable", () => {
    it("native staking opens the Staking app through its app link, in a new tab", () => {
        const onStake = vi.fn();
        render(
            <ChakraProvider value={defaultSystem}>
                <ExploreTable page={{ items: [native], page: 1, pageCount: 1, from: 1, to: 1, total: 1 }} isLoading={false} onStake={onStake} onPage={vi.fn()} />
            </ChakraProvider>,
        );
        const row = within(screen.getByTestId("explore-row"));
        const link = row.getByRole("link", { name: "Staking" });
        expect(link).toHaveAttribute("href", "https://staking.example");
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("data-app", "staking");
        expect(row.queryByRole("button", { name: "Stake" })).not.toBeInTheDocument();
    });
});
