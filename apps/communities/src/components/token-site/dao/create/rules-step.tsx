'use client';

import React, {useId} from "react";
import {chakra, Flex, SimpleGrid} from "@chakra-ui/react";
import {
    type DaoParams, type DaoRulesDraft, type DaoRulesField, type DaoRulesPreset, freeProposalsLine, freeProposalsWarning, rulesFieldErrors, rulesToConfig, visibleRulesFields,
    withExpedite,
} from "@bze/bze-ui-kit";

import {KEPT_DEPOSITS, REFUNDS} from "@/lib/token-site/create-dao";

import {ts} from "../../kit";
import {SelectField, TextField, Warnings} from "../composer/fields";
import {FilterGroup, FilterSwitch} from "../list-parts";
import {Choice} from "./parts";

export interface RulesContext {
    params: DaoParams;
    /** The token of the site: deposits are paid in it. */
    denom: string;
    /** What a proposal's cost is paid in. */
    nativeDenom: string;
    tickerOf: (denom: string) => string;
    /** Null while the token isn't known. */
    decimalsOf: (denom: string) => number | null;
}

interface RulesStepProps {
    presets: DaoRulesPreset[];
    presetId: string;
    rules: DaoRulesDraft;
    onPreset: (preset: DaoRulesPreset) => void;
    onChange: (rules: DaoRulesDraft) => void;
    ctx: RulesContext;
}

function Group({title, aside, children}: { title: string; aside?: React.ReactNode; children?: React.ReactNode }) {
    const titleId = useId();
    return (
        <Flex role="group" aria-labelledby={titleId} direction="column" gap="14px" pt="18px" borderTopWidth="1px" borderTopStyle="solid" borderTopColor={ts.border}>
            <Flex align="center" justify="space-between" gap="8px 16px">
                <chakra.h3 id={titleId} m="0" fontSize="18px" lineHeight="1.3" fontWeight={700}>{title}</chakra.h3>
                {aside}
            </Flex>
            {children}
        </Flex>
    );
}

const Fields = (props: React.ComponentProps<typeof SimpleGrid>) => <SimpleGrid columns={{base: 1, md: 3}} gap="14px" {...props}/>;

/** The rules of the DAO: a preset fills every field, and every field can be changed. */
export function RulesStep({presets, presetId, rules, onPreset, onChange, ctx}: RulesStepProps) {
    const name = useId();
    const {params, denom, nativeDenom, tickerOf} = ctx;
    const visible = visibleRulesFields(rules);
    const errors = rulesFieldErrors(rules, {...ctx, stake: true});
    const set = (patch: Partial<DaoRulesDraft>) => onChange({...rules, ...patch});
    const built = rulesToConfig(rules, {...ctx, stake: true});
    const free = "config" in built && freeProposalsWarning(built.config) !== null ? [freeProposalsLine(built.config, params.max_open_proposals)] : [];

    const shows = (field: DaoRulesField) => visible.includes(field);
    const problem = (field: DaoRulesField) => (errors[field] ? {hint: errors[field], over: true} : {});
    const number = (field: "quorumPct" | "thresholdPct" | "votingDays" | "expeditedDays" | "expediteQuorumPct" | "expediteThresholdPct", label: string, suffix: string, tip?: string) => (
        <TextField label={label} tip={tip} suffix={suffix} inputMode="decimal" value={rules[field]} onChange={(event) => set({[field]: event.target.value})} {...problem(field)}/>
    );

    return (
        <>
            <SimpleGrid role="radiogroup" aria-label="Rules" columns={{base: 1, md: 3}} gap="10px">
                {presets.map((preset) => (
                    <Choice key={preset.id} type="radio" name={name} title={preset.name} sub={preset.line} checked={preset.id === presetId} onChange={() => onPreset(preset)}/>
                ))}
            </SimpleGrid>
            <Group title="Voting">
                <Fields>
                    {number("quorumPct", "Turnout", "% of all", "The share of all voting power that must vote.")}
                    {number("thresholdPct", "Yes, more than", "% of yes + no", "The share of yes among the yes and no votes.")}
                    {number("votingDays", "Voting time", "days")}
                </Fields>
            </Group>
            <Group title="Expedited" aside={<FilterSwitch hideLabel label="Allow expedited proposals" checked={rules.allowExpedite} onChange={(on) => onChange(withExpedite(rules, on))}/>}>
                {rules.allowExpedite && (
                    <Fields>
                        {number("expeditedDays", "Voting time", "days")}
                        {number("expediteQuorumPct", "Turnout", "% of all")}
                        {number("expediteThresholdPct", "Yes, more than", "% of all")}
                    </Fields>
                )}
            </Group>
            <Group title="Who can propose">
                <FilterGroup
                    label="Who can propose"
                    value={rules.openSubmission ? "anyone" : "stakers"}
                    options={[{value: "stakers", label: "Stakers only", count: null}, {value: "anyone", label: "Anyone", count: null}]}
                    onChange={(value) => set({openSubmission: value === "anyone"})}
                    maxW={{md: "420px"}}
                />
            </Group>
            <Group title="Proposal cost">
                <Fields columns={{base: 1, md: 2}}>
                    <TextField
                        label="Amount"
                        placeholder="None"
                        inputMode="decimal"
                        suffix={tickerOf(nativeDenom)}
                        value={rules.costAmount}
                        onChange={(event) => set({costAmount: event.target.value, costDenom: nativeDenom})}
                        hint={shows("costDestination") ? "Burned when a proposal is submitted." : undefined}
                        {...problem("cost")}
                    />
                </Fields>
            </Group>
            <Group title="Deposit">
                <Fields>
                    <TextField
                        label="Amount"
                        placeholder="None"
                        inputMode="decimal"
                        suffix={tickerOf(denom)}
                        value={rules.depositAmount}
                        onChange={(event) => set({depositAmount: event.target.value, depositDenom: denom})}
                        {...problem("deposit")}
                    />
                    {shows("refundPolicy") && <SelectField label="Returned" value={rules.refundPolicy} options={REFUNDS} onChange={(value) => set({refundPolicy: value as DaoRulesDraft["refundPolicy"]})}/>}
                    {shows("keptDepositDestination") && (
                        <SelectField
                            label="Kept deposits go to"
                            value={rules.keptDepositDestination}
                            options={KEPT_DEPOSITS}
                            onChange={(value) => set({keptDepositDestination: value as DaoRulesDraft["keptDepositDestination"]})}
                        />
                    )}
                </Fields>
            </Group>
            <Warnings texts={free}/>
        </>
    );
}
