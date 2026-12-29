import {useState} from 'react';
import type {DaoCoin} from '../../types/dao';
import {CREATE_SUB_DAO_ID} from '../lib/actions/create-sub-dao';
import {composeActions, type ComposedAction} from '../lib/actions/compose-action';
import {availableActions, findAction} from '../lib/actions/registry';
import {newDraftFields} from '../lib/actions/token';
import {treasurySpend} from '../lib/actions/treasury';
import type {ActionContext, ActionDraft, ActionEntry, ActionFields} from '../lib/actions/types';
import {builtMsgs, composeInPlace, contextAt, joinsAtOnce, moveDraft, newDraftKey, nextInnerKey} from '../lib/propose/staged-actions';

export interface StagedActionsInput {
    drafts: ActionDraft[];
    /** What each draft composes to; left out where the caller has not worked it out. */
    composed?: ComposedAction[];
    ctx: ActionContext;
    maxActions: number;
    onChange: (drafts: ActionDraft[]) => void;
    /** The list a SubDAO runs, inside another action's form. */
    nested?: boolean;
    /** Told when a form opens or closes: its action is not in the list until it is added. */
    onEditing?: (open: boolean) => void;
    /** A form that is open from the start (a link that names an action). */
    initialDraft?: ActionDraft | null;
}

/** The form of one action: a new one (`index` null) or the one at `index`. */
export interface ActionEditorState {
    draft: ActionDraft;
    index: number | null;
}

export interface StagedActions {
    composed: ComposedAction[];
    /** The entries offered for an action added now, after the ones in the list; `atEnd` is their context. */
    entries: ActionEntry[];
    atEnd: ActionContext;
    /** The list has the most actions a proposal may run. */
    full: boolean;
    contextOf: (index: number) => ActionContext;

    /** The "Add an action" picker is open. */
    picking: boolean;
    setPicking: (open: boolean) => void;
    /** Opens the form of an action (`preset`: what the picked row chose), or adds it at once when it has nothing to fill in. */
    pick: (type: string, preset?: ActionFields) => void;

    /** The open form or wizard; the list does not change under it. */
    editor: ActionEditorState | null;
    /** What the open form composes to where it will run, with that place's context; null without one, and for the wizard. */
    place: {composed: ComposedAction; ctx: ActionContext} | null;
    /** "Create a SubDAO" is open: a wizard instead of a form. `otherSpend` is what the rest of the list takes from the treasury. */
    wizard: (ActionEditorState & {otherSpend: DaoCoin[]}) | null;
    edit: (index: number) => void;
    changeDraft: (draft: ActionDraft) => void;
    /** Puts the open form's action in the list; the wizard passes the fields it made. */
    commit: (fields?: ActionFields) => void;
    cancel: () => void;

    moveUp: (index: number) => void;
    remove: (key: string) => void;
    /** "Clear all": one action goes at once, two or more ask first. */
    clearAll: () => void;
    /** How many actions the open question is about (kept from the click, so its text does not change while it closes); null when it is not asked. */
    clearing: number | null;
    keepAll: () => void;
    confirmClear: () => void;
}

/**
 * The composer's list of actions: adding or editing opens one form, and only `commit` puts it in the list (`cancel`
 * leaves the list as it was). A nested list (the actions run as a SubDAO) works the same inside its form.
 */
export function useStagedActions({drafts, composed: given, ctx, maxActions, onChange, nested = false, onEditing, initialDraft = null}: StagedActionsInput): StagedActions {
    const [picking, setPicking] = useState(false);
    const [editor, setEditorState] = useState<ActionEditorState | null>(() => (initialDraft ? {draft: initialDraft, index: null} : null));
    const [clearing, setClearing] = useState<number | null>(null);
    // the page is told whether a form is open (an action not added yet must not be left out silently)
    const setEditor = (next: ActionEditorState | null) => {
        if ((next === null) !== (editor === null)) onEditing?.(next !== null);
        setEditorState(next);
    };

    const composed = given ?? composeActions(drafts, ctx, findAction);
    const atEnd = contextAt(composed, drafts.length, ctx);
    const isWizard = editor?.draft.type === CREATE_SUB_DAO_ID;

    const nextKey = () => (nested ? nextInnerKey(drafts) : newDraftKey());
    const pick = (type: string, preset: ActionFields = {}) => {
        const entry = findAction(type);
        if (!entry) return;
        setPicking(false);
        if (joinsAtOnce({type, fields: preset})) {
            onChange([...drafts, {key: nextKey(), type, fields: {...entry.initialFields(ctx), ...preset}}]);
            return;
        }
        setEditor({draft: {key: nextKey(), type, fields: newDraftFields(entry, atEnd, preset)}, index: null});
    };
    const commit = (fields?: ActionFields) => {
        if (!editor) return;
        const draft = fields ? {...editor.draft, fields} : editor.draft;
        onChange(editor.index === null ? [...drafts, draft] : drafts.map((d, i) => (i === editor.index ? draft : d)));
        setEditor(null);
    };

    return {
        composed,
        entries: availableActions(ctx.dao, atEnd),
        atEnd,
        full: drafts.length >= maxActions,
        contextOf: (index) => contextAt(composed, index, ctx),
        picking,
        setPicking,
        pick,
        editor,
        // checked where it will run: after the actions before it, and together with the rest of the list
        place: editor && !isWizard ? composeInPlace(drafts, editor.draft, editor.index ?? drafts.length, ctx) : null,
        wizard: editor && isWizard
            ? {...editor, otherSpend: treasurySpend(builtMsgs(editor.index === null ? composed : composed.filter((_, i) => i !== editor.index)), ctx)}
            : null,
        edit: (index) => setEditor({draft: drafts[index], index}),
        changeDraft: (draft) => editor && setEditor({...editor, draft}),
        commit,
        cancel: () => setEditor(null),
        moveUp: (index) => onChange(moveDraft(drafts, index, -1)),
        remove: (key) => onChange(drafts.filter((d) => d.key !== key)),
        clearAll: () => (drafts.length >= 2 ? setClearing(drafts.length) : onChange([])),
        clearing,
        keepAll: () => setClearing(null),
        confirmClear: () => {
            setClearing(null);
            onChange([]);
        },
    };
}
