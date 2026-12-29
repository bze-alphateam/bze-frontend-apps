import {type ActionPick, CREATE_SUB_DAO_ID, ELECTORATE_ID, MEMBERS_ID, parseDaoId, PAY_ID, SUB_EXECUTE_ID, type SubDao} from "@bze/bze-ui-kit";

// What a new proposal starts with, as the address says it (`propose=`): nothing, or the form of one action.

export const EMPTY_START = "new";
export const PAYMENT_START = "payment";
export const SUB_DAO_START = "sub-dao";

const MANAGE = "manage-";
const VOTERS = "voters-";

/** Acts for the SubDAO `daoId`. */
export const manageStart = (daoId: string): string => `${MANAGE}${daoId}`;

/** Changes who votes in the SubDAO `daoId`. */
export const votersStart = (daoId: string): string => `${VOTERS}${daoId}`;

export interface ProposeStart {
    /** The action whose form is open from the start. */
    pick: ActionPick | null;
    /** For an action that runs as a SubDAO: the form open in that SubDAO's own list. */
    inner: string | null;
}

/** Reads the address: anything it does not know is an empty proposal. The composer checks that the action is on offer. */
export function parseProposeStart(start: string, subDaos: readonly SubDao[] | null): ProposeStart {
    if (start === PAYMENT_START) return {pick: {type: PAY_ID}, inner: null};
    if (start === SUB_DAO_START) return {pick: {type: CREATE_SUB_DAO_ID}, inner: null};

    const voters = start.startsWith(VOTERS);
    if (!voters && !start.startsWith(MANAGE)) return {pick: null, inner: null};
    const daoId = parseDaoId(start.slice(voters ? VOTERS.length : MANAGE.length));
    const sub = subDaos?.find(({dao}) => dao.id === daoId);
    if (!sub) return {pick: null, inner: null};

    return {
        pick: {type: SUB_EXECUTE_ID, fields: {daoId: sub.dao.id, inner: ""}},
        inner: voters ? (sub.dao.type === "DAO_TYPE_STAKE" ? ELECTORATE_ID : MEMBERS_ID) : null,
    };
}
