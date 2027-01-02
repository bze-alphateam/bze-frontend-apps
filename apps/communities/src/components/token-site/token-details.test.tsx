import {beforeEach, describe, expect, it, vi} from "vitest";
import type {ReactNode} from "react";
import {render, screen, waitFor} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import BigNumber from "bignumber.js";
import type {Asset} from "@bze/bze-ui-kit";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

const TOKEN = "factory/bze1owner/honey";
const POOL = "bze1communitypooladdress0000000000000000";

const useDenomConfig = vi.fn();
const getAddressDenomBalance = vi.fn();
const getFactoryDenomAuthority = vi.fn();
// the token-control check (BFE-106); by default still running
const checkRunning = () => ({control: undefined as unknown, loading: true, retry: () => {}});
const useTokenControl = vi.fn(checkRunning);
vi.mock("@bze/bze-ui-kit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@bze/bze-ui-kit")>()),
    useDenomConfig: (denom: string) => useDenomConfig(denom),
    getAddressDenomBalance: (address: string, denom: string) => getAddressDenomBalance(address, denom),
    getFactoryDenomAuthority: (denom: string) => getFactoryDenomAuthority(denom),
    useTokenControl: (denom?: string) => useTokenControl(denom),
}));

import {TokenDetails} from "./token-details";

forbidNetwork();

const ASSET: Asset = {
    type: "factory", denom: TOKEN, decimals: 6, name: "Honey", ticker: "HONEY",
    logo: "", stable: false, verified: false, supply: 1n,
};

const config = (communityPool: string, gasSurcharge: string, transferFee: string, status = "ok") =>
    ({status, communityPool, gasSurcharge: new BigNumber(gasSurcharge), transferFee: new BigNumber(transferFee)});

function renderDetails() {
    return render(<TokenDetails asset={ASSET}/>, {
        wrapper: ({children}: { children: ReactNode }) => <ChakraProvider value={defaultSystem}>{children}</ChakraProvider>,
    });
}

describe("TokenDetails fee settings", () => {
    beforeEach(() => {
        useDenomConfig.mockReset();
        getAddressDenomBalance.mockReset();
        getFactoryDenomAuthority.mockReset().mockResolvedValue({admin: "bze1admin", mintable: true});
        useTokenControl.mockReset().mockImplementation(checkRunning);
    });

    it("shows all three settings with the community pool and its balance", async () => {
        useDenomConfig.mockReturnValue(config(POOL, "0.5", "0.01"));
        getAddressDenomBalance.mockResolvedValue("12345000000");
        renderDetails();

        expect(screen.getByTestId("fee-settings")).toBeTruthy();
        expect(screen.getByTestId("transfer-fee").textContent).toBe("1% extra on app fees paid in HONEY");
        expect(screen.getByTestId("gas-surcharge").textContent).toBe("+50% when HONEY pays the network fee");
        expect(screen.getByTestId("fee-explanation").textContent).toContain("go to its community pool.");
        await waitFor(() => expect(screen.getByTestId("pool-balance").textContent).toContain("holds 12,345 HONEY"));
        expect(getAddressDenomBalance).toHaveBeenCalledWith(POOL, TOKEN);
        expect(screen.getByLabelText("Copy community pool address")).toBeTruthy();
    });

    it("says fees are burned when there is no community pool", () => {
        useDenomConfig.mockReturnValue(config("", "0", "0.025"));
        renderDetails();

        expect(screen.getByTestId("community-pool").textContent).toBe("None: fees in HONEY are burned");
        expect(screen.getByTestId("transfer-fee").textContent).toContain("2.5%");
        expect(screen.queryByTestId("gas-surcharge")).toBeNull();
        expect(screen.getByTestId("fee-explanation").textContent).toContain("are burned.");
        expect(getAddressDenomBalance).not.toHaveBeenCalled();
    });

    it("keeps the section without a 'holds' line when the pool balance cannot be read", async () => {
        useDenomConfig.mockReturnValue(config(POOL, "0.5", "0"));
        getAddressDenomBalance.mockResolvedValue(undefined);
        renderDetails();

        await waitFor(() => expect(getAddressDenomBalance).toHaveBeenCalled());
        expect(screen.getByTestId("fee-settings")).toBeTruthy();
        expect(screen.queryByTestId("pool-balance")).toBeNull();
    });

    it("shows only the pool when both ratios are 0", () => {
        useDenomConfig.mockReturnValue(config(POOL, "0", "0"));
        getAddressDenomBalance.mockResolvedValue("1000000");
        renderDetails();

        expect(screen.getByTestId("fee-settings")).toBeTruthy();
        expect(screen.getByTestId("community-pool")).toBeTruthy();
        expect(screen.queryByTestId("transfer-fee")).toBeNull();
        expect(screen.queryByTestId("gas-surcharge")).toBeNull();
    });

    it("renders nothing extra when the config read failed", () => {
        useDenomConfig.mockReturnValue(config(POOL, "0.5", "0.01", "error"));
        renderDetails();
        expect(screen.queryByTestId("fee-settings")).toBeNull();
        expect(getAddressDenomBalance).not.toHaveBeenCalled();
    });

    it("shows a tiny nonzero ratio as <0.01%", () => {
        useDenomConfig.mockReturnValue(config("", "0.00001", "0.00001"));
        renderDetails();
        expect(screen.getByTestId("transfer-fee").textContent).toContain("<0.01%");
        expect(screen.getByTestId("gas-surcharge").textContent).toContain("<0.01%");
    });

    it("renders as before when every setting is zero", () => {
        useDenomConfig.mockReturnValue(config("", "0", "0"));
        renderDetails();
        expect(screen.queryByTestId("fee-settings")).toBeNull();
        expect(screen.getByText("Token details")).toBeTruthy();
    });

    it("renders as before on a v8.2.0 node and while loading", () => {
        useDenomConfig.mockReturnValue(config("", "0", "0", "unsupported"));
        const {unmount} = renderDetails();
        expect(screen.queryByTestId("fee-settings")).toBeNull();
        unmount();

        useDenomConfig.mockReturnValue(undefined);
        renderDetails();
        expect(screen.queryByTestId("fee-settings")).toBeNull();
    });
});

