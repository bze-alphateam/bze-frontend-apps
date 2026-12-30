import type {EncodeObject} from '@bze/bzejs/types';
import type {DaoCoin} from '../../../types/dao';
import {ACCEPT_ID} from '../actions/admin';
import {composeActions, type ComposedAction} from '../actions/compose-action';
import {availableActions, findAction} from '../actions/registry';
import {innerKey, SUB_ADMIN_ID, SUB_EXECUTE_ID, type SubAdminMode} from '../actions/sub-dao';
import {formFields, newDraftFields, startingFields} from '../actions/token';
import {contextAfter} from '../actions/treasury';
import type {ActionContext, ActionDraft, ActionEntry, ActionFields, SubDao} from '../actions/types';
import type {MsgAction} from '../proposal-describe';
import {tryDescribe} from './describe';

// A proposal's list of actions as it is put together: the keys of its rows, what each one starts from at its place
// of the list, and the ways to manage a SubDAO. Pure: the state is `useStagedActions`.

/** A fresh row id for an action of the list. */
export const newDraftKey = (): string => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The next row id of the actions a SubDAO runs: positional, after the highest one (`innerKey`). */
export const nextInnerKey = (drafts: readonly ActionDraft[]): string =>
    innerKey(1 + Math.max(-1, ...drafts.map((d) => Number(d.key.replace('inner', '')) || 0)));

/** The messages of the actions that are complete, in order. */
export const builtMsgs = (composed: readonly ComposedAction[]): EncodeObject[] => composed.flatMap((c) => (c.msg ? [c.msg] : []));

/** The context of the action at `index`: after the ones before it. */
export const contextAt = (composed: readonly ComposedAction[], index: number, ctx: ActionContext): ActionContext =>
    contextAfter(builtMsgs(composed.slice(0, index)), ctx);

/** The list with `draft` at `index` (past the end: added), as that draft composes there, and the context of its place. */
export function composeInPlace(drafts: readonly ActionDraft[], draft: ActionDraft, index: number, ctx: ActionContext): {composed: ComposedAction; ctx: ActionContext} {
    const list = composeActions([...drafts.slice(0, index), draft, ...drafts.slice(index + 1)], ctx, findAction);
    return {composed: list[index], ctx: contextAt(list, index, ctx)};
}

/** The list with the action at `index` moved by one place. */
export function moveDraft(drafts: readonly ActionDraft[], index: number, by: -1 | 1): ActionDraft[] {
    const next = [...drafts];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    return next;
}

/** Whether the user has set anything in the form: an untouched one is not an error yet. */
export const isDraftTouched = (draft: ActionDraft, entry: ActionEntry, ctx: ActionContext): boolean =>
    JSON.stringify(formFields(draft.type, draft.fields, ctx)) !== JSON.stringify(startingFields(entry, ctx, draft.fields.denom));

/** What a DAO in this context is called: the DAO, a SubDAO or a nominating DAO, never a number. */
export const daoNameIn = (ctx: ActionContext) => (id: string): string =>
    (id === ctx.dao.id
        ? ctx.dao.name
        : ctx.subDaos?.find((s) => s.dao.id === id)?.dao.name ?? ctx.incoming?.find((d) => d.id === id)?.name ?? 'another DAO');

/** An action asked for: its registry id, and the fields that come with the choice (the token, the SubDAO). */
export interface ActionPick {
    type: string;
    fields?: ActionFields;
}

/** An accept picked for one nomination has nothing to fill in: it joins the list at once, without a form. */
export const joinsAtOnce = ({type, fields}: ActionPick): boolean => type === ACCEPT_ID && !!fields?.daoId;

/**
 * The form a composer opens with when its link names an action. The link is untrusted: null for an action that is
 * not offered, or one that names a SubDAO this DAO does not run.
 */
export function openingDraft({type, fields = {}}: ActionPick, ctx: ActionContext, newKey: () => string): ActionDraft | null {
    const entry = availableActions(ctx.dao, ctx).find((e) => e.id === type);
    if (!entry || joinsAtOnce({type, fields})) return null;
    if (fields.daoId !== undefined && !ctx.subDaos?.some((s) => s.dao.id === fields.daoId)) return null;
    return {key: newKey(), type, fields: newDraftFields(entry, ctx, fields)};
}

// ---- managing a SubDAO ----

/** The three (four with a pending nomination) ways to manage a SubDAO, each a draft of one of the two SubDAO entries. */
export type SubWay = 'execute' | SubAdminMode;

export const subWayOf = (draft: ActionDraft): SubWay => (draft.type === SUB_EXECUTE_ID ? 'execute' : ((draft.fields.mode as SubAdminMode | undefined) ?? 'nominate'));

/** The ways offered for this SubDAO, out of the entries on offer. */
export const subWaysOf = (sub: SubDao, entries: readonly ActionEntry[]): SubWay[] => [
    ...(entries.some((e) => e.id === SUB_EXECUTE_ID) ? ['execute' as const] : []),
    ...(entries.some((e) => e.id === SUB_ADMIN_ID) ? (['nominate', ...(sub.dao.pending_admin ? ['withdraw' as const] : []), 'voters'] as SubWay[]) : []),
];

/** The same draft, managing the SubDAO another way: what was filled in for the way before is dropped. */
export function draftForWay(draft: ActionDraft, sub: SubDao, way: SubWay, ctx: ActionContext): ActionDraft {
    const type = way === 'execute' ? SUB_EXECUTE_ID : SUB_ADMIN_ID;
    const initial = findAction(type)?.initialFields(ctx) ?? {};
    return {...draft, type, fields: way === 'execute' ? {...initial, daoId: sub.dao.id, inner: ''} : {...initial, daoId: sub.dao.id, mode: way}};
}

/** What picking a SubDAO's row opens: running actions as it where that is offered, else its admin. */
export const manageSubDao = (entries: readonly ActionEntry[], daoId: string): ActionPick =>
    (entries.some((e) => e.id === SUB_EXECUTE_ID) ? {type: SUB_EXECUTE_ID, fields: {daoId, inner: ''}} : {type: SUB_ADMIN_ID, fields: {daoId}});

export type RuleChange = Extract<MsgAction, {type: 'update_config'}>['changes'][number];

/** The rules a built rules action changes; null for any other action, or one that is not complete. */
export function ruleChangesOf(composed: ComposedAction, ctx: ActionContext, formatCoin: (coin: DaoCoin) => string): RuleChange[] | null {
    if (!composed.msg) return null;
    const read = tryDescribe(composed.msg, ctx.dao, formatCoin, ctx.subDaos);
    return read.ok && read.action.type === 'update_config' ? read.action.changes : null;
}
