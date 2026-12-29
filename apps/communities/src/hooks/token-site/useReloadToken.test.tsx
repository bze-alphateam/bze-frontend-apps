import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";
import {act, renderHook} from "@testing-library/react";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

const chain = vi.hoisted(() => ({
    getDenomBranding: vi.fn(),
    getDenomConfigInfo: vi.fn(),
    refreshAssetsAfterTx: vi.fn(),
}));
vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    getDenomBranding: chain.getDenomBranding,
    getDenomConfigInfo: chain.getDenomConfigInfo,
    useAssetsContext: () => ({refreshAssetsAfterTx: chain.refreshAssetsAfterTx}),
}));

import {scanKeys} from "@/hooks/token-activity";

import {useReloadToken} from "./useReloadToken";

forbidNetwork();

const DENOM = "factory/bze1owner/ureload";

const render = () => {
    const client = new QueryClient();
    client.setQueryData(scanKeys.token(DENOM), {supply: "1"});
    const wrapper = ({children}: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const {result} = renderHook(() => useReloadToken(DENOM), {wrapper});
    return {reload: result.current, isStale: () => client.getQueryState(scanKeys.token(DENOM))?.isInvalidated};
};

beforeEach(() => {
    chain.getDenomBranding.mockReset().mockResolvedValue(null);
    chain.getDenomConfigInfo.mockReset().mockResolvedValue({status: "ok"});
    chain.refreshAssetsAfterTx.mockReset().mockResolvedValue(undefined);
});

describe("useReloadToken", () => {
    it("reads the kit, the fees, the assets and BZE Scan's record again", async () => {
        const {reload, isStale} = render();
        expect(isStale()).toBe(false);
        await act(reload);

        expect(chain.getDenomBranding).toHaveBeenCalledWith(DENOM);
        expect(chain.getDenomConfigInfo).toHaveBeenCalledWith(DENOM, {fresh: true});
        expect(chain.refreshAssetsAfterTx).toHaveBeenCalledWith(DENOM);
        expect(isStale()).toBe(true);
    });

    it("reads the rest when one part fails", async () => {
        chain.refreshAssetsAfterTx.mockRejectedValue(new Error("down"));
        const {reload, isStale} = render();
        await act(reload);

        expect(chain.getDenomBranding).toHaveBeenCalledTimes(1);
        expect(isStale()).toBe(true);
    });
});
