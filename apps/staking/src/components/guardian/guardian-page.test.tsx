import {describe, it, expect, vi, beforeEach} from "vitest";
import type {ReactNode} from "react";
import {render, screen, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import type {GuardianParamsResult} from "@/lib/guardian/gate";
import type {GuardianDeps, GuardianState} from "@/query/guardian";

// The page with its reads injected; the wallet, the assets and the tx hook are
// mocked (they need their providers). The builders, the gate, the review and
// the signing registry stay real.
const {useChainMock, txMock} = vi.hoisted(() => ({useChainMock: vi.fn(), txMock: vi.fn()}));

vi.mock("@interchain-kit/react", () => ({
    useChain: () => useChainMock(),
}));
vi.mock("@bze/bze-ui-kit", async (importActual) => {
    const actual = await importActual<typeof import("@bze/bze-ui-kit")>();
    const assets = [{denom: "ubze", ticker: "BZE", decimals: 6}, {denom: "ibc/USDC", ticker: "USDC", decimals: 6}];
    return {
        ...actual,
        Sidebar: ({trigger}: {trigger: ReactNode}) => <>{trigger}</>,
        WalletSidebarContent: () => null,
        useAssets: () => ({assets, getAsset: (d: string) => assets.find((a) => a.denom === d)}),
        useBZETx: () => ({tx: txMock, progressTrack: ""}),
        getChainId: () => "beezee-1",
        getChainNativeAssetDenom: () => "ubze",
    };
});

import {GuardianPage} from "./guardian-page";

const GUARDIAN = "bze1guardian";
const STATE: GuardianState = {blockedDenoms: [], closedChannels: ["channel-9"], automationPaused: false, disabledMessages: [], haltedDenoms: []};

const deps = (params: GuardianParamsResult): GuardianDeps => ({
    loadParams: vi.fn(async () => params),
    loadState: vi.fn(async () => STATE),
    loadRateLimits: vi.fn(async () => [{denom: "ubze", channelId: "channel-0", maxPercentSend: "10", maxPercentRecv: "5", durationHours: "24"}]),
    loadOpenChannels: vi.fn(async () => [{channelId: "channel-0", counterpartyChannelId: "channel-141"}, {channelId: "channel-9", counterpartyChannelId: "channel-1"}]),
});

function renderPage(params: GuardianParamsResult, address: string | undefined = GUARDIAN) {
    useChainMock.mockReturnValue({address});
    return render(
        <ChakraProvider value={defaultSystem}>
            <GuardianPage deps={deps(params)} />
        </ChakraProvider>,
    );
}

const form = (id: string) => screen.getByTestId(`guardian-form-${id}`);

beforeEach(() => {
    txMock.mockReset();
});

describe("GuardianPage gate", () => {
    it("keeps the forms usable and warns when the params query failed", async () => {
        renderPage({status: "failed", error: "HTTP 501"}, "bze1someone");

        expect(await screen.findByText("Could not read the guardian address.")).toBeInTheDocument();
        expect(screen.getByText(/HTTP 501\. The forms stay usable/)).toBeInTheDocument();
        expect(within(form("halt-chain")).getByLabelText("Halt reason")).toBeEnabled();
        expect(within(form("close-channel")).getByRole("button", {name: "Review"})).toBeEnabled();
        expect(within(form("pause-automation")).getByRole("button", {name: "Review the pause"})).toBeEnabled();
    });

    it("disables every form on a confirmed mismatch", async () => {
        renderPage({status: "ok", guardian: GUARDIAN}, "bze1someone");

        expect(await screen.findByText("This wallet is not the guardian.")).toBeInTheDocument();
        expect(within(screen.getByTestId("guardian-header")).getByText(GUARDIAN)).toBeInTheDocument();
        for (const id of ["close-channel", "block-denom", "tighten-rate-limit", "halt-trading", "pause-automation", "disable-messages", "halt-chain"]) {
            for (const button of within(form(id)).getAllByRole("button")) {
                expect(button).toBeDisabled();
            }
        }
        expect(within(form("halt-chain")).getByLabelText("Halt reason")).toBeDisabled();
    });

    it("enables the forms for the guardian", async () => {
        renderPage({status: "ok", guardian: GUARDIAN});

        expect(await screen.findByText("The connected wallet is the guardian.")).toBeInTheDocument();
        expect(within(form("block-denom")).getByRole("button", {name: "Review"})).toBeEnabled();
    });
});

describe("GuardianPage review and signing", () => {
    it("shows the exact message before signing, then signs it direct with simulation first", async () => {
        txMock.mockResolvedValue(true);
        const user = userEvent.setup();
        renderPage({status: "ok", guardian: GUARDIAN});

        // the closed channel-9 is not offered
        const picker = within(form("close-channel")).getByLabelText("Channel: pick");
        await screen.findByRole("option", {name: "channel-0 (channel-141 on the other chain)"});
        expect(within(picker).queryByRole("option", {name: /channel-9/})).toBeNull();
        await user.selectOptions(picker, "channel-0");
        await user.click(within(form("close-channel")).getByRole("button", {name: "Review"}));

        const review = within(form("close-channel")).getByTestId("guardian-review");
        expect(within(review).getByTestId("guardian-review-sentence")).toHaveTextContent("Emergency: close transfers on channel-0");
        expect(JSON.parse(within(review).getByTestId("guardian-review-json").textContent ?? "")).toEqual({
            "@type": "/bze.guardian.v1.MsgCloseChannel", signer: GUARDIAN, channel_id: "channel-0",
        });
        expect(within(review).getByText(/Undoing this needs a governance vote/)).toBeInTheDocument();

        await user.click(within(review).getByRole("button", {name: "Simulate and sign"}));
        expect(txMock).toHaveBeenCalledWith(
            [{typeUrl: "/bze.guardian.v1.MsgCloseChannel", value: {signer: GUARDIAN, channelId: "channel-0"}}],
            expect.objectContaining({useDirectSign: true, abortOnSimulationError: true, toasts: false}),
        );
        expect(await within(review).findByText("Done. The chain accepted it.")).toBeInTheDocument();
    });

    it("shows the simulation's refusal and signs nothing", async () => {
        txMock.mockImplementation(async (...args) => {
            args[1].onFailure("This channel does not exist.", {stage: "prepare", rawLog: "channel not found: transfer/channel-77"});
            return false;
        });
        const user = userEvent.setup();
        renderPage({status: "ok", guardian: GUARDIAN});
        await screen.findByText("The connected wallet is the guardian.");

        await user.type(within(form("close-channel")).getByLabelText("Channel: or type it"), "channel-77");
        await user.click(within(form("close-channel")).getByRole("button", {name: "Review"}));
        await user.click(within(form("close-channel")).getByRole("button", {name: "Simulate and sign"}));

        expect(await screen.findByText("The chain would refuse this: nothing was signed.")).toBeInTheDocument();
        expect(screen.getByText("channel not found: transfer/channel-77")).toBeInTheDocument();
    });

    it("refuses a raise of a rate limit before the review", async () => {
        const user = userEvent.setup();
        renderPage({status: "ok", guardian: GUARDIAN});
        await screen.findByText("The connected wallet is the guardian.");

        const f = form("tighten-rate-limit");
        await screen.findByRole("option", {name: /on channel-0: 10% out \/ 5% in/});
        await user.selectOptions(within(f).getByLabelText("Rate limit: pick"), "channel-0|ubze");
        expect(within(f).getByTestId("tighten-current")).toHaveTextContent("Now: 10% out / 5% in per 24 h");
        await user.type(within(f).getByLabelText("New outgoing percent"), "11");
        await user.type(within(f).getByLabelText("New incoming percent"), "0");
        await user.click(within(f).getByRole("button", {name: "Review"}));

        expect(within(f).getByRole("alert")).toHaveTextContent("Outgoing can only go down: it is 10% now.");
        expect(within(f).queryByTestId("guardian-review")).toBeNull();
    });

    it("asks for the chain id before the halt can be reviewed", async () => {
        const user = userEvent.setup();
        renderPage({status: "ok", guardian: GUARDIAN});
        await screen.findByText("The connected wallet is the guardian.");

        const f = form("halt-chain");
        await user.type(within(f).getByLabelText("Halt reason"), "exploit");
        expect(within(f).getByRole("button", {name: "Review the halt"})).toBeDisabled();
        await user.type(within(f).getByLabelText("Chain id confirmation"), "beezee-1");
        await user.click(within(f).getByRole("button", {name: "Review the halt"}));
        expect(within(f).getByTestId("guardian-review-sentence")).toHaveTextContent("Emergency: stop the chain at the next block");
        expect(within(f).getByText(/cannot be undone by any message/)).toBeInTheDocument();
    });

    it("reports a halt whose node went away after the broadcast as sent, not refused", async () => {
        txMock.mockImplementation(async (...args) => {
            args[1].onBroadcast("HALTHASH");
            args[1].onFailure("fetch failed", {stage: "chain", txHash: "HALTHASH", rawLog: "fetch failed"});
            return false;
        });
        const user = userEvent.setup();
        renderPage({status: "ok", guardian: GUARDIAN});
        await screen.findByText("The connected wallet is the guardian.");

        const f = form("halt-chain");
        await user.type(within(f).getByLabelText("Halt reason"), "exploit");
        await user.type(within(f).getByLabelText("Chain id confirmation"), "beezee-1");
        await user.click(within(f).getByRole("button", {name: "Review the halt"}));
        await user.click(within(f).getByRole("button", {name: "Simulate and sign"}));

        expect(await within(f).findByText("Sent. The chain is expected to stop at the next block.")).toBeInTheDocument();
        expect(within(f).queryByText("The chain refused it.")).toBeNull();
    });
});
