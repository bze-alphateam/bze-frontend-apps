import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { getExplorerAccountURL, truncateAddress, type GovParams, type GovProposal } from "@bze/bze-ui-kit";
import { ProposalTimeline } from "./proposal-timeline";

const PROPOSER = "bze1uvr5nrhfgvukfgtz82ks9nr9qgvzllumd65n76";
const proposal = {
    id: "9", status: "PROPOSAL_STATUS_VOTING_PERIOD", proposer: PROPOSER, total_deposit: [],
    submit_time: "2026-10-01T00:00:00Z", voting_start_time: "2026-10-01T00:00:00Z", voting_end_time: "2026-10-08T00:00:00Z",
} as unknown as GovProposal;
const params = { veto_threshold: "0.334", burn_vote_veto: true, burn_vote_quorum: false } as unknown as GovParams;

describe("ProposalTimeline", () => {
    it("shows the proposer's address with the Explorer's icon link, in a new tab", () => {
        render(
            <ChakraProvider value={defaultSystem}>
                <ProposalTimeline proposal={proposal} tally={null} params={params} now={new Date("2026-10-02T00:00:00Z")} />
            </ChakraProvider>,
        );
        expect(screen.getByTitle(PROPOSER)).toBeInTheDocument();
        const link = screen.getByRole("link", { name: `View ${truncateAddress(PROPOSER)} on Explorer` });
        expect(link).toHaveAttribute("href", getExplorerAccountURL(PROPOSER));
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("data-app", "explorer");
    });
});
