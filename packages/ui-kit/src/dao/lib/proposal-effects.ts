import BigNumber from 'bignumber.js';
import type {DaoProposalStatus} from '../../types/dao';
import type {TokenFacts} from './actions/token-text';
import type {MsgAction} from './proposal-describe';

/** The heading over a proposal's actions: what they do, did, tried to do or would have done. */
export function actionsHeading(status: DaoProposalStatus): string {
    switch (status) {
        case 'VOTING': return 'What it does if it passes';
        case 'EXECUTED': return 'What it did';
        case 'EXECUTION_FAILED': return 'What it tried to do';
        default: return 'What it would have done';
    }
}

/** The members after each action, in order: every members change of the DAO counts from the one before it. */
export function membersAfter(actions: readonly MsgAction[], start: number | null): (number | null)[] {
    let count = start;
    return actions.map((a) => {
        if (a.type !== 'update_members' || count === null) return null;
        count = Math.max(0, count + a.add.length - a.remove.length);
        return count;
    });
}

const flat = (action: MsgAction): MsgAction[] => (action.type === 'admin_execute' ? action.actions.flatMap(flat) : [action]);

type ReadFacts = (denom: string) => TokenFacts | undefined;

/** `factsOf` for an action that runs after `before`: a supply line starts from the supply those leave, not from today's. */
export const tokenFactsAfter = (before: readonly MsgAction[], factsOf: ReadFacts | undefined): ReadFacts => (denom) => {
    const facts = factsOf?.(denom);
    if (!facts || facts.supply === null) return facts;
    const supply = before.flatMap(flat).reduce((sum, a) => {
        if ((a.type !== 'token_mint' && a.type !== 'token_burn') || a.coin.denom !== denom) return sum;
        return a.type === 'token_mint' ? sum.plus(a.coin.amount) : sum.minus(a.coin.amount);
    }, new BigNumber(facts.supply));
    return {...facts, supply: supply.toFixed(0)};
};
