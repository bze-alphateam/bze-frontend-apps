import {describe, expect, it} from "vitest";
import {render, screen} from "@testing-library/react";

import {ComingSoon} from "./coming-soon";

describe("ComingSoon placeholder", () => {
    it("renders the DAO coming-soon page with a link back to getbze.com", () => {
        render(<ComingSoon/>);

        expect(screen.getByRole("heading", {name: "DAO"})).toBeInTheDocument();
        expect(screen.getAllByText(/Coming soon/).length).toBeGreaterThan(0);
        expect(screen.getByRole("link", {name: "getbze.com"})).toHaveAttribute("href", "https://getbze.com");
    });

    it("shows no wallet or chain UI", () => {
        render(<ComingSoon/>);

        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
});
