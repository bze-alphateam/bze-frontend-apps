'use client';

import React from "react";
import {Box, chakra} from "@chakra-ui/react";
import {ACTIONS_FAILED_TEXT, actionsFailed, describeExecutionError, plural, type ProposalModel} from "@bze/bze-ui-kit";

import {tokenTxPath} from "@/lib/token-activity/routes";

import {TsLink, TsNotice} from "../../kit";
import {Muted, TextButton} from "../bits";
import type {ProposalActions} from "./types";

const batchesText = (n: number) => `${n} ${plural(n, "batch", "batches")}`;

interface PanelProps {
    tone?: "info" | "warning" | "danger";
    title: string;
    testId: string;
    children: React.ReactNode;
}

/** Where a transaction stands, in a notice. */
export const Panel = ({tone, title, testId, children}: PanelProps) => (
    <TsNotice tone={tone} data-testid={testId} aria-live="polite">
        <Box display="flex" flexDirection="column" alignItems="flex-start" gap="6px" overflowWrap="anywhere">
            <chakra.strong fontSize="16px">{title}</chakra.strong>
            {children}
        </Box>
    </TsNotice>
);

export const TxLink = ({denom, hash}: { denom: string; hash: string | undefined }) => (
    hash ? <TsLink href={tokenTxPath(denom, hash)} fontSize="13px">See the transaction</TsLink> : null
);

/** Where the last transaction stands. A plain success has no panel: the toast and the page tell it. */
export function TxPanel({denom, actions, model}: { denom: string; actions: ProposalActions; model: ProposalModel }) {
    const {flow: {state, recheck, checking}, progress} = actions;
    const again = (label: string) => (
        <TextButton disabled={checking} onClick={() => void recheck()} data-testid="action-recheck">{checking ? "Checking…" : label}</TextButton>
    );

    switch (state.phase) {
        case "idle":
            return null;
        case "signing":
            if (state.kind === "cleanup" && state.batches > 0) {
                return (
                    <Panel title="Cleaning up" testId="action-progress-panel">
                        <span data-testid="action-progress">
                            {`${batchesText(state.batches)} done${state.processed ? `, ${state.processed} ${plural(state.processed, "ballot", "ballots")} deleted` : ""}. Confirm each batch in your wallet.`}
                        </span>
                    </Panel>
                );
            }
            return (
                <Panel title="Confirm in your wallet" testId="action-progress-panel">
                    <span>Nothing happens until you approve there.</span>
                    <Muted data-testid="action-progress">{progress || "Waiting for the wallet…"}</Muted>
                </Panel>
            );
        case "failed": {
            const stopped = state.kind === "cleanup" && state.batches > 0 ? `The clean-up stopped after ${batchesText(state.batches)}` : undefined;
            const title = state.stage === "prepare" ? "The chain would refuse it" : state.stage === "chain" ? "The chain refused it" : "Not sent";
            return (
                <Panel tone={state.stage === "sign" ? "info" : "danger"} title={stopped ?? title} testId="action-error">
                    <span>{state.error}</span>
                    {state.stage === "prepare" && <Muted>Nothing was signed or paid.</Muted>}
                </Panel>
            );
        }
        case "unconfirmed":
            return (
                <Panel tone="warning" title="Taking longer than usual" testId="action-unconfirmed">
                    <span>{state.error}</span>
                    <span>{"That doesn't mean it failed, so don't send it again yet."}</span>
                    {state.note && <span>{state.note}</span>}
                    <TxLink denom={denom} hash={state.txHash}/>
                    {again("Check again")}
                </Panel>
            );
        case "sent": {
            if (actionsFailed(state, model.status)) {
                const why = describeExecutionError(model.outcome?.executionError);
                return (
                    <Panel tone="warning" title="The actions failed" testId="action-sent">
                        <span>{ACTIONS_FAILED_TEXT[state.kind]}</span>
                        {why && <span>{`Last recorded reason: ${why}.`}</span>}
                        <TxLink denom={denom} hash={state.txHash}/>
                    </Panel>
                );
            }
            if (state.reread !== "failed") return null;
            return (
                <Panel tone="warning" title="The page may be out of date" testId="action-sent">
                    <span>The transaction is on chain, but the proposal could not be read again.</span>
                    <TxLink denom={denom} hash={state.txHash}/>
                    {again("Read it again")}
                </Panel>
            );
        }
        case "rechecked":
            return (
                <Panel title="The proposal was read again" testId="action-rechecked">
                    <span>If the transaction landed, it shows on the page. If it did not, you can send it again.</span>
                    <TxLink denom={denom} hash={state.txHash}/>
                </Panel>
            );
    }
}
