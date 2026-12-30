import {ACCEPT_ID} from '../actions/admin';
import {tokenActionGroups} from '../actions/token';
import type {ActionContext, ActionEntry, SubDao} from '../actions/types';
import {groupOf, OTHER_DAOS_GROUP, PICKER_GROUPS, SUB_IDS, TOKEN_GROUP} from './picker-groups';
import type {StaleNomination} from './relations';

/** One group of the "Add an action" picker. */
export interface ActionPickerGroup {
    /** The heading: "Basics", "Token · ALPHA". */
    title: string;
    /** The group's fixed name (`PICKER_GROUPS`): "Token" for every token's. */
    kind: string;
    /** The token of a token group: picking one of its rows also chooses it. */
    denom?: string;
    /** The entries with a row of their own (an accept has one per nomination, `ctx.incoming`). */
    entries: ActionEntry[];
    /** The SubDAO actions, offered per SubDAO: one row for each of `subDaos`. Empty with it. */
    subEntries: ActionEntry[];
    subDaos: SubDao[];
    /** Nominations that can no longer be accepted: listed, never picked. */
    stale: StaleNomination[];
    /** The group lists a nomination, so it says why one can go stale. */
    nominations: boolean;
}

/**
 * The picker's groups, only those with something in them: one per token the DAO is the admin of, and the SubDAO actions
 * per SubDAO when the list is known (unreadable, the entries stay generic: their form says so).
 */
export function actionPickerGroups(ctx: ActionContext, entries: readonly ActionEntry[], staleNominations: readonly StaleNomination[] = []): ActionPickerGroup[] {
    const known = ctx.subDaos ?? [];
    return PICKER_GROUPS.flatMap(({title}, i): ActionPickerGroup[] => {
        if (title === TOKEN_GROUP) {
            return tokenActionGroups(ctx).map((t) => ({title: t.title, kind: title, denom: t.denom, entries: t.entries, subEntries: [], subDaos: [], stale: [], nominations: false}));
        }
        const inGroup = entries.filter((e) => groupOf(e.id) === i);
        const subEntries = known.length > 0 ? inGroup.filter((e) => SUB_IDS.includes(e.id)) : [];
        const own = inGroup.filter((e) => !subEntries.includes(e));
        const stale = title === OTHER_DAOS_GROUP ? [...staleNominations] : [];
        return [{
            title, kind: title, entries: own, subEntries, subDaos: subEntries.length > 0 ? known : [], stale,
            nominations: stale.length > 0 || own.some((e) => e.id === ACCEPT_ID),
        }];
    }).filter((g) => g.entries.length + g.subDaos.length + g.stale.length > 0);
}
