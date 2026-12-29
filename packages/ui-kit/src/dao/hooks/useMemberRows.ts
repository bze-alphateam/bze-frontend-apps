import {useState} from 'react';
import {parseMemberTokens} from '../../utils/dao/create';
import {emptyMemberRow, memberRowErrors, memberRowsFrom, memberRowsToFields, rowsMatchFields, type MemberRow} from '../lib/actions/members';
import type {ActionContext, ActionFields} from '../lib/actions/types';

/** A row of the form with its own React key, kept while the row lives (a removed row never hands its key on to the next). */
export type KeyedMemberRow = MemberRow & {id: number};
let lastRowId = 0;
const keyed = (row: MemberRow): KeyedMemberRow => ({...row, id: ++lastRowId});

export interface MemberRows {
    rows: KeyedMemberRow[];
    /** Each row's own problem. */
    errors: (string | undefined)[];
    add: () => void;
    change: (index: number, address: string) => void;
    remove: (index: number) => void;
    /**
     * Several addresses pasted into one row become one row each; false when the text is a single one, which the
     * field takes itself. `value` is the field's text with the paste in it.
     */
    paste: (index: number, value: string) => boolean;
}

/**
 * The members to remove as rows: a view on the draft's newline-joined remove list. They are kept while they say the
 * same (an empty row has no place in the list), and read again from the fields when those change elsewhere.
 */
export function useMemberRows(fields: ActionFields, onChange: (fields: ActionFields) => void, ctx: ActionContext): MemberRows {
    const [typed, setTyped] = useState<KeyedMemberRow[]>(() => memberRowsFrom(fields).map(keyed));
    // rows read again from the fields get keys from their place (stable across renders, never a counter key)
    const rows = rowsMatchFields(typed, fields) ? typed : memberRowsFrom(fields).map((row, i) => ({...row, id: -(i + 1)}));
    const update = (next: KeyedMemberRow[]) => {
        setTyped(next);
        onChange({...fields, ...memberRowsToFields(next)});
    };

    return {
        rows,
        errors: memberRowErrors(rows, ctx),
        add: () => update([...rows, keyed(emptyMemberRow())]),
        change: (index, address) => update(rows.map((r, i) => (i === index ? {...r, address} : r))),
        remove: (index) => update(rows.filter((_, i) => i !== index)),
        paste: (index, value) => {
            const tokens = parseMemberTokens(value);
            if (tokens.length < 2) return false;
            update([...rows.slice(0, index), {...rows[index], address: tokens[0]}, ...tokens.slice(1).map((address) => keyed({address})), ...rows.slice(index + 1)]);
            return true;
        },
    };
}
