import type {EncodeObject} from '@bze/bzejs/types';
import {contextAfter, firstOverspend} from './treasury';
import type {ActionContext, ActionDraft, ActionEntry} from './types';

export interface ComposedAction {
    key: string;
    /** Why this action cannot be sent; undefined when it is complete. */
    error?: string;
    warnings: string[];
    msg?: EncodeObject;
}

/** Looks an entry up by id (the registry's `findAction`, injected so entries can compose other entries). */
export type FindAction = (id: string) => ActionEntry | undefined;

/** One action draft turned into its message, or the reason it cannot be one. Never throws. */
export function composeAction(draft: ActionDraft, ctx: ActionContext, find: FindAction): ComposedAction {
    const entry = find(draft.type);
    if (!entry) return {key: draft.key, error: 'This kind of action is not known.', warnings: []};
    const problem = entry.validate(draft.fields, ctx);
    if (problem) return {key: draft.key, error: problem, warnings: []};
    try {
        return {key: draft.key, msg: entry.build(draft.fields, ctx), warnings: entry.warnings?.(draft.fields, ctx) ?? []};
    } catch (e) {
        return {key: draft.key, error: (e as Error).message, warnings: []};
    }
}

/**
 * A list of actions, each composed as it will run: after the ones before it, so it can spend what they mint. A list
 * that burns more of a token than its other actions leave is refused at the action that goes over. `compose` replaces
 * `composeAction` for a list with more rules.
 */
export function composeActions(
    drafts: readonly ActionDraft[],
    ctx: ActionContext,
    find: FindAction,
    compose: (draft: ActionDraft, ctx: ActionContext) => ComposedAction = (draft, at) => composeAction(draft, at, find),
): ComposedAction[] {
    const composed: ComposedAction[] = [];
    for (const draft of drafts) composed.push(compose(draft, contextAfter(composed.flatMap((c) => (c.msg ? [c.msg] : [])), ctx)));
    const over = firstOverspend(composed.map((c) => c.msg), ctx);
    if (!over) return composed;
    const error = `${over.index === 0 ? 'This' : 'Together with the actions before it, this'} takes more ${ctx.ticker(over.denom)} than the treasury holds.`;
    return composed.map((c, i) => (i === over.index ? {key: c.key, warnings: [], error} : c));
}
