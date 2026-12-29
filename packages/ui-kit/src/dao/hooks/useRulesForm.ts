import {useEffect, useRef} from 'react';
import type {ActionContext, ActionFields} from '../lib/actions/types';
import {lateDepositFields, rulesFormModel, type RulesFormModel} from '../lib/propose/form-models';

/**
 * What the rules form shows (`rulesFormModel`). A Token community preset picked while the staked token's supply was
 * unknown asked for no deposit: once the supply is known, the untouched preset gets its deposit.
 */
export function useRulesForm(fields: ActionFields, onChange: (fields: ActionFields) => void, ctx: ActionContext): RulesFormModel {
    const model = rulesFormModel(fields, ctx);
    const supply = model.stake ? ctx.supplyOf?.(model.depositDenom) : undefined;
    const seenSupply = useRef(supply);
    useEffect(() => {
        const before = seenSupply.current;
        seenSupply.current = supply;
        if (before !== undefined || supply === undefined) return;
        const late = lateDepositFields(model, ctx);
        if (late) onChange(late);
    }, [supply, model, ctx, onChange]);
    return model;
}
