import {useEffect, useRef, useState} from 'react';
import {looksLikeAddress, MIN_SEARCH, type DaoSearchClient, type FoundDao} from '../lib/dao-search';
import {useAsync} from './useAsync';

const SEARCH_DELAY_MS = 300;

export interface NomineeSearchInput {
    /** The nominee's address (what the form keeps): never the typed name. */
    value: string;
    onChange: (address: string) => void;
    /** Null: paste only. */
    search: DaoSearchClient | null;
    /** Addresses never looked up (the DAO itself, its admin): the nominee check refuses them, and the field keeps them as typed. */
    noLookup?: readonly string[];
}

export interface NomineeSearch {
    /** What the field shows: the typed text. */
    typed: string;
    type: (text: string) => void;
    /** The DAO behind the address; null while there is none (an account, or not known). */
    picked: FoundDao | null;
    pick: (address: string) => void;
    clear: () => void;
    /** The name search's answer for what is typed: undefined without one. */
    answer: {state: 'ok'; items: FoundDao[]} | {state: 'unavailable'} | undefined;
}

/**
 * A nominee field that takes a pasted address or finds a DAO by its name (BZE Scan's search): the form keeps only the
 * address, so a draft or an edit shows the same thing.
 */
export function useNomineeSearch({value, onChange, search, noLookup = []}: NomineeSearchInput): NomineeSearch {
    const [typed, setTyped] = useState(value);
    const [term, setTerm] = useState('');
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    // a search still waiting for its delay never runs once the field is gone
    useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
    }, []);

    const address = value.trim();
    const skipped = (a: string) => noLookup.some((x) => x.toLowerCase() === a.toLowerCase());
    const lookup = !!search && /^bze1/i.test(address) && !skipped(address);
    const found = useAsync(lookup ? `dao:${address}` : null, () => search!.byAddress(address));
    const query = term.trim();
    const results = useAsync(search && query.length >= MIN_SEARCH ? `q:${query}` : null, () => search!.search(query));

    const set = (next: string) => {
        setTyped(next);
        setTerm('');
        onChange(next);
    };
    const answer = query.length >= MIN_SEARCH && !looksLikeAddress(typed) ? results.data : undefined;

    return {
        typed,
        type: (text) => {
            setTyped(text);
            if (timer.current) clearTimeout(timer.current);
            if (text.trim() === '' || looksLikeAddress(text)) {
                // an address (pasted or typed) is the nominee as it is
                setTerm('');
                onChange(text);
                return;
            }
            // a name: the form has no nominee until a DAO is picked
            onChange('');
            timer.current = setTimeout(() => setTerm(text), SEARCH_DELAY_MS);
        },
        picked: found.data && address !== '' ? found.data : null,
        pick: set,
        clear: () => set(''),
        answer: answer?.state === 'ok' ? {state: 'ok', items: answer.items.filter((d) => !skipped(d.address))} : answer,
    };
}
