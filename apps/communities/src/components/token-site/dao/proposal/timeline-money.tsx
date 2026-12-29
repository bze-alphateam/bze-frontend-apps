'use client';

import React from "react";
import {Box, chakra} from "@chakra-ui/react";
import {buildTimeline, type DaoCoin, dayOf, formatRelative, moneyRows, type ProposalPageData} from "@bze/bze-ui-kit";

import {tokenTxPath} from "@/lib/token-activity/routes";
import {stepLabel, stepLine, timelineSteps} from "@/lib/token-site/dao-proposal";

import {TsLink, ts} from "../../kit";
import {DaoCard, type DaoRow, DaoRows, Muted} from "../bits";

interface TimelineCardProps {
    data: ProposalPageData;
    denom: string;
    nowMs: number;
    /** When it was settled or cancelled, once known. */
    closedAt: string | null;
}

/** What happened to the proposal and what is still to come. */
export function TimelineCard({data: {model, params}, denom, nowMs, closedAt}: TimelineCardProps) {
    const steps = timelineSteps(buildTimeline(model, params.ok ? params.value : null, nowMs, closedAt ? {time: closedAt, day: dayOf(closedAt)} : null));

    return (
        <DaoCard title="Timeline">
            <chakra.ol m="0" p="0" listStyleType="none" display="flex" flexDirection="column" gap="14px">
                {steps.map((step, i) => {
                    const line = stepLine(step, nowMs, formatRelative(step.time, nowMs));
                    const hash = step.kind === "submitted" ? model.outcome?.submitTxHash : step.txHash;
                    return (
                        <chakra.li key={`${step.kind}-${i}`} data-testid={`step-${step.kind}`} display="flex" gap="12px">
                            <Box
                                as="span"
                                aria-hidden="true"
                                w="12px"
                                h="12px"
                                mt="5px"
                                flex="none"
                                borderRadius="50%"
                                borderWidth="2px"
                                borderStyle="solid"
                                borderColor={step.upcoming ? ts.borderStrong : ts.pri}
                                bg={step.upcoming ? "transparent" : ts.pri}
                            />
                            <chakra.span minW="0">
                                <chakra.strong display="block" fontWeight={600}>{stepLabel(step)}</chakra.strong>
                                {line && (
                                    <Muted display="block">
                                        {hash ? <TsLink href={tokenTxPath(denom, hash)} color="inherit">{line}</TsLink> : line}
                                    </Muted>
                                )}
                                {step.detail && <Muted display="block" overflowWrap="anywhere">{step.detail}</Muted>}
                            </chakra.span>
                        </chakra.li>
                    );
                })}
            </chakra.ol>
        </DaoCard>
    );
}

interface MoneyCardProps {
    data: ProposalPageData;
    daoAddress: string;
    formatCoin: (coin: DaoCoin) => string;
}

/** The proposal's deposit and cost, and where each goes. */
export function MoneyCard({data: {model}, daoAddress, formatCoin}: MoneyCardProps) {
    const {rows, note} = moneyRows(model, formatCoin, daoAddress);
    const value = (id: string) => rows.find((row) => row.testId === id)?.value;
    const [passes, fails] = [value("deposit-if-passes"), value("deposit-rule")];
    const fate = value("deposit-released")
        ?? (!passes ? fails : model.config?.deposit_refund_policy === "ALWAYS" ? "Always refunded" : `If it passes: ${passes}. If it doesn't: ${fails}.`);
    const cost = rows.find((row) => row.testId === "money-cost");
    const deposit = value("money-deposit");
    const shown: DaoRow[] = [
        ...(deposit ? [{id: "deposit", label: "Deposit", value: deposit, sub: fate}] : []),
        ...(cost ? [{id: "cost", label: "Cost", value: cost.value, sub: cost.detail}] : []),
    ];

    return (
        <DaoCard title="Deposit and cost" gap="8px">
            {shown.length > 0 && <DaoRows rows={shown}/>}
            {note && <Muted>{note.text}</Muted>}
        </DaoCard>
    );
}
