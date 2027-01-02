import {describe, expect, it} from "vitest";
import {render, screen} from "@testing-library/react";

import type {TokenCard} from "@/lib/token-site/share-card";

import {TokenShareCard} from "./token-share-card";

const CARD: TokenCard = {
    name: "Vidulum",
    ticker: "VDL",
    logoUrl: "https://raw.githubusercontent.com/cosmos/chain-registry/master/beezee/images/vdl.png",
    colors: {background: "#0A0A0A", text: "#FAFAFA", primary: "#ABCDEF", secondary: "#FEDCBA"},
};

const card = () => screen.getByTestId("token-share-card");
const name = () => screen.getByTestId("token-share-card-name");
const monogram = () => screen.getByTestId("token-share-card-monogram");

describe("TokenShareCard", () => {
    it("draws the token's logo, name, ticker and line in its kit's colours", () => {
        render(<TokenShareCard card={CARD} logo="data:image/png;base64,AAAA"/>);

        expect(card()).toHaveStyle({width: "1200px", height: "630px", backgroundColor: "#0A0A0A", color: "#FAFAFA"});
        expect(screen.getByTestId("token-share-card-logo")).toHaveAttribute("src", "data:image/png;base64,AAAA");
        expect(name()).toHaveTextContent("Vidulum");
        expect(screen.getByTestId("token-share-card-ticker")).toHaveTextContent("VDL");
        expect(screen.getByTestId("token-share-card-ticker")).toHaveStyle({color: "#ABCDEF"});
        expect(screen.getByText("Stake · Earn · Burn on BeeZee")).toHaveStyle({color: "#FEDCBA"});
        expect(screen.getByText("BeeZee Communities")).toBeInTheDocument();
        expect(screen.queryByTestId("token-share-card-monogram")).not.toBeInTheDocument();
    });

    it("draws a monogram of the ticker on the primary colour without a logo", () => {
        render(<TokenShareCard card={{...CARD, ticker: "bigtoken", logoUrl: undefined}}/>);

        expect(monogram()).toHaveTextContent(/^BIG$/);
        expect(monogram()).toHaveStyle({backgroundColor: "#ABCDEF", color: "#000000"});
        expect(screen.queryByTestId("token-share-card-logo")).not.toBeInTheDocument();
    });

    it("keeps only what the font draws in the monogram, after upper-casing", () => {
        // µ and ÿ are Latin-1, but their capitals (Greek Μ, Ÿ U+0178) are not
        render(<TokenShareCard card={{...CARD, ticker: "µÿx", logoUrl: undefined}}/>);

        expect(monogram()).toHaveTextContent(/^X$/);
    });

    it("makes the monogram from the name when the ticker is empty, and leaves the ticker line out", () => {
        render(<TokenShareCard card={{...CARD, name: "Token", ticker: ""}}/>);

        expect(monogram()).toHaveTextContent(/^TOK$/);
        expect(screen.queryByTestId("token-share-card-ticker")).not.toBeInTheDocument();
    });

    it("keeps the name on one line, smaller as it grows, so the tagline keeps its place", () => {
        const sizes = ["Vidulum", "Vidulum Community", "A very long token name that would run off the card"].map((value) => {
            const {unmount} = render(<TokenShareCard card={{...CARD, name: value}}/>);
            expect(name()).toHaveStyle({whiteSpace: "nowrap", overflow: "hidden"});
            const size = parseFloat(name().style.fontSize);
            unmount();
            return size;
        });

        expect(sizes[0]).toBeGreaterThan(sizes[1]);
        expect(sizes[1]).toBeGreaterThan(sizes[2]);
    });

    it("cuts a long name by character, never inside one", () => {
        render(<TokenShareCard card={{...CARD, name: "Ωmega".repeat(4) + "😀".repeat(10)}}/>);

        const drawn = name().textContent ?? "";
        expect(Array.from(drawn)).toHaveLength(24);
        expect(drawn.endsWith("…")).toBe(true);
        expect(drawn).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    });
});
