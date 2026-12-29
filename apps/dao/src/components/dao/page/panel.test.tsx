import {describe, expect, it, vi} from "vitest";
import {render, screen} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {getExplorerAccountURL, truncateAddress} from "@bze/bze-ui-kit";
import {AddressLine} from "./panel";

vi.mock("@bze/bze-ui-kit", async (importActual) => ({
    ...(await importActual<typeof import("@bze/bze-ui-kit")>()),
    useToast: () => ({toast: {error: vi.fn()}}),
}));

const ADDRESS = "bze1uvr5nrhfgvukfgtz82ks9nr9qgvzllumd65n76";

describe("AddressLine", () => {
    it("the address with a copy button and the Explorer's icon link, in a new tab", () => {
        render(<ChakraProvider value={defaultSystem}><AddressLine address={ADDRESS} /></ChakraProvider>);
        expect(screen.getByRole("button", {name: `Copy address ${ADDRESS}`})).toBeInTheDocument();
        const link = screen.getByRole("link", {name: `View ${truncateAddress(ADDRESS)} on Explorer`});
        expect(link).toHaveAttribute("href", getExplorerAccountURL(ADDRESS));
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("data-app", "explorer");
    });
});
