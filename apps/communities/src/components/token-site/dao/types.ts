import type {Asset, DaoView} from "@bze/bze-ui-kit";

/** What the parts of the DAO page share: the token, the DAO on the page and where it stands. */
export interface DaoPageModel {
    asset: Asset;
    view: DaoView;
    /** The DAO that runs this one; undefined on the page of the token's own DAO. */
    parent: ParentDao | undefined;
    /** Set when a transaction sent from the open proposal page took the DAO away from the token: what to say, and where back leads. */
    left?: { text: string; back: { href: string; label: string } };
    /** Reads the DAO again. */
    reload: () => void;
}

export interface ParentDao {
    name: string;
    /** Its own page of the token site. */
    href: string;
}
