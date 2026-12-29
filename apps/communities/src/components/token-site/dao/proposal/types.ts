export type {ProposalActions} from "@bze/bze-ui-kit";

/** Voting weights in words. */
export interface WeightFormat {
    /** With its unit: "5,000 ALPHA", "1 vote". */
    full: (amount: string) => string;
    /** The number alone: "5,000". */
    bare: (amount: string) => string;
}
