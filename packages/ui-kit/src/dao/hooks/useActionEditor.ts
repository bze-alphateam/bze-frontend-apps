import {useState} from 'react';
import type {DaoCoin} from '../../types/dao';
import {NOMINATE_ID} from '../lib/actions/admin';
import type {ComposedAction} from '../lib/actions/compose-action';
import {CUSTOM_ID} from '../lib/actions/custom';
import {findAction} from '../lib/actions/registry';
import {RULES_ID} from '../lib/actions/rules';
import {adminTokenTicker, TOKEN_ACTION_IDS, tokenMetadataIn, tokenOfFields, tokensOf} from '../lib/actions/token';
import {daoAdminSubtitle} from '../lib/actions/token-text';
import type {ActionContext, ActionDraft, ActionEntry, SubDao} from '../lib/actions/types';
import type {AdminToken} from '../lib/dao-tokens';
import {tryDescribe, type Described} from '../lib/propose/describe';
import {SUB_IDS} from '../lib/propose/picker-groups';
import {draftForWay, isDraftTouched, ruleChangesOf, subWayOf, subWaysOf, type RuleChange, type SubWay} from '../lib/propose/staged-actions';

export interface ActionEditorInput {
    draft: ActionDraft;
    /** The draft composed at its place in the list, and the context of that place (`StagedActions.place`). */
    composed: ComposedAction;
    ctx: ActionContext;
    /** The entries on offer, for the ways to manage a SubDAO. */
    entries: readonly ActionEntry[];
    formatCoin: (coin: DaoCoin) => string;
    onChange: (draft: ActionDraft) => void;
    onCommit: () => void;
}

export interface ActionEditor {
    entry: ActionEntry | undefined;
    /** The first problem, once the user has set something or tried to add it. */
    error: string | undefined;
    /** The SubDAO a "Manage" form is about. */
    sub: SubDao | undefined;
    /** The token a token action is about. */
    token: AdminToken | undefined;
    /** Under "Change admin" of a DAO that also administers a token: whose admin this is. */
    adminSubtitle: string | null;
    /** The ways to manage the SubDAO; empty for any other action. */
    ways: SubWay[];
    way: SubWay;
    pickWay: (way: SubWay) => void;
    /** A complete custom message read back; null otherwise. */
    readBack: Described | null;
    /** What a complete rules form changes; null otherwise. */
    ruleChanges: RuleChange[] | null;
    /** The SubDAO's own list has a form open: this one waits for it. */
    innerOpen: boolean;
    setInnerOpen: (open: boolean) => void;
    /** Adds (or saves) the action when it has no problem; shows the problem otherwise. */
    commit: () => void;
}

/** What the open form of one action shows and does, whatever the action. */
export function useActionEditor({draft, composed, ctx, entries, formatCoin, onChange, onCommit}: ActionEditorInput): ActionEditor {
    const [tried, setTried] = useState(false);
    const [innerOpen, setInnerOpen] = useState(false);
    const entry = findAction(draft.type);
    const sub = SUB_IDS.includes(draft.type) ? ctx.subDaos?.find((s) => s.dao.id === draft.fields.daoId) : undefined;
    const way = subWayOf(draft);

    return {
        entry,
        // an untouched form is not an error yet; an attempt to add it is
        error: entry && (tried || isDraftTouched(draft, entry, ctx)) ? composed.error : undefined,
        sub,
        token: TOKEN_ACTION_IDS.includes(draft.type) ? tokenOfFields(draft.fields, ctx) : undefined,
        adminSubtitle: draft.type === NOMINATE_ID ? daoAdminSubtitle(ctx.dao.name, tokensOf(ctx).map((t) => adminTokenTicker(t, ctx))) : null,
        ways: sub ? subWaysOf(sub, entries) : [],
        way,
        pickWay: (next) => {
            if (!sub || next === way) return;
            setInnerOpen(false);
            onChange(draftForWay(draft, sub, next, ctx));
        },
        readBack: draft.type === CUSTOM_ID && composed.msg && !composed.error
            ? tryDescribe(composed.msg, ctx.dao, formatCoin, ctx.subDaos, ctx.ticker, tokenMetadataIn(ctx))
            : null,
        ruleChanges: draft.type === RULES_ID ? ruleChangesOf(composed, ctx, formatCoin) : null,
        innerOpen,
        setInnerOpen,
        commit: () => {
            setTried(true);
            if (!composed.error && !innerOpen) onCommit();
        },
    };
}
