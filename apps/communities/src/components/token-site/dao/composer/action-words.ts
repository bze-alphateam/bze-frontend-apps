'use client';

import {
    type ActionContext, type ComposedAction, type DaoCoin, type MsgAction, tokenFactsOf, tokenMetadataIn, tryDescribe,
} from "@bze/bze-ui-kit";

import {useProgramPrizes} from "@/hooks/token-site/useDaoReads";
import {type ActionWords, allActionWords, programIdsOf} from "@/lib/token-site/dao-proposal";

/** What the composer's parts need to say what an action does. */
export interface WordsInput {
    /** The token whose site this is. */
    denom: string;
    formatCoin: (coin: DaoCoin) => string;
}

export interface BuiltAction {
    type: MsgAction["type"];
    words: ActionWords;
}

/** A complete action read back from the message it would send; null while it is not one. */
export const readBuilt = ({msg}: ComposedAction, ctx: ActionContext, formatCoin: WordsInput["formatCoin"]): MsgAction | null => {
    const read = msg && tryDescribe(msg, ctx.dao, formatCoin, ctx.subDaos, ctx.ticker, tokenMetadataIn(ctx));
    return read?.ok ? read.action : null;
};

/** The words of actions that run one after the other, `ctx` being the DAO before the first one. */
export function wordsOf(actions: readonly MsgAction[], ctx: ActionContext, {denom, formatCoin}: WordsInput, prizeOf?: (rewardId: string) => string | undefined): ActionWords[] {
    const {dao, subDaos, incoming} = ctx;
    const known = [dao, ...(subDaos ?? []).map((sub) => sub.dao), ...(incoming ?? [])];
    return allActionWords(actions, {
        formatCoin,
        nameOf: (address) => known.find((item) => item.address === address)?.name,
        daoOf: (id) => known.find((item) => item.id === id),
        daoId: dao.id,
        siteDenom: denom,
        tokenFacts: (tokenDenom) => tokenFactsOf(tokenDenom, ctx),
        prizeOf,
    }, dao.type === "DAO_TYPE_STATIC_LIST" ? dao.members.length : null);
}

/** Each action of a list in words, in the order they run; null for one that is not complete. */
export function useBuiltActions(composed: readonly ComposedAction[], ctx: ActionContext, contextOf: (index: number) => ActionContext, input: WordsInput): (BuiltAction | null)[] {
    const read = composed.map((item, i) => readBuilt(item, contextOf(i), input.formatCoin));
    const actions = read.filter((action): action is MsgAction => action !== null);
    const prizeOf = useProgramPrizes(programIdsOf(actions));
    const words = wordsOf(actions, ctx, input, prizeOf);

    return read.map((action) => action && {type: action.type, words: words[actions.indexOf(action)]});
}
