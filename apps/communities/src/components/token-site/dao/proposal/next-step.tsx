'use client';

import React from "react";
import {chakra, Flex} from "@chakra-ui/react";
import {LuTrash2} from "react-icons/lu";
import {pagePill, plainSuccess, type ProposalModel, tallyView, type TreasuryWarnings} from "@bze/bze-ui-kit";

import type {NextStep} from "@/lib/token-site/dao-proposal";

import {TsButton, TsCard, TsNotice, ts} from "../../kit";
import {DaoPill, Muted, StatusPills} from "../bits";
import {TxPanel} from "./tx-panel";
import type {ProposalActions} from "./types";

interface NextStepCardProps {
    denom: string;
    model: ProposalModel;
    /** Undefined while the proposal is just voting. */
    step: NextStep | null;
    actions: ProposalActions;
    warnings: TreasuryWarnings;
}

/** On top of the proposal: how the last transaction went, then what anyone can do now or how the proposal ended. */
export function NextStepCard({denom, model, step, actions, warnings}: NextStepCardProps) {
    const {view: {settle, cleanup}, flow, dialog} = actions;
    const showsTx = !dialog && flow.state.phase !== "idle" && !plainSuccess(flow.state, model.status);
    if (!step && !showsTx) return null;

    const kind = step?.settle?.kind;
    // A settle that passes runs the actions: say it when the treasury can't pay them.
    const passes = kind === "early" || (kind === "settle" && Boolean(tallyView(model.config, model.tally, model.expedited)?.passesRegular));

    return (
        <Flex direction="column" gap="16px">
            {showsTx && <TxPanel denom={denom} actions={actions} model={model}/>}
            {step && (
                <TsCard as="section" aria-label="What comes next" data-testid="next-step" p={{base: "16px", md: "24px"}} display="flex" flexDirection="column" alignItems="flex-start" gap="10px">
                    <Flex wrap="wrap" gap="8px">
                        <StatusPills status={pagePill(model)} expedited={false}/>
                        {model.archived && <DaoPill>Archived</DaoPill>}
                    </Flex>
                    <chakra.h3 m="0" fontSize="18px" lineHeight="1.3" fontWeight={700}>{step.title}</chakra.h3>
                    <chakra.p m="0" fontSize="14px" color={ts.muted} overflowWrap="anywhere">{step.text}</chakra.p>
                    {passes && warnings.settle && <TsNotice tone="warning" data-testid="treasury-short">{warnings.settle}</TsNotice>}
                    {step.settle && settle && (
                        <>
                            <TsButton
                                variant={kind === "expire" ? "ghost" : "primary"}
                                disabled={!settle.enabled || flow.locked}
                                onClick={() => actions.open({kind: "settle"})}
                                data-testid="settle-button"
                            >
                                {step.settle.label}
                            </TsButton>
                            {!settle.enabled && settle.reason && <Muted data-testid="settle-blocked">{settle.reason}</Muted>}
                        </>
                    )}
                    {cleanup && (
                        <>
                            <TsButton variant="ghost" disabled={!cleanup.enabled || flow.locked} onClick={() => actions.open({kind: "cleanup"})} data-testid="cleanup-button">
                                <LuTrash2 size={16} aria-hidden="true"/>
                                Clean up
                            </TsButton>
                            <Muted>{cleanup.enabled ? "Frees chain storage. The history stays on BZE Scan." : `Can't clean up: ${cleanup.reason}`}</Muted>
                        </>
                    )}
                </TsCard>
            )}
        </Flex>
    );
}
