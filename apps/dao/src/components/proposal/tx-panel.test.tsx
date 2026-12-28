import {describe, expect, it, vi} from "vitest";
import {render, screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import type {DaoProposalStatus} from "@bze/bze-ui-kit";
import type {FlowState} from "@/hooks/useActionFlow";
import {TxPanel} from "./tx-panel";

const renderPanel = (state: FlowState, status: DaoProposalStatus = "VOTING", executionError: string | null = null) => {
    const onRecheck = vi.fn();
    render(
        <ChakraProvider value={defaultSystem}>
            <TxPanel state={state} progress="" status={status} executionError={executionError} onRecheck={onRecheck} />
        </ChakraProvider>,
    );
    return {onRecheck};
};

describe("TxPanel (the transaction states)", () => {
    it("declined in the wallet: not sent, the choices kept", () => {
        renderPanel({phase: "failed", kind: "vote", error: "Request rejected", batches: 0, stage: "sign"});
        const panel = screen.getByTestId("action-error");
        expect(panel).toHaveAttribute("data-kind", "declined");
        expect(panel).toHaveTextContent("Not sent");
        expect(panel).toHaveTextContent("Request rejected");
        expect(panel).toHaveTextContent("Your choices are still here.");
        expect(panel).not.toHaveTextContent("You declined");
        expect(panel).not.toHaveTextContent("Nothing was sent");
    });

    it("a connection failure with no hash: Not sent, the error, no may-have-gone-through warning", () => {
        renderPanel({phase: "failed", kind: "vote", error: "The connection to the network dropped. Check your connection and try again.", batches: 0, stage: "sign"});
        const panel = screen.getByTestId("action-error");
        expect(panel).toHaveTextContent("Not sent");
        expect(panel).toHaveTextContent("The connection to the network dropped.");
        expect(panel).not.toHaveTextContent(/gone through|don't send it again/i);
    });

    it("a broadcast timeout is the only failure that warns the transaction may have landed", () => {
        renderPanel({phase: "unconfirmed", kind: "vote", error: "slow", batches: 0, txHash: "H9", baseline: ""} as FlowState);
        const panel = screen.getByTestId("action-unconfirmed");
        expect(panel).toHaveTextContent("Taking longer than usual");
        expect(panel).toHaveTextContent("don't send it again yet");
    });

    it("refused by the simulation: refused before signing, the plain reason first", () => {
        renderPanel({phase: "failed", kind: "settle", error: "Too early to settle.", batches: 0, stage: "prepare"});
        const panel = screen.getByTestId("action-error");
        expect(panel).toHaveAttribute("data-kind", "refused");
        expect(panel).toHaveTextContent("Refused before signing");
        expect(panel).toHaveTextContent("The chain would refuse it");
        expect(panel).toHaveTextContent("Too early to settle.");
        expect(panel).toHaveTextContent("nothing was signed or paid");
    });

    it("read again after an unconfirmed transaction: says the page shows the chain's answer", () => {
        renderPanel({phase: "rechecked", kind: "vote", txHash: "ABCDEF0123456789"});
        const panel = screen.getByTestId("action-rechecked");
        expect(panel).toHaveTextContent("The proposal was read again");
        expect(screen.getByTestId("tx-hash")).toHaveAttribute("title", "ABCDEF0123456789");
        expect(panel).toHaveTextContent("Tx ABCD…6789");
        // the app's one Explorer link, as in the page's header
        const link = screen.getByTestId("app-link");
        expect(link).toHaveAttribute("data-app", "explorer");
        expect(link).toHaveTextContent("Explorer");
        expect(link).toHaveAccessibleName("View transaction ABCD…6789 on Explorer");
        expect(link).toHaveAttribute("href", expect.stringContaining("ABCDEF0123456789"));
        expect(panel).not.toHaveTextContent("View on Explorer");
    });

    it("confirmed but the proposal could not be read again: a compact note, and Read it again re-reads it", async () => {
        const {onRecheck} = renderPanel({phase: "sent", kind: "vote", txHash: "H1", reread: "failed", batches: 0});
        const note = screen.getByTestId("action-sent");
        expect(note).toHaveTextContent("The page may be out of date");
        expect(note).toHaveTextContent("could not be read again");
        expect(note).not.toHaveTextContent("Confirmed");
        expect(screen.getByTestId("app-link")).toHaveTextContent("Explorer");
        await userEvent.click(screen.getByTestId("action-recheck"));
        expect(onRecheck).toHaveBeenCalledTimes(1);
    });

    describe("a settle whose actions failed keeps its panel", () => {
        for (const kind of ["settle", "vote-settle"] as const) {
            it(`${kind} leaving the proposal EXECUTION_FAILED: the warning tone, Settled / The actions failed, the reason in words, the tx link`, () => {
                renderPanel({phase: "sent", kind, txHash: "7A13D72A00B8A4", reread: "ok", batches: 0}, "EXECUTION_FAILED", "message failed: insufficient funds");
                const panel = screen.getByTestId("action-sent");
                expect(panel).toHaveAttribute("data-tone", "warning");
                expect(panel).toHaveTextContent("Settled");
                expect(panel).toHaveTextContent("The actions failed");
                expect(panel).not.toHaveTextContent("Confirmed");
                expect(panel).toHaveTextContent("it passed, but its actions failed. They can be retried.");
                expect(screen.getByTestId("execution-failed-reason")).toHaveTextContent("Last recorded reason: a message failed (for example a spend from an empty treasury).");
                expect(screen.getByTestId("execution-failed-reason")).not.toHaveTextContent("(message failed)");
                expect(screen.getByTestId("tx-hash")).toHaveAttribute("title", "7A13D72A00B8A4");
            });
        }

        it("without a known reason it says none", () => {
            renderPanel({phase: "sent", kind: "settle", txHash: "H1", reread: "ok", batches: 0}, "EXECUTION_FAILED");
            expect(screen.getByTestId("action-sent")).toHaveAttribute("data-tone", "warning");
            expect(screen.queryByTestId("execution-failed-reason")).toBeNull();
        });
    });

    describe("a plain success has no panel: the toast and the page tell it", () => {
        const cases = [
            ["vote", "VOTING"], ["vote", "EXECUTION_FAILED"], ["vote-settle", "EXECUTED"], ["settle", "EXECUTED"], ["settle", "REJECTED"],
            ["settle", "EXPIRED"], ["retry", "EXECUTED"], ["retry", "EXPIRED"], ["cancel", "CANCELLED"], ["cleanup", "REJECTED"],
        ] as const;
        for (const [kind, status] of cases) {
            it(`${kind} leaving the proposal ${status}`, () => {
                renderPanel({phase: "sent", kind, txHash: "H1", reread: "ok", batches: 0}, status);
                expect(screen.queryByTestId("action-sent")).toBeNull();
                expect(screen.queryByTestId("tx-hash")).toBeNull();
            });
        }
    });

    it("a clean-up between two batches says how far it is", () => {
        renderPanel({phase: "signing", kind: "cleanup", batches: 1, processed: 100}, "REJECTED");
        expect(screen.getByTestId("action-progress")).toHaveTextContent("1 batch done, 100 ballots deleted.");
    });

    describe("a retry says it was a retry", () => {
        it("a retry that failed again: RETRIED in the warning tone, retryable until the deadline, the reason", () => {
            renderPanel({phase: "sent", kind: "retry", txHash: "H1", reread: "ok", batches: 0}, "EXECUTION_FAILED", "message failed: insufficient funds");
            const panel = screen.getByTestId("action-sent");
            expect(panel).toHaveAttribute("data-tone", "warning");
            expect(panel).toHaveAttribute("data-kind", "execution-failed");
            expect(panel).toHaveTextContent("Retried");
            expect(panel).toHaveTextContent("The actions failed");
            expect(panel).toHaveTextContent("Retried: the actions failed again. They can be retried until the deadline.");
            expect(panel).not.toHaveTextContent("Settled");
            expect(screen.getByTestId("execution-failed-reason")).toBeInTheDocument();
        });
    });
});
