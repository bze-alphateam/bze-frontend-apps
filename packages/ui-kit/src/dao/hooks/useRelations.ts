import {useCallback, useRef, useState} from 'react';
import {useTabResume} from '../../hooks/useTabResume';
import type {Dao} from '../../types/dao';
import type {NominationChain} from '../lib/admin/nomination';
import type {AdminToken} from '../lib/dao-tokens';
import {loadRelations, reloadTokens, type RelationDeps, type Relations} from '../lib/propose/relations';
import {useAsync} from './useAsync';

const UNREAD: Relations = {subDaos: null, incoming: null, sources: null};

/** The tokens of a new read; what could not be read of one keeps the value known before. */
const keepKnown = (tokens: AdminToken[], before: AdminToken[] | null | undefined): AdminToken[] => tokens.map((token) => {
    const known = before?.find((t) => t.denom === token.denom);
    return {...token, supply: token.supply ?? known?.supply ?? null, fees: token.fees ?? known?.fees ?? null, brandKit: token.brandKit ?? known?.brandKit ?? null};
});

export interface FreshRelations {
    relations: Relations;
    loading: boolean;
    /** Reads everything again, past the remembered token admins: a transaction may have changed any of it. What cannot be read then is unknown, never what it was. */
    reread: () => Promise<void>;
}

/**
 * What a composer knows about a DAO's relations, read again on `reread`. The tokens are also read again when the tab
 * comes back: a proposal or another tab may have changed them, and their settings are sent back whole.
 */
export function useRelations(deps: RelationDeps, key: string, dao: Dao | null, nominations?: NominationChain): FreshRelations {
    const first = useAsync(dao ? `${key}:relations` : null, () => loadRelations(deps, dao!, nominations));
    const [again, setAgain] = useState<{key: string; relations: Relations} | null>(null);
    const current = again?.key === key ? again.relations : first.data;
    // a re-read after a transaction outdates every read that began before it
    const turn = useRef(0);
    const tabTurn = useRef(0);

    const reread = useCallback(async () => {
        if (!dao) return;
        const mine = ++turn.current;
        deps.authorities?.invalidate();
        const relations = await loadRelations(deps, dao, nominations);
        if (mine === turn.current) setAgain({key, relations});
    }, [deps, key, dao, nominations]);

    useTabResume(() => {
        if (!dao || !current) return;
        const mine = turn.current;
        const tab = ++tabTurn.current;
        // the remembered list also holds each token's admin, minting and metadata
        deps.authorities?.invalidate();
        void reloadTokens(deps, dao, current.subDaos).then((tokens) => {
            // nothing is known to have changed: a failed read keeps what is shown
            if (!tokens || mine !== turn.current || tab !== tabTurn.current) return;
            setAgain((prev) => {
                const shown = prev?.key === key ? prev.relations : current;
                return {key, relations: {...shown, tokens: keepKnown(tokens, shown.tokens)}};
            });
        });
    });

    return {relations: current ?? UNREAD, loading: first.loading, reread};
}
