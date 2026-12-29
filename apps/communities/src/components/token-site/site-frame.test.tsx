import {describe, expect, it} from "vitest";
import {render, screen} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {rulesFor} from "@/test-support/css-rules";

import {SiteFrame} from "./site-frame";

forbidNetwork();

function renderFrame() {
    render(
        <ChakraProvider value={defaultSystem}>
            <SiteFrame data-testid="frame" footer={<footer>end</footer>}><main>page</main></SiteFrame>
        </ChakraProvider>,
    );
    const frame = screen.getByTestId("frame");
    const content = screen.getByRole("main").parentElement as HTMLElement;

    return {frame, content};
}

describe("SiteFrame", () => {
    it("is a column at least as tall as the viewport", () => {
        const {frame} = renderFrame();

        expect(rulesFor(frame)).toMatch(/flex-direction:\s*column/);
        expect(rulesFor(frame)).toMatch(/min-height:\s*100vh/);
        expect(rulesFor(frame)).toMatch(/min-height:\s*100dvh/);
    });

    it("gives the room left over to the content, with the footer after it", () => {
        const {frame, content} = renderFrame();
        const footer = screen.getByRole("contentinfo");

        expect(rulesFor(content)).toMatch(/flex:\s*1 0 auto/);
        expect(content).not.toContainElement(footer);
        expect(frame.lastElementChild).toContainElement(footer);
    });
});
