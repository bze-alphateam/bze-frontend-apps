'use client';

import React from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuArrowUp, LuCode, LuPencil, LuPlus, LuTrash2} from "react-icons/lu";
import {type ActionDraft, findAction, joinsAtOnce, type StagedActions} from "@bze/bze-ui-kit";

import type {ActionWords} from "@/lib/token-site/dao-proposal";

import {TsButton, TsInset, ts} from "../../kit";
import {Muted} from "../bits";
import {AccountText} from "../proposal/parts";
import {ACTION_ICONS, ActionDetails} from "../proposal/what-it-does";
import {type BuiltAction, useBuiltActions, type WordsInput} from "./action-words";
import {Problem, Warnings} from "./fields";

const IconButton = ({label, onClick, children}: { label: string; onClick: () => void; children: React.ReactNode }) => (
    <chakra.button
        type="button"
        aria-label={label}
        onClick={onClick}
        w="44px"
        h="44px"
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        border="0"
        borderRadius="10px"
        bg="transparent"
        color={ts.muted}
        cursor="pointer"
        _hover={{color: ts.fg}}
        _focusVisible={{outline: `2px solid ${ts.fg}`, outlineOffset: "-2px"}}
    >
        {children}
    </chakra.button>
);

/** "to bze1…" as "from Alpha Dev Crew to bze1…"; a payment from any other account says so in a line of its own. */
const paidBy = ({type, words}: BuiltAction, payer: string): ActionWords =>
    (type === "send" && words.lines.length === 1 ? {...words, lines: [`from ${payer} ${words.lines[0]}`]} : words);

interface ActionListProps {
    drafts: readonly ActionDraft[];
    staged: StagedActions;
    words: WordsInput;
    /** In a SubDAO's own list: whose treasury the payments come from. */
    payer?: string;
}

/** The actions put in the list so far, in the order they run, and the way to add one. */
export function ActionList({drafts, staged, words: input, payer}: ActionListProps) {
    const {composed, contextOf, edit, moveUp, remove, full, setPicking} = staged;
    const built = useBuiltActions(composed, contextOf(0), contextOf, input);

    return (
        <>
            {drafts.map(({key, type, fields}, i) => {
                const action = built[i];
                const title = action?.words.title ?? findAction(type)?.label ?? "Action";
                const Icon = action ? ACTION_ICONS[action.type] : LuCode;
                return (
                    <TsInset key={key} role="group" aria-label={`Action ${i + 1}`} p="12px 12px 12px 16px" display="flex" flexWrap="wrap" alignItems="center" gap="4px 12px">
                        <Muted>{i + 1}</Muted>
                        <Box as="span" aria-hidden="true" color={ts.pri} display="flex"><Icon size={18}/></Box>
                        <Box flex="1 1 170px" minW="0">
                            <chakra.strong display="block" overflowWrap="anywhere"><AccountText denom={input.denom} text={title}/></chakra.strong>
                            {action && <ActionDetails denom={input.denom} words={payer ? paidBy(action, payer) : action.words}/>}
                            <Problem>{composed[i].error}</Problem>
                            <Warnings texts={composed[i].warnings} mt="8px"/>
                        </Box>
                        <Flex ml="auto">
                            {i > 0 && <IconButton label={`Move action ${i + 1} up`} onClick={() => moveUp(i)}><LuArrowUp size={18} aria-hidden="true"/></IconButton>}
                            {/* An accept has nothing to fill in. */}
                            {!joinsAtOnce({type, fields}) && <IconButton label={`Edit action ${i + 1}`} onClick={() => edit(i)}><LuPencil size={18} aria-hidden="true"/></IconButton>}
                            <IconButton label={`Remove action ${i + 1}`} onClick={() => remove(key)}><LuTrash2 size={18} aria-hidden="true"/></IconButton>
                        </Flex>
                    </TsInset>
                );
            })}
            {!full && (
                <TsButton variant="ghost" alignSelf="flex-start" onClick={() => setPicking(true)}>
                    <LuPlus size={16} aria-hidden="true"/>
                    Add an action
                </TsButton>
            )}
        </>
    );
}
