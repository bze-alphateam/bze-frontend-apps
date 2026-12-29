'use client';

import React, {useId, useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuCheck, LuChevronDown, LuChevronUp, LuMinus, LuX} from "react-icons/lu";
import {barLabel, optionLabel, type ProposalModel, type TallyBar, tallyView} from "@bze/bze-ui-kit";

import {oneDecimal} from "@/lib/token-site/dao";
import {hundredthsText, needText} from "@/lib/token-site/dao-proposal";

import {TsInset, ts, tsLabel} from "../../kit";
import {DaoCard, DaoPill, Muted, TextButton} from "../bits";

const OPTIONS = [
    {id: "yes", label: optionLabel("YES"), Icon: LuCheck, color: "var(--chakra-colors-hg-success)"},
    {id: "no", label: optionLabel("NO"), Icon: LuX, color: "var(--chakra-colors-hg-danger)"},
    {id: "abstain", label: optionLabel("ABSTAIN"), Icon: LuMinus, color: ts.muted},
] as const;

interface TallyCardProps {
    model: ProposalModel;
    /** A voting weight with its unit ("5,000 ALPHA", "2 votes"). */
    formatWeight: (amount: string) => string;
    /** The same without it. */
    formatNumber: (amount: string) => string;
}

/** The votes so far, against the rules the proposal started with. */
export function TallyCard({model, formatWeight, formatNumber}: TallyCardProps) {
    const [showEarly, setShowEarly] = useState(false);
    const earlyId = useId();
    const {tally, config, expedited, status, votingEnded} = model;
    if (!tally) return <DaoCard title="Tally"><chakra.span color={ts.muted}>{"The votes of this proposal aren't known."}</chakra.span></DaoCard>;

    const view = tallyView(config, tally, expedited);
    const memberList = model.daoType === "DAO_TYPE_STATIC_LIST";
    const open = status === "VOTING";
    const cast = (BigInt(tally.yes) + BigInt(tally.no) + BigInt(tally.abstain)).toString();
    const allStake = memberList ? "" : formatWeight(tally.denominator);
    const Chevron = showEarly ? LuChevronUp : LuChevronDown;

    const rules = (ids: TallyBar["id"][]) => (
        <Box css={{"& > *": {borderTop: `1px solid ${ts.border}`}}}>
            {ids.flatMap((id) => view?.bars.filter((bar) => bar.id === id) ?? []).map((bar) => (
                <Flex key={bar.id} data-testid={`rule-${bar.id}`} justify="space-between" align="center" gap="16px" py="10px">
                    <chakra.span minW="0">
                        <chakra.strong display="block" fontWeight={600}>{barLabel(bar)}</chakra.strong>
                        <Muted display="block">{needText(bar, memberList, allStake)}</Muted>
                    </chakra.span>
                    <Flex as="span" align="center" gap="8px" flex="none" fontVariantNumeric="tabular-nums">
                        {oneDecimal(bar.achieved)}
                        {status !== "CANCELLED" && <DaoPill tone={bar.met ? "ok" : undefined}>{bar.met ? "Met" : open && !votingEnded ? "Not yet" : "Not met"}</DaoPill>}
                    </Flex>
                </Flex>
            ))}
        </Box>
    );

    const verdict = () => {
        if (!view || status === "CANCELLED") return null;
        const passes = view.passesRegular;
        const text = !open
            ? passes ? "The votes pass it." : "The votes don't pass it."
            : votingEnded
                ? passes ? "It passes when it is settled." : "It is rejected when it is settled."
                : passes ? "If voting ended now, it would pass." : "If voting ended now, it would not pass.";
        const Icon = passes ? LuCheck : LuX;
        return (
            <Flex data-testid="tally-verdict" align="center" gap="8px" fontWeight={600}>
                <Box as="span" aria-hidden="true" display="flex" color={passes ? "hg.success.text" : ts.muted}><Icon size={16}/></Box>
                {text}
            </Flex>
        );
    };

    return (
        <DaoCard title="Tally" gap="14px" aside={<Muted>{`${formatNumber(cast)} of ${memberList ? tally.denominator : allStake} voted`}</Muted>}>
            {OPTIONS.map(({id, label, Icon, color}) => {
                const share = view?.castShares[id];
                return (
                    <Flex key={id} data-testid={`tally-${id}`} direction="column" gap="6px">
                        <Flex justify="space-between" gap="12px" fontSize="14px">
                            <Flex as="span" align="center" gap="8px" fontWeight={600}>
                                <Box as="span" aria-hidden="true" display="flex" color={color}><Icon size={14}/></Box>
                                {label}
                            </Flex>
                            <span>
                                {formatWeight(tally[id])}
                                {share !== undefined && <chakra.span color={ts.muted}>{` · ${hundredthsText(share)}`}</chakra.span>}
                            </span>
                        </Flex>
                        <TsInset aria-hidden="true" h="8px" borderRadius="99px" overflow="hidden">
                            <Box h="100%" borderRadius="99px" bg={color} style={{width: `${(share ?? 0) / 100}%`}}/>
                        </TsInset>
                    </Flex>
                );
            })}
            {!view && <Muted>{"The rules it started with aren't known."}</Muted>}
            {view && (
                <Box>
                    <chakra.span {...tsLabel} display="block" pt="8px" pb="8px">At the end of voting</chakra.span>
                    {rules(["quorum", "threshold"])}
                </Box>
            )}
            {view && expedited && (
                <Box>
                    <TextButton aria-expanded={showEarly} aria-controls={earlyId} onClick={() => setShowEarly((was) => !was)}>
                        {`To settle early: ${view.passesExpedite ? "met" : open && !votingEnded ? "not yet" : "not met"}`}
                        <Chevron size={14} aria-hidden="true"/>
                    </TextButton>
                    <Box id={earlyId} hidden={!showEarly} mt="6px">{showEarly && rules(["expedite-yes", "expedite-quorum"])}</Box>
                </Box>
            )}
            {verdict()}
        </DaoCard>
    );
}