describe("TokenDetails supply control tooltip (BFE-106)", () => {
    const HONEY = {id: "7", name: "Honey Guild"};

    beforeEach(() => {
        useDenomConfig.mockReset().mockReturnValue(config("", "0", "0"));
        getAddressDenomBalance.mockReset();
        getFactoryDenomAuthority.mockReset().mockResolvedValue({admin: "bze1daoaccount0000000000000000000000000000", mintable: true});
        useTokenControl.mockReset().mockImplementation(checkRunning);
    });

    it.each<[string, unknown, string]>([
        ["a wallet admin", {kind: "wallet", admin: "bze1admin", mintable: true}, "One address can mint HONEY and change it."],
        ["a DAO one address can act for", {
            kind: "one-address", admin: "bze1daoaccount", mintable: true, dao: HONEY,
            reason: {kind: "pending-account", dao: HONEY, account: "bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l"},
        }, "A handover of DAO Honey Guild to the account bze1z3…qwg3l is pending."],
        ["a stake DAO", {kind: "vote", admin: "bze1daoaccount", mintable: true, dao: HONEY, chain: [HONEY]}, "No single address can change this token without a DAO vote."],
        ["a member-list DAO", {kind: "member-list", admin: "bze1daoaccount", mintable: false, dao: HONEY, chain: [HONEY], lists: [{dao: HONEY, members: 4, needed: 3}]},
            "Changes need a vote of a fixed list of 4 members."],
        ["a failed check", {kind: "unknown", admin: "bze1daoaccount", mintable: true, dao: HONEY}, "Could not check who controls DAO Honey Guild."],
    ])("%s: the admin has the check's one line as its tooltip", async (_name, control, line) => {
        useTokenControl.mockImplementation(() => ({control, loading: false, retry: () => {}}));
        renderDetails();

        const admin = await screen.findByTestId("supply-control");
        expect(useTokenControl).toHaveBeenCalledWith(TOKEN);
        expect(admin).toHaveAttribute("data-control", (control as {kind: string}).kind);
        // the admin itself still reads as before; the line comes with it
        expect(admin).toHaveTextContent(/^Admin /);
        expect(screen.getByTestId("supply-control-line")).toHaveTextContent(line);
    });

    it("no tooltip while the check runs", async () => {
        renderDetails();

        const admin = await screen.findByTestId("supply-control");
        expect(admin).not.toHaveAttribute("data-control");
        expect(screen.queryByTestId("supply-control-line")).not.toBeInTheDocument();
    });
});
