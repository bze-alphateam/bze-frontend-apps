'use client';

import React from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {
    LuArrowRight, LuBrush, LuCode, LuFlame, LuKeyRound, LuLock, LuNetwork, LuPencil, LuPlus, LuSlidersHorizontal, LuUsers, LuWallet,
} from "react-icons/lu";
import {
    ACCEPT_ID, actionPickerGroups, CREATE_SUB_DAO_ID, CUSTOM_ID, ELECTORATE_ID, manageSubDao, MEMBERS_ID, METADATA_ID, PAY_ID, RULES_ID, SUB_IDS, type StagedActions, STALE_NOTE, type StaleNomination,
    staleNominationText, TOKEN_BRAND_KIT_ID, TOKEN_BURN_ID, TOKEN_FEES_ID, TOKEN_METADATA_ID, TOKEN_MINT_ID, TOKEN_STOP_MINTING_ID,
} from "@bze/bze-ui-kit";

import {ts, tsLabel} from "../../kit";
import {DaoPill, Muted} from "../bits";

type Icon = React.ComponentType<{ size?: number }>;

// Everything else is about who the admin is.
const ICONS: Record<string, Icon | undefined> = {
    [PAY_ID]: LuWallet,
    [CUSTOM_ID]: LuCode,
    [METADATA_ID]: LuPencil,
    [RULES_ID]: LuSlidersHorizontal,
    [MEMBERS_ID]: LuUsers,
    [ELECTORATE_ID]: LuUsers,
    [CREATE_SUB_DAO_ID]: LuPlus,
    [TOKEN_MINT_ID]: LuPlus,
    [TOKEN_BURN_ID]: LuFlame,
    [TOKEN_STOP_MINTING_ID]: LuLock,
    [TOKEN_METADATA_ID]: LuPencil,
    [TOKEN_BRAND_KIT_ID]: LuBrush,
    [TOKEN_FEES_ID]: LuSlidersHorizontal,
    ...Object.fromEntries(SUB_IDS.map((id) => [id, LuNetwork])),
};

interface RowProps {
    icon: Icon | undefined;
    label: string;
    note?: string;
    /** Absent for a row that can't be picked. */
    onPick?: () => void;
}

const Row = ({icon: Icon = LuKeyRound, label, note, onPick}: RowProps) => (
    <chakra.button
        type="button"
        disabled={!onPick}
        onClick={onPick}
        display="flex"
        alignItems="center"
        gap="12px"
        w="100%"
        minH="48px"
        py="6px"
        px="0"
        font="inherit"
        fontSize="15px"
        fontWeight={600}
        textAlign="left"
        color={ts.fg}
        bg="transparent"
        border="0"
        cursor="pointer"
        _hover={{opacity: 0.85}}
        _focusVisible={{outline: `2px solid ${ts.fg}`, outlineOffset: "2px"}}
        _disabled={{opacity: 0.6, cursor: "not-allowed"}}
    >
        <Box as="span" aria-hidden="true" color={ts.pri} display="flex" flex="none"><Icon size={18}/></Box>
        <chakra.span flex="1" minW="0" overflowWrap="anywhere">
            {label}
            {note && <Muted display="block" fontWeight={400}>{note}</Muted>}
        </chakra.span>
        {onPick
            ? <Box as="span" aria-hidden="true" color={ts.muted} display="flex" flex="none"><LuArrowRight size={16}/></Box>
            : <DaoPill tone="warn">Stale</DaoPill>}
    </chakra.button>
);

/** The actions on offer, by what they are about. */
export function ActionPicker({staged: {atEnd, entries, pick}, stale}: { staged: StagedActions; stale: readonly StaleNomination[] }) {
    return (
        <Flex direction="column" gap="16px">
            {actionPickerGroups(atEnd, entries, stale).map((group) => (
                <Box key={group.denom ?? group.kind} role="group" aria-label={group.title}>
                    <chakra.span {...tsLabel}>{group.title}</chakra.span>
                    <Box css={{"& > * + *": {borderTop: `1px solid ${ts.border}`}}}>
                        {group.entries.flatMap((entry) => (entry.id === ACCEPT_ID
                            ? (atEnd.incoming ?? []).map((dao) => (
                                <Row
                                    key={`${entry.id}-${dao.id}`}
                                    icon={undefined}
                                    label={`Accept: become the admin of ${dao.name}`}
                                    note={`${dao.name} nominated ${atEnd.dao.name}.`}
                                    onPick={() => pick(entry.id, {daoId: dao.id})}
                                />
                            ))
                            : [<Row key={entry.id} icon={ICONS[entry.id]} label={entry.label} onPick={() => pick(entry.id, group.denom ? {denom: group.denom} : undefined)}/>]))}
                        {group.subDaos.map(({dao}) => {
                            const {type, fields} = manageSubDao(entries, dao.id);
                            return <Row key={dao.id} icon={LuNetwork} label={`Manage ${dao.name}`} onPick={() => pick(type, fields)}/>;
                        })}
                        {group.stale.map((item) => <Row key={`stale-${item.dao.id}`} icon={undefined} label={`Accept: become the admin of ${item.dao.name}`} note={staleNominationText(item)}/>)}
                    </Box>
                    {group.stale.length > 0 && <Muted display="block" mt="6px">{STALE_NOTE}</Muted>}
                </Box>
            ))}
        </Flex>
    );
}
