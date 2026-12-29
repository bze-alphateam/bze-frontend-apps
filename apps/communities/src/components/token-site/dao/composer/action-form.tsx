'use client';

import React, {useCallback, useEffect, useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {
    ACCEPT_ID, type ActionContext, type ActionDraft, CREATE_SUB_DAO_ID, CreateDaoFlow, CUSTOM_ID, ELECTORATE_ID, findAction, innerDraftsOf, innerToField, isActionWarning, MEMBERS_ID,
    METADATA_ID, newDraftKey, NOMINATE_ID, NOMINEE_POWER_WARNING, openingDraft, PAY_ID, RULES_ID, type StagedActions, SUB_ADMIN_ID, SUB_EXECUTE_ID, SUB_IDS, subContext, type SubDao, type SubWay, TOKEN_ACTION_IDS,
    TOKEN_BRAND_KIT_ID, tokenFormTitle, tokenOfFields, useActionEditor, useStagedActions, useSubDaoWizard, WITHDRAW_ID,
} from "@bze/bze-ui-kit";

import {plainText} from "@/lib/token-site/dao-proposal";

import {TsButton, TsNotice, TsSegmented} from "../../kit";
import {Muted} from "../bits";
import {ActionDetails} from "../proposal/what-it-does";
import {ActionList} from "./action-list";
import {ActionPicker} from "./action-picker";
import {type WordsInput, wordsOf} from "./action-words";
import {BrandKitModeButton, BrandKitPreview} from "./brand-kit-form";
import {
    AcceptForm, ChangeAdminForm, CustomForm, EditDaoForm, type FormProps, memberRowsHaveProblem, MembersForm, PayForm, RuleChanges, RulesForm, SubAdminForm, SubDaosUnread, VotersForm, WithdrawForm,
} from "./dao-forms";
import {Problem, Warnings} from "./fields";
import {KitColors} from "./kit-colors";
import {TokenForm} from "./token-forms";

/** The heading of an action's form. */
export function formHead({type, fields}: ActionDraft, ctx: ActionContext): { title: string; subtitle?: React.ReactNode } {
    const entry = findAction(type);
    if (type === CREATE_SUB_DAO_ID) return {title: "Create a SubDAO", subtitle: "Added to this proposal. Created when it passes."};
    const sub = SUB_IDS.includes(type) ? ctx.subDaos?.find(({dao}) => dao.id === fields.daoId) : undefined;
    if (sub) return {title: `Manage ${sub.dao.name}`};

    const token = TOKEN_ACTION_IDS.includes(type) ? tokenOfFields(fields, ctx) : undefined;
    if (entry && token) return {title: tokenFormTitle(entry, token, ctx, fields), subtitle: <chakra.span hideFrom="md">Token</chakra.span>};
    return {title: entry?.label ?? "Action"};
}

const WAYS: Record<SubWay, string> = {
    execute: "Run actions",
    nominate: "Change admin",
    withdraw: "Withdraw nomination",
    voters: "Hand to voters",
};

const FORMS: Record<string, ((props: FormProps) => React.ReactNode) | undefined> = {
    [PAY_ID]: PayForm,
    [CUSTOM_ID]: CustomForm,
    [METADATA_ID]: EditDaoForm,
    [RULES_ID]: RulesForm,
    [MEMBERS_ID]: MembersForm,
    [ELECTORATE_ID]: VotersForm,
    [NOMINATE_ID]: ChangeAdminForm,
    [WITHDRAW_ID]: WithdrawForm,
    [ACCEPT_ID]: AcceptForm,
    [SUB_ADMIN_ID]: SubAdminForm,
};

/** What a form already says: "Change admin" its own notice, "Run actions" a warning at each action of its list. */
const SAID: Record<string, ((warning: string) => boolean) | undefined> = {
    [NOMINATE_ID]: (warning) => warning === NOMINEE_POWER_WARNING,
    [SUB_EXECUTE_ID]: isActionWarning,
};

const Buttons = ({commitLabel, onCancel, onCommit}: { commitLabel: string; onCancel: () => void; onCommit: () => void }) => (
    <Flex justify="flex-end" gap="12px" mt="4px">
        <TsButton variant="ghost" flex={{base: "1", md: "none"}} onClick={onCancel}>Cancel</TsButton>
        <TsButton flex={{base: "2", md: "none"}} onClick={onCommit}>{commitLabel}</TsButton>
    </Flex>
);

interface OpenFormProps {
    /** The list whose form is open. */
    staged: StagedActions;
    words: WordsInput;
    /** The button that puts a new action in the list. */
    addLabel: string;
    /** For an action that runs as a SubDAO: the action whose form is open in that SubDAO's list. */
    inner?: string | null;
    /** Told whether something in the form is not in its draft yet: closing it would lose that. */
    onChanged?: (changed: boolean) => void;
}

/** "Create a SubDAO": ui-kit's wizard, whose last button puts the action in the list. */
export function SubDaoWizard({staged, addLabel, onChanged}: Pick<OpenFormProps, "staged" | "addLabel" | "onChanged">) {
    const {wizard, atEnd, contextOf, commit} = staged;
    const {flow, changed} = useSubDaoWizard({
        ctx: wizard && wizard.index !== null ? contextOf(wizard.index) : atEnd,
        fields: wizard?.draft.fields ?? {},
        otherSpend: wizard?.otherSpend ?? [],
        addLabel: wizard?.index === null ? addLabel : "Save changes",
        onAdd: (fields) => commit({...fields}),
    });
    useEffect(() => onChanged?.(changed), [changed, onChanged]);

    return <KitColors><CreateDaoFlow {...flow} coinPresentation="popover"/></KitColors>;
}

interface RunAsProps extends FormProps {
    words: WordsInput;
    sub: SubDao;
    /** The action whose form is open from the start. */
    first: string | null;
    /** Told when something of the SubDAO's own list is open: the form around it waits. */
    onOpen: (open: boolean) => void;
    onChanged?: (changed: boolean) => void;
}

/** What the SubDAO is made to do: a list of its own, whose picker and forms take the place of the list while they are open. */
function RunAsSubDao({fields, onChange, ctx, words, sub, first, onOpen, onChanged}: RunAsProps) {
    const drafts = innerDraftsOf(fields);
    const subCtx = subContext(ctx, sub);
    const [initialDraft] = useState(() => (first && drafts.length === 0 ? openingDraft({type: first}, subCtx, newDraftKey) : null));
    const staged = useStagedActions({
        drafts,
        ctx: subCtx,
        maxActions: Number(ctx.params.max_msgs_per_proposal),
        onChange: (next) => onChange({...fields, inner: innerToField(next)}),
        nested: true,
        initialDraft,
    });
    const {picking, setPicking, editor} = staged;
    const open = picking || editor !== null;
    useEffect(() => onOpen(open), [open, onOpen]);
    const unsaved = editor !== null && editor.draft !== initialDraft;
    useEffect(() => {
        onChanged?.(unsaved);
        return () => onChanged?.(false);
    }, [unsaved, onChanged]);

    if (picking) {
        return (
            <Flex direction="column" gap="16px" role="group" aria-label={`Add an action of ${sub.dao.name}`}>
                <ActionPicker staged={staged} stale={[]}/>
                <TsButton variant="ghost" alignSelf="flex-end" onClick={() => setPicking(false)}>Cancel</TsButton>
            </Flex>
        );
    }
    if (editor) {
        const {title} = formHead(editor.draft, staged.place?.ctx ?? staged.atEnd);
        return (
            <Flex key={editor.draft.key} direction="column" gap="16px" role="group" aria-label={title}>
                <chakra.strong fontSize="16px">{title}</chakra.strong>
                <OpenForm staged={staged} words={words} addLabel="Add to the list"/>
            </Flex>
        );
    }
    return (
        <>
            {drafts.length === 0 && <Muted>{`What ${sub.dao.name} does if this passes.`}</Muted>}
            <ActionList drafts={drafts} staged={staged} words={words} payer={sub.dao.name}/>
        </>
    );
}

interface EditorProps extends OpenFormProps {
    editor: NonNullable<StagedActions["editor"]>;
    place: NonNullable<StagedActions["place"]>;
    /** The brand kit has a page around it, with its switch and its preview. */
    onPage?: boolean;
}

export function ActionEditor({staged, words, addLabel, inner = null, onChanged, editor: {draft, index}, place: {composed, ctx}, onPage}: EditorProps) {
    const {changeDraft, commit: add, cancel, entries} = staged;
    const editor = useActionEditor({draft, composed, ctx, entries, formatCoin: words.formatCoin, onChange: changeDraft, onCommit: () => add()});
    const {error, sub, adminSubtitle, ways, way, pickWay, readBack, ruleChanges, innerOpen, setInnerOpen, commit} = editor;
    const {type, fields} = draft;
    // The form asked for opens once: after it is closed, leaving "Run actions" and coming back shows the list.
    const [first, setFirst] = useState(inner);
    const onInnerOpen = useCallback((open: boolean) => {
        setInnerOpen(open);
        if (!open) setFirst(null);
    }, [setInnerOpen]);
    const props: FormProps = {fields, onChange: (next) => changeDraft({...draft, fields: next}), ctx};
    const Form = FORMS[type];
    // The member form says a row's problem at the row.
    const said = type === MEMBERS_ID && memberRowsHaveProblem(fields, ctx);

    const body = () => {
        if (TOKEN_ACTION_IDS.includes(type)) return <TokenForm key={type} id={type} {...props}/>;
        if (type === SUB_EXECUTE_ID) return sub ? <RunAsSubDao key={sub.dao.id} {...props} words={words} sub={sub} first={first} onOpen={onInnerOpen} onChanged={onChanged}/> : <SubDaosUnread/>;
        return Form ? <Form {...props}/> : null;
    };

    return (
        <Flex direction="column" gap="16px" minW="0">
            {adminSubtitle && <Muted mt="-8px">{adminSubtitle}</Muted>}
            {ways.length > 1 && !innerOpen && <TsSegmented label={`Manage ${sub?.dao.name}`} value={way} options={ways.map((value) => ({value, label: WAYS[value]}))} onChange={pickWay}/>}
            {type === TOKEN_BRAND_KIT_ID && !onPage && <Box alignSelf="flex-end"><BrandKitModeButton {...props}/></Box>}
            {body()}
            {type === TOKEN_BRAND_KIT_ID && !onPage && <BrandKitPreview fields={fields} ctx={ctx}/>}
            <RuleChanges changes={ruleChanges}/>
            <Warnings texts={composed.warnings.filter((warning) => !SAID[type]?.(warning))}/>
            {readBack && (
                <TsNotice tone={readBack.ok ? "success" : "danger"}>
                    <chakra.strong display="block">{readBack.ok ? "Looks right" : "This message could not be read back"}</chakra.strong>
                    {readBack.ok ? wordsOf([readBack.action], ctx, words).map((read) => (
                        <React.Fragment key="read">
                            <chakra.span display="block" overflowWrap="anywhere">{plainText(read.title)}</chakra.span>
                            <ActionDetails denom={words.denom} words={read}/>
                        </React.Fragment>
                    )) : readBack.error}
                </TsNotice>
            )}
            {!innerOpen && (
                <>
                    {type === CUSTOM_ID && error
                        ? (
                            <TsNotice tone="danger">
                                <chakra.strong display="block">The chain would refuse this</chakra.strong>
                                <chakra.span role="alert" overflowWrap="anywhere">{error}</chakra.span>
                            </TsNotice>
                        )
                        : !said && <Problem>{error}</Problem>}
                    <Buttons commitLabel={index === null ? addLabel : "Save changes"} onCancel={cancel} onCommit={commit}/>
                </>
            )}
        </Flex>
    );
}

/** The open form of a list, or its wizard. */
export function OpenForm({staged, ...props}: OpenFormProps) {
    const {editor, place, wizard} = staged;
    if (wizard) return <SubDaoWizard staged={staged} addLabel={props.addLabel} onChanged={props.onChanged}/>;
    return editor && place ? <ActionEditor staged={staged} editor={editor} place={place} words={props.words} addLabel={props.addLabel} inner={props.inner} onChanged={props.onChanged}/> : null;
}
