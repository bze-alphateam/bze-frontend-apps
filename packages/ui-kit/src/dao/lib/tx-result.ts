import type {DaoProposalStatus} from '../../types/dao';
import type {FlowState} from '../hooks/useActionFlow';

/** A settle (or a retry) landed, but the actions it ran failed: on chain, yet not a success. */
export const actionsFailed = (state: FlowState, status: DaoProposalStatus): boolean =>
    state.phase === 'sent' && state.reread === 'ok' && status === 'EXECUTION_FAILED'
    && (state.kind === 'settle' || state.kind === 'vote-settle' || state.kind === 'retry');

/** A transaction that did what it was sent for, on a page that was read again after it: the toast and the page tell it, no panel does. */
export const plainSuccess = (state: FlowState, status: DaoProposalStatus): boolean =>
    state.phase === 'sent' && state.reread === 'ok' && !actionsFailed(state, status);
