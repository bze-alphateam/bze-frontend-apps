'use client';

import React, {useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {RULES_ID, type StagedActions, type StaleNomination} from "@bze/bze-ui-kit";

import {TsButton, TsDialog, ts} from "../../kit";
import {formHead, OpenForm} from "./action-form";
import {ActionPicker} from "./action-picker";
import type {WordsInput} from "./action-words";

interface QuestionProps {
    text: string;
    no: string;
    yes: string;
    onNo: () => void;
    onYes: () => void;
}

/** What is lost, and the way to keep it. */
export const Question = ({text, no, yes, onNo, onYes}: QuestionProps) => (
    <>
        <chakra.p m="0" color={ts.muted}>{text}</chakra.p>
        <Flex justify="flex-end" wrap="wrap" gap="12px" mt="16px">
            <TsButton variant="ghost" onClick={onNo}>{no}</TsButton>
            <TsButton variant="danger" onClick={onYes}>{yes}</TsButton>
        </Flex>
    </>
);

export const LOST = "What you filled in is lost. The rest of the proposal stays as it is.";

interface ComposerDialogsProps {
    staged: StagedActions;
    words: WordsInput;
    stale: readonly StaleNomination[];
    /** For an action that runs as a SubDAO: the action whose form is open in that SubDAO's list. */
    inner: string | null;
}

/** One action's form. Leaving it with something filled in asks first. */
function FormDialog({staged, words, inner, editor}: Pick<ComposerDialogsProps, "staged" | "words" | "inner"> & { editor: NonNullable<StagedActions["editor"]> }) {
    const {atEnd, place, wizard, cancel} = staged;
    const [opened] = useState(editor.draft);
    const [wizardChanged, setWizardChanged] = useState(false);
    const [asking, setAsking] = useState(false);
    const changed = wizard ? wizardChanged : editor.draft !== opened;
    const {title, subtitle} = formHead(editor.draft, place?.ctx ?? atEnd);
    const close = () => {
        if (asking) setAsking(false);
        else if (changed) setAsking(true);
        else cancel();
    };

    return (
        <TsDialog
            open
            sheet
            wide={wizard !== null || editor.draft.type === RULES_ID}
            title={asking ? "Discard this action?" : title}
            subtitle={asking ? undefined : subtitle}
            onClose={close}
        >
            {/* The form stays where it is while the question is asked. */}
            <Box hidden={asking}><OpenForm staged={staged} words={words} addLabel="Add to proposal" inner={inner} onChanged={setWizardChanged}/></Box>
            {asking && <Box><Question text={LOST} no="Keep editing" yes="Discard" onNo={() => setAsking(false)} onYes={cancel}/></Box>}
        </TsDialog>
    );
}

/** The picker, the open form and the question before the list is cleared: one at a time. */
export function ComposerDialogs({staged, words, stale, inner}: ComposerDialogsProps) {
    const {picking, setPicking, editor, clearing, keepAll, confirmClear} = staged;
    return (
        <>
            <TsDialog open={picking} sheet title="Add an action" subtitle="What happens if it passes" onClose={() => setPicking(false)}>
                <ActionPicker staged={staged} stale={stale}/>
            </TsDialog>
            {editor && <FormDialog key={editor.draft.key} staged={staged} words={words} inner={inner} editor={editor}/>}
            <TsDialog open={clearing !== null} title={`Remove all ${clearing ?? ""} actions?`} onClose={keepAll}>
                <Box><Question text="The title and summary stay as they are." no="Keep them" yes="Clear all" onNo={keepAll} onYes={confirmClear}/></Box>
            </TsDialog>
        </>
    );
}
