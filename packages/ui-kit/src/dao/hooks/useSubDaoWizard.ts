import {useCallback, useMemo, useState} from 'react';
import type {SubDaoMode} from '../../components/dao/create-dao-flow';
import type {CreateDaoDraft} from '../../utils/dao/create';
import type {DaoCoin, DaoParams} from '../../types/dao';
import {draftFromField, subDaoFields, type CreateSubDaoFields} from '../lib/actions/create-sub-dao';
import type {ActionContext, ActionFields} from '../lib/actions/types';

export interface SubDaoWizardInput {
    ctx: ActionContext;
    /** The fields of the action being edited; empty for a new one. */
    fields: ActionFields;
    /** What the rest of the list already takes from the treasury, per token (base units). */
    otherSpend: DaoCoin[];
    /** The wizard's last button. */
    addLabel: string;
    onAdd: (fields: CreateSubDaoFields) => void;
}

/** What `CreateDaoFlow` takes to create a SubDAO as an action of the list, and whether anything was filled in since it opened. */
export interface SubDaoWizard {
    flow: {
        subDao: SubDaoMode;
        draft: CreateDaoDraft | undefined;
        onDraftChange: (draft: CreateDaoDraft | undefined) => void;
        services: {getParams: () => Promise<DaoParams>};
    };
    /** Closing it now would lose something: ask first. */
    changed: boolean;
}

export function useSubDaoWizard({ctx, fields, otherSpend, addLabel, onAdd}: SubDaoWizardInput): SubDaoWizard {
    const saved = useMemo(() => draftFromField(fields.draft), [fields.draft]);
    // the params the composer already read: the wizard does not read them again
    const services = useMemo(() => ({getParams: async () => ctx.params}), [ctx.params]);
    // the first draft the wizard reports is the baseline: anything else is a change worth asking about
    const [drafts, setDrafts] = useState<{first: string; last: string} | null>(null);
    const onDraftChange = useCallback((draft: CreateDaoDraft | undefined) => {
        if (!draft) return;
        const text = JSON.stringify(draft);
        setDrafts((d) => (d ? {...d, last: text} : {first: text, last: text}));
    }, []);

    return {
        flow: {
            subDao: {
                parent: {name: ctx.dao.name, address: ctx.dao.address},
                treasury: ctx.treasury,
                otherSpend,
                runsNow: ctx.runsNow,
                startAt: saved ? 'review' : undefined,
                addLabel,
                onAdd: (added) => onAdd(subDaoFields(added)),
            },
            draft: saved,
            onDraftChange,
            services,
        },
        changed: drafts !== null && drafts.first !== drafts.last,
    };
}
