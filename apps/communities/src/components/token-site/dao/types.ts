import type {Asset, DaoView} from "@bze/bze-ui-kit";

/** What the parts of the DAO page share: the token, the DAO on the page and where it stands. */
export interface DaoPageModel {
    asset: Asset;
    view: DaoView;
    /** The DAO that runs this one; undefined on the page of the token's own DAO. */
    parent: ParentDao | undefined;
    /** Reads the DAO again. */
    reload: () => void;
}

export interface ParentDao {
    name: string;
    /** Its own page of the token site. */
    href: string;
}
