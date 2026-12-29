import {describe, expect, it, vi} from "vitest";
import {render, screen, within} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {DAO} from "@/test/composer-fixtures";
import type {ProposerStatus} from "@/lib/propose/eligibility";
import type {CostRow, Requirement} from "@/lib/propose/cost";
import type {SubmitState} from "@/hooks/useProposalSubmit";
import {SubmitArea} from "./submit-area";

vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    getExplorerTxURL: (hash: string) => `https://explorer.test/tx/${hash}`,
}));

const ROWS: CostRow[] = [
    {label: "Deposit", value: "9 BZE", detail: "Refunded only if it passes · else burned"},
    {label: "Cost", value: "5 BZE", detail: "To the DAO's treasury"},
];

const area = (over: {state?: SubmitState; status?: ProposerStatus | null; wallet?: string | null; requirements?: Requirement[]; slots?: {open: number; max: number} | null; stakeHref?: string | null; stakeTicker?: string | null; rows?: CostRow[]} = {}) => render(
    <ChakraProvider value={defaultSystem}>
        <SubmitArea
            dao={DAO}
            wallet={over.wallet === undefined ? "bze1me" : over.wallet}
            status={over.status === undefined ? {kind: "allowed"} : over.status}
            ready
            short={false}
            problem={undefined}
            state={over.state ?? {phase: "idle"}}
            rows={over.rows ?? ROWS}
            requirements={over.requirements ?? [{denom: "ubze", needed: "9", balance: "12", short: false, missing: null}]}
            balancesKnown
            formatCoin={(c) => `${c.amount} BZE`}
            slots={over.slots === undefined ? {open: 2, max: 10} : over.slots}
            stakeHref={over.stakeHref ?? null}
            stakeTicker={over.stakeTicker ?? null}
            onSubmit={() => {}}
            onCheck={() => {}}
            onAllowResubmit={() => {}}
        />
    </ChakraProvider>,
);

describe("Before you submit", () => {
    it("lists the deposit, the cost, what the wallet holds and the open proposals, then the button", () => {
        area();
        expect(screen.getByTestId("submit-panel")).toHaveTextContent("Before you submit");
        const deposit = within(screen.getByTestId("cost-deposit"));
        expect(deposit.getByTestId("cost-value").textContent).toBe("9 BZE");
        expect(deposit.getByTestId("cost-detail").textContent).toBe("Refunded only if it passes · else burned");
        const cost = within(screen.getByTestId("cost-cost"));
        expect(cost.getByTestId("cost-value").textContent).toBe("5 BZE");
        expect(cost.getByTestId("cost-detail").textContent).toBe("To the DAO's treasury");
        expect(screen.getByTestId("cost-balance")).toHaveTextContent("You hold12 BZE ✓");
        expect(screen.getByTestId("proposal-slots").textContent).toBe("Open proposals2 of 10");
        expect(screen.getByTestId("submit-panel")).not.toHaveTextContent(/Back to you|never swapped|network fee/);
        expect(screen.getByTestId("submit-proposal")).not.toBeDisabled();
    });

    it("no deposit, no cost: None, with nothing beneath", () => {
        area({rows: [{label: "Deposit", value: "None"}, {label: "Cost", value: "None"}]});
        expect(screen.getByTestId("cost-deposit").textContent).toBe("DepositNone");
        expect(screen.getByTestId("cost-cost").textContent).toBe("CostNone");
        expect(screen.queryByTestId("cost-detail")).toBeNull();
    });

    it.each<ProposerStatus>([{kind: "allowed"}, {kind: "maybe"}, {kind: "unknown"}])("a wallet that is not blocked ($kind) gets the button and no note", (status) => {
        area({status});
        expect(screen.getByTestId("submit-proposal")).toBeInTheDocument();
        expect(within(screen.getByTestId("submit-panel")).queryByRole("note")).toBeNull();
    });

    it("a balance below the need names what is missing", () => {
        area({requirements: [{denom: "ubze", needed: "14", balance: "12", short: true, missing: "2"}]});
        expect(screen.getByTestId("cost-balance").textContent).toBe("You hold12 BZE · 2 BZE missing");
    });

    it("no Open proposals row while the open proposals are unknown", () => {
        area({slots: null});
        expect(screen.queryByTestId("proposal-slots")).toBeNull();
    });

    it("not a member: the note, and no button", () => {
        area({status: {kind: "not-a-voter", cause: "not-member"}});
        const gate = screen.getByTestId("gate-not-a-voter");
        expect(gate).toHaveTextContent("Only members can propose");
        expect(gate).toHaveTextContent(/Ask a member to propose adding you\.$/);
        expect(gate).not.toHaveTextContent("Proposals here are for members.");
        expect(within(gate).queryAllByRole("link")).toHaveLength(0);
        expect(screen.queryByTestId("submit-proposal")).toBeNull();
    });

    it("no stake: the note with a link to stake on the DEX", () => {
        area({status: {kind: "not-a-voter", cause: "no-stake"}, stakeHref: "https://dex.test/staking/details?id=simple%3A17", stakeTicker: "HONEY"});
        const gate = screen.getByTestId("gate-not-a-voter");
        expect(gate).toHaveTextContent("Only stakers can propose");
        expect(gate).toHaveTextContent("Stake HONEY in one of its rewards on the DEX, then propose from the next block on.");
        expect(gate).not.toHaveTextContent("Proposals here are for stakers.");
        const link = within(gate).getByRole("link", {name: "Stake on DEX"});
        expect(link).toHaveAttribute("href", "https://dex.test/staking/details?id=simple%3A17");
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("data-app", "dex");
    });

    it.each<SubmitState>([
        {phase: "failed", message: "It failed.", hash: "ABC123"},
        {phase: "unconfirmed", message: "Not confirmed yet.", hash: "ABC123"},
    ])("a transaction that is $phase: its hash, and the Explorer link beside it", (state) => {
        area({state});
        expect(screen.getByTestId("tx-hash")).toHaveTextContent("ABC123");
        const link = screen.getByRole("link", {name: "View the transaction on Explorer"});
        expect(link).toHaveTextContent(/^Explorer$/);
        expect(link).toHaveAttribute("href", "https://explorer.test/tx/ABC123");
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("data-app", "explorer");
    });

    it("no voters and every slot in use are warnings with their titles", () => {
        const none = area({status: {kind: "blocked", cause: "no-voters"}});
        expect(screen.getByTestId("gate-blocked").textContent).toBe("Nobody can vote here yetIts admin has to set up its voters first.");
        none.unmount();
        area({status: {kind: "blocked", cause: "full"}});
        expect(screen.getByTestId("gate-blocked").textContent).toBe("Every proposal slot is in useWait for one to be settled.");
        expect(screen.queryByTestId("submit-proposal")).toBeNull();
    });

    it("the closing line is only the short Ledger note", () => {
        area();
        expect(screen.getByTestId("ledger-note").textContent).toBe("Ledger isn't supported yet. Use a software wallet.");
        expect(screen.getByTestId("submit-panel")).not.toHaveTextContent(/Before anything is signed|direct mode/);
    });

    it("without a wallet asks to connect one", () => {
        area({wallet: null, status: null});
        expect(screen.getByTestId("gate-wallet")).toHaveTextContent("Connect your wallet to submit this proposal.");
        expect(screen.queryByTestId("cost-balance")).toBeNull();
    });
});
