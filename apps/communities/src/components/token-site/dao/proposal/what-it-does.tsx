'use client';

import React, {useId, useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {
    LuBrush, LuChevronDown, LuChevronUp, LuCode, LuFlame, LuKeyRound, LuLock, LuNetwork, LuPencil, LuPlus, LuSlidersHorizontal, LuUsers, LuWallet,
} from "react-icons/lu";
import {actionsHeading, type BrandingColors, type DaoProposalStatus, type DenomBranding, type MsgAction} from "@bze/bze-ui-kit";

import {tokenDaoPath} from "@/lib/token-activity/routes";
import type {ActionWords} from "@/lib/token-site/dao-proposal";

import {TsInset, ts} from "../../kit";
import {DaoCard, DaoPill, Muted, OwnWords, TextButton, TextLink} from "../bits";
import {AccountText} from "./parts";

/** The icon of each kind of action. */
export const ACTION_ICONS: Record<MsgAction["type"], React.ComponentType<{ size?: number }>> = {
    send: LuWallet,
    update_config: LuSlidersHorizontal,
    update_metadata: LuPencil,
    update_members: LuUsers,
    update_electorate: LuUsers,
    nominate_admin: LuKeyRound,
    withdraw_nomination: LuKeyRound,
    accept_admin: LuKeyRound,
    admin_execute: LuNetwork,
    create_sub_dao: LuNetwork,
    token_change_admin: LuKeyRound,
    token_mint: LuPlus,
    token_burn: LuFlame,
    token_disable_minting: LuLock,
    token_set_fees: LuSlidersHorizontal,
    token_set_branding: LuBrush,
    token_set_metadata: LuPencil,
    other: LuCode,
};

/** Something long, closed until asked for. */
function More({label, children}: { label: string; children: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const Chevron = open ? LuChevronUp : LuChevronDown;

    return (
        <Box>
            <TextButton aria-expanded={open} aria-controls={id} onClick={() => setOpen((was) => !was)}>
                {label}
                <Chevron size={14} aria-hidden="true"/>
            </TextButton>
            <Box id={id} hidden={!open} mt="6px">{open && children}</Box>
        </Box>
    );
}

const SWATCHES = ["background", "text", "primary", "secondary"] as const;

const Palette = ({name, colors}: { name: string; colors: BrandingColors }) => (
    <Flex role="img" aria-label={`${name} colours: ${SWATCHES.map((key) => colors[key]).join(", ")}`} gap="6px">
        {SWATCHES.map((key) => (
            <Box
                key={key}
                as="span"
                title={colors[key]}
                w="24px"
                h="24px"
                borderRadius="6px"
                borderWidth="1px"
                borderStyle="solid"
                borderColor={ts.borderStrong}
                style={{backgroundColor: colors[key]}}
            />
        ))}
    </Flex>
);

/** The colours of a brand kit: the light ones, then the dark ones. */
const Kit = ({kit}: { kit: DenomBranding }) => (
    <Flex wrap="wrap" gap="6px 14px" mt="10px">
        <Palette name="Light" colors={kit.light}/>
        <Palette name="Dark" colors={kit.dark}/>
    </Flex>
);

/** What an action is, under its title. */
export function ActionDetails({denom, words}: { denom: string; words: ActionWords }) {
    return (
        <>
            {words.lines.map((line, i) => <Muted key={i} display="block" overflowWrap="anywhere"><AccountText denom={denom} text={line}/></Muted>)}
            {words.kit && <Kit kit={words.kit}/>}
            {words.more?.map(({label, text}) => <More key={label} label={label}><OwnWords text={text} fontSize="13px" color={ts.muted}/></More>)}
            {words.raw && (
                <More label="Raw message">
                    <chakra.code display="block" fontSize="12px" overflowWrap="anywhere">{words.raw.typeUrl}</chakra.code>
                    <chakra.pre m="6px 0 0" p="10px" fontSize="12px" borderRadius="8px" bg={ts.bg} whiteSpace="pre-wrap" overflowWrap="anywhere" data-testid="action-raw">
                        {words.raw.json}
                    </chakra.pre>
                </More>
            )}
            {words.inner && (
                <Flex direction="column" gap="10px" mt="8px" pl="12px" borderLeftWidth="2px" borderLeftStyle="solid" borderLeftColor={ts.borderStrong}>
                    {words.inner.map((inner, i) => (
                        <Box key={i} minW="0">
                            <chakra.strong overflowWrap="anywhere"><AccountText denom={denom} text={inner.title}/></chakra.strong>
                            <ActionDetails denom={denom} words={inner}/>
                        </Box>
                    ))}
                </Flex>
            )}
        </>
    );
}

/** What became of an action that makes the DAO run another one. */
export interface ActionOutcome {
    pill?: { tone?: "ok" | "bad"; text: string };
    /** The other DAO's id, once this DAO runs it. */
    daoId?: string;
    note?: string;
}

interface WhatItDoesProps {
    denom: string;
    status: DaoProposalStatus;
    actions: { type: MsgAction["type"]; words: ActionWords; outcome?: ActionOutcome }[];
}

/** The proposal's actions in the order they run, each one in words. */
export function WhatItDoes({denom, status, actions}: WhatItDoesProps) {
    return (
        <DaoCard title={actionsHeading(status)}>
            {actions.length === 0 && <chakra.p m="0" color={ts.muted}>No actions: it only records the decision.</chakra.p>}
            {actions.map(({type, words, outcome}, i) => {
                const Icon = ACTION_ICONS[type];
                return (
                    <TsInset key={i} data-testid="proposal-action" p="16px" display="flex" gap="14px" alignItems="flex-start">
                        <Muted pt="2px">{i + 1}</Muted>
                        <Box as="span" aria-hidden="true" color={ts.pri} display="flex" pt="3px"><Icon size={18}/></Box>
                        <Box flex="1" minW="0">
                            <Flex wrap="wrap" align="center" gap="4px 8px">
                                <chakra.strong overflowWrap="anywhere"><AccountText denom={denom} text={words.title}/></chakra.strong>
                                {outcome?.pill && <DaoPill tone={outcome.pill.tone}>{outcome.pill.text}</DaoPill>}
                            </Flex>
                            <ActionDetails denom={denom} words={words}/>
                            {outcome?.note && <Muted display="block">{outcome.note}</Muted>}
                            {outcome?.daoId && <TextLink href={tokenDaoPath(denom, {dao: outcome.daoId})}>Open the SubDAO</TextLink>}
                        </Box>
                    </TsInset>
                );
            })}
        </DaoCard>
    );
}
