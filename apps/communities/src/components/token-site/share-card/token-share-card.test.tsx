import {describe, expect, it} from "vitest";
import {render, screen} from "@testing-library/react";

import type {TokenCard} from "@/lib/token-site/share-card";

import {TokenShareCard, tokenMonogram} from "./token-share-card";

const CARD: TokenCard = {
    name: "Vidulum",
    ticker: "VDL",
    logoUrl: "https://raw.githubusercontent.com/cosmos/chain-registry/master/beezee/images/vdl.png",
    colors: {background: "#0A0A0A", text: "#FAFAFA", primary: "#ABCDEF", secondary: "#FEDCBA"},
};

const card = () => screen.getByTestId("token-share-card");

describe("TokenShareCard", () => {
    it("draws the token's logo, name, ticker and line in its kit's colours", () => {
        render(<TokenShareCard card={CARD} logo="data:image/png;base64,AAAA"/>);

        expect(card()).toHaveStyle({width: "1200px", height: "630px", backgroundColor: "#0A0A0A", color: "#FAFAFA"});
        expect(screen.getByTestId("token-share-card-logo")).toHaveAttribute("src", "data:image/png;base64,AAAA");
        expect(screen.getByText("Vidulum")).toBeInTheDocument();
        expect(screen.getByText("VDL")).toHaveStyle({color: "#ABCDEF"});
        expect(screen.getByText("Stake · Earn · Burn on BeeZee")).toHaveStyle({color: "#FEDCBA"});
        expect(screen.getByText("BeeZee Communities")).toBeInTheDocument();
        expect(screen.queryByTestId("token-share-card-monogram")).not.toBeInTheDocument();
    });

    it("draws a monogram of the ticker on the primary colour without a logo", () => {
        render(<TokenShareCard card={{...CARD, logoUrl: undefined}}/>);

        const monogram = screen.getByTestId("token-share-card-monogram");
        expect(monogram).toHaveTextContent("VDL");
        expect(monogram).toHaveStyle({backgroundColor: "#ABCDEF", color: "#000000"});
        expect(screen.queryByTestId("token-share-card-logo")).not.toBeInTheDocument();
    });

    it("keeps a long name on the card", () => {
        render(<TokenShareCard card={{...CARD, name: "A very long token name that would run off the card"}}/>);

        expect(screen.getByText("A very long token name that…")).toBeInTheDocument();
    });
});

describe("tokenMonogram", () => {
    it("takes up to three letters or digits of the ticker", () => {
        expect(tokenMonogram("vdl")).toBe("VDL");
        expect(tokenMonogram("BIGTOKEN")).toBe("BIG");
        expect(tokenMonogram("$a.b")).toBe("AB");
        expect(tokenMonogram("...")).toBe("?");
    });
});
