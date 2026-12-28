import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {CONFIG, DAO, PARAMS, STAKE_DAO} from "@/test/composer-fixtures";
import {Basics} from "./basics";

const renderBasics = (over: {title?: string; summary?: string; allowExpedite?: boolean; dao?: typeof DAO; minDelay?: string; onExpedited?: (v: boolean) => void} = {}) => render(
    <ChakraProvider value={defaultSystem}>
        <Basics
            dao={{...(over.dao ?? DAO), config: {...CONFIG, allow_expedite: over.allowExpedite ?? true}}}
            params={{...PARAMS, min_expedite_delay: over.minDelay ?? PARAMS.min_expedite_delay}}
            title={over.title ?? "Fund the push"}
            summary={over.summary ?? "Why: https://example.com/plan"}
            expedited={false}
            onTitle={() => {}}
            onSummary={() => {}}
            onExpedited={over.onExpedited ?? (() => {})}
        />
    </ChakraProvider>,
);

describe("the composer's basics", () => {
    it("counts the title in characters against the chain's limit", () => {
        renderBasics({title: "Fund the push"});
        expect(screen.getByTestId("title-count")).toHaveTextContent(/^13 \/ 140 characters$/);
        expect(screen.getByTestId("proposal-title")).not.toHaveAttribute("aria-invalid");
    });

    it("over the limit, says it is too long and why (an accent counts 2)", () => {
        renderBasics({title: "é".repeat(71)});
        expect(screen.getByTestId("title-count")).toHaveTextContent("142 / 140 characters. Too long: accents and emoji count as 2–4 characters.");
        expect(screen.getByTestId("proposal-title")).toHaveAttribute("aria-invalid", "true");
    });

    it("Write / Preview: Write is pressed first, Preview shows the summary as plain text", () => {
        renderBasics();
        expect(screen.getByTestId("summary-write")).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByTestId("summary-preview-toggle")).toHaveAttribute("aria-pressed", "false");
        expect(screen.getByTestId("proposal-summary-input")).toBeTruthy();
        expect(screen.getByTestId("summary-write-box")).toHaveAttribute("data-view", "write");
        fireEvent.click(screen.getByTestId("summary-preview-toggle"));
        expect(screen.getByTestId("summary-preview-toggle")).toHaveAttribute("aria-pressed", "true");
        // the textarea stays in the page for a phone (no Preview there); a wider screen hides it while previewing
        expect(screen.getByTestId("summary-write-box")).toHaveAttribute("data-view", "preview");
        expect(screen.getByTestId("proposal-summary-input")).toBeTruthy();
        expect(screen.getByTestId("summary-preview").querySelector("a")).toHaveAttribute("href", "https://example.com/plan");
        fireEvent.click(screen.getByTestId("summary-write"));
        expect(screen.queryByTestId("summary-preview")).toBeNull();
        expect(screen.getByTestId("summary-write-box")).toHaveAttribute("data-view", "write");
    });

    it("the summary shows only its counter, on every screen", () => {
        renderBasics({summary: "abc"});
        expect(screen.getByTestId("summary-count")).toHaveTextContent(/^3 \/ 5,000 characters$/);
        expect(screen.getAllByTestId("summary-count")).toHaveLength(1);
        expect(screen.queryByTestId("summary-count-phone")).toBeNull();
        expect(screen.getByTestId("basics-panel")).not.toHaveTextContent(/Plain text|no images or HTML/);
    });

    it("the summary over its limit says it is too long", () => {
        renderBasics({summary: "a".repeat(5001)});
        expect(screen.getByTestId("summary-count")).toHaveTextContent("5,001 / 5,000 characters. Too long: accents and emoji count as 2–4 characters.");
    });

    it("the expedited switch is one row: the switch, its label and an info button, with no paragraph", () => {
        const onExpedited = vi.fn();
        renderBasics({onExpedited});
        const toggle = screen.getByRole("switch", {name: "Expedited"});
        expect(toggle).toBe(screen.getByTestId("expedited-switch"));
        expect(toggle).toHaveAccessibleDescription("Voting time: 1 day. Settles early when: Turnout: 60%. Yes: more than 70% of all members.");
        expect(screen.getByRole("button", {name: "About expedited proposals"})).toBeInTheDocument();
        expect(screen.getByTestId("expedite-box")).not.toHaveTextContent(/Shorter vote|urgent|not just of the votes cast/);
        expect(screen.queryByTestId("expedite-info-text")).toBeNull();
        fireEvent.click(toggle);
        expect(onExpedited).toHaveBeenCalledWith(true);
        expect(screen.queryByTestId("expedite-not-allowed")).toBeNull();
    });

    it("a DAO that does not allow expedited proposals gets one short sentence instead of the switch", () => {
        renderBasics({allowExpedite: false});
        expect(screen.queryByTestId("expedited-switch")).toBeNull();
        expect(screen.queryByTestId("expedite-info")).toBeNull();
        expect(screen.getByTestId("expedite-not-allowed").textContent).toBe("This DAO doesn't allow expedited proposals.");
    });
});

describe("the expedited info button", () => {
    const info = () => screen.getByRole("button", {name: "About expedited proposals"});
    const lines = () => Array.from(screen.getByTestId("expedite-info-text").children, (el) => el.textContent);

    it("a member list: the voting time, then the bars of all members that settle it early", () => {
        renderBasics();
        fireEvent.click(info());
        expect(lines()).toEqual(["Voting time: 1 day", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all members"]);
    });

    it("a stake DAO: the bars of all voting power and the earliest settle", () => {
        renderBasics({dao: STAKE_DAO});
        fireEvent.click(info());
        expect(lines()).toEqual(["Voting time: 1 day", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all voting power", "Earliest settle: 12 hours after submission"]);
    });

    it("a stake DAO without a delay has no earliest settle", () => {
        renderBasics({dao: STAKE_DAO, minDelay: "0s"});
        fireEvent.click(info());
        expect(lines()).toEqual(["Voting time: 1 day", "Settles early when", "Turnout: 60%", "Yes: more than 70% of all voting power"]);
    });

    it("a stake DAO whose vote ends before it may settle early says that instead, without the caption", () => {
        renderBasics({dao: STAKE_DAO, minDelay: "172800s"});
        fireEvent.click(info());
        expect(lines()).toEqual(["Voting time: 1 day", "Can't settle early: the normal turnout and yes apply"]);
    });

    it("a click opens and closes it, and never flips the switch", () => {
        const onExpedited = vi.fn();
        renderBasics({onExpedited});
        fireEvent.click(info());
        expect(info()).toHaveAttribute("aria-expanded", "true");
        fireEvent.click(info());
        expect(info()).toHaveAttribute("aria-expanded", "false");
        expect(screen.queryByTestId("expedite-info-text")).toBeNull();
        expect(onExpedited).not.toHaveBeenCalled();
    });
});
