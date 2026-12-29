/** The part of `localStorage` the app uses; injected so tests and a blocked storage need no browser. */
export interface KeyValueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/** The browser's `localStorage`, or null where it is missing or throws on access (private window, blocked site data). */
export function browserStorage(): KeyValueStorage | null {
    try {
        return typeof window === 'undefined' ? null : window.localStorage;
    } catch {
        return null;
    }
}

/**
 * The browser's storage with a copy in this page: what is written is still read here when the browser can't keep it
 * (no storage, a full one). Make one for the whole app: another one starts empty.
 */
export function withPageMemory(browser: () => KeyValueStorage | null): KeyValueStorage {
    const held = new Map<string, string>();
    // Keys whose last change the browser did not take: what it answers for them is old.
    const unsaved = new Set<string>();
    const change = (key: string, apply: (storage: KeyValueStorage) => void) => {
        try {
            const storage = browser();
            if (storage) apply(storage);
            unsaved.delete(key);
        } catch {
            unsaved.add(key);
        }
    };

    return {
        getItem: (key) => {
            const own = held.get(key) ?? null;
            if (unsaved.has(key)) return own;
            try {
                return browser()?.getItem(key) ?? own;
            } catch {
                return own;
            }
        },
        setItem: (key, value) => {
            held.set(key, value);
            change(key, (storage) => storage.setItem(key, value));
        },
        removeItem: (key) => {
            held.delete(key);
            change(key, (storage) => storage.removeItem(key));
        },
    };
}
