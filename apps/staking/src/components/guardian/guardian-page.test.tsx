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
        useGasPrice: () => 0.01,
        getChainId: () => "beezee-1",
        getChainNativeAssetDenom: () => "ubze",
    };
});

import {GuardianPage} from "./guardian-page";

const GUARDIAN = "bze1guardian";
const STATE: GuardianState = {blockedDenoms: [], closedChannels: ["channel-9"], automationPaused: false, disabledMessages: [], haltedDenoms: []};

const deps = (params: GuardianParamsResult, loadParams?: GuardianDeps["loadParams"]): GuardianDeps => ({
    loadParams: loadParams ?? vi.fn(async () => params),
    loadState: vi.fn(async () => STATE),
    loadRateLimits: vi.fn(async () => [{denom: "ubze", channelId: "channel-0", maxPercentSend: "10", maxPercentRecv: "5", durationHours: "24"}]),
    loadOpenChannels: vi.fn(async () => [{channelId: "channel-0", counterpartyChannelId: "channel-141"}, {channelId: "channel-9", counterpartyChannelId: "channel-1"}]),
});

function renderPage(params: GuardianParamsResult, address: string | undefined = GUARDIAN, loadParams?: GuardianDeps["loadParams"]) {
    useChainMock.mockReturnValue({address});
    return render(
        <ChakraProvider value={defaultSystem}>
            <GuardianPage deps={deps(params, loadParams)} />
        </ChakraProvider>,
    );
}

/** Renders the page for the guardian and waits until the reads are in. */
async function renderForGuardian() {
    const user = userEvent.setup();
    renderPage({status: "ok", guardian: GUARDIAN});
    await screen.findByText("The connected wallet is the guardian.");
    await screen.findByRole("option", {name: /on channel-0: 10% out \/ 5% in/});
    return user;
}

/** Signs the review open in a form and returns the messages handed to the tx hook. */
async function signIn(user: ReturnType<typeof userEvent.setup>, f: HTMLElement) {
    await user.click(within(f).getByRole("button", {name: "Simulate and sign"}));
    return txMock.mock.calls.at(-1)?.[0];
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

    it("locks the forms when governance set no guardian", async () => {
        renderPage({status: "ok", guardian: ""});

        expect(await screen.findByText("No guardian is set.")).toBeInTheDocument();
        expect(within(form("close-channel")).getByRole("button", {name: "Review"})).toBeDisabled();
        expect(within(form("halt-chain")).getByLabelText("Halt reason")).toBeDisabled();
    });

    it("reads the guardian again on request, so a newly set guardian is unlocked without a reload", async () => {
        const loadParams = vi.fn<GuardianDeps["loadParams"]>()
            .mockResolvedValueOnce({status: "ok", guardian: "bze1oldguardian"})
            .mockResolvedValue({status: "ok", guardian: GUARDIAN});
        const user = userEvent.setup();
        renderPage({status: "loading"}, GUARDIAN, loadParams);

        expect(await screen.findByText("This wallet is not the guardian.")).toBeInTheDocument();
        expect(within(form("block-denom")).getByRole("button", {name: "Review"})).toBeDisabled();

        await user.click(screen.getByRole("button", {name: "Read the guardian again"}));

        expect(await screen.findByText("The connected wallet is the guardian.")).toBeInTheDocument();
        expect(within(form("block-denom")).getByRole("button", {name: "Review"})).toBeEnabled();
        expect(loadParams).toHaveBeenCalledTimes(2);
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

        // channel-9 looks closed: still offered (the state may be stale), but marked
        const picker = within(form("close-channel")).getByLabelText("Channel: pick");
        await screen.findByRole("option", {name: "channel-0 (channel-141 on the other chain)"});
        expect(within(picker).getByRole("option", {name: "channel-9 (channel-1 on the other chain), closed now?"})).toBeInTheDocument();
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
            args[1].onFailure("This channel does not exist.", {stage: "prepare", rawLog: "ABCI query failed (code 5): channel not found: transfer/channel-77"});
            return false;
        });
        const user = userEvent.setup();
        renderPage({status: "ok", guardian: GUARDIAN});
        await screen.findByText("The connected wallet is the guardian.");

        await user.type(within(form("close-channel")).getByLabelText("Channel: or type it"), "channel-77");
        await user.click(within(form("close-channel")).getByRole("button", {name: "Review"}));
        await user.click(within(form("close-channel")).getByRole("button", {name: "Simulate and sign"}));

        expect(await screen.findByText("The chain refuses this: nothing was signed.")).toBeInTheDocument();
        expect(screen.getByText("ABCI query failed (code 5): channel not found: transfer/channel-77")).toBeInTheDocument();
        // a real refusal offers no way around the simulation
        expect(screen.queryByRole("button", {name: /Sign anyway/})).toBeNull();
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
        expect(within(f).queryByText(/The chain refused it/)).toBeNull();
        // the halt is on its way: this review can never send a second one
        expect(within(f).queryByRole("button", {name: /Simulate and sign/})).toBeNull();
        expect(within(f).queryByRole("button", {name: /Sign anyway/})).toBeNull();
        expect(txMock).toHaveBeenCalledTimes(1);
    });

    it("offers a fixed-gas signature when no node could run the simulation", async () => {
        txMock.mockImplementationOnce(async (...args) => {
            args[1].onFailure("Request failed: fetch failed", {stage: "prepare", rawLog: "Request failed: fetch failed"});
            return false;
        }).mockResolvedValueOnce(true);
        const user = await renderForGuardian();
        const f = form("pause-automation");

        await user.click(within(f).getByRole("button", {name: "Review the pause"}));
        await user.click(within(f).getByRole("button", {name: "Simulate and sign"}));
        expect(await within(f).findByText("Couldn't reach a node to check this. Nothing was signed.")).toBeInTheDocument();

        await user.click(within(f).getByRole("button", {name: "Sign anyway with a fixed gas limit (400000 gas)"}));
        const [msgs, options] = txMock.mock.calls[1];
        expect(msgs).toEqual([{typeUrl: "/bze.guardian.v1.MsgPauseAutomation", value: {signer: GUARDIAN}}]);
        expect(options).toMatchObject({useDirectSign: true, fee: {amount: [{denom: "ubze", amount: "4000"}], gas: "400000"}});
        expect(options.abortOnSimulationError).toBeUndefined();
        expect(await within(f).findByText("Done. The chain accepted it.")).toBeInTheDocument();
    });

    it("labels a signed transaction the node refused before it got a hash as not sent, not as unsigned", async () => {
        txMock.mockImplementation(async (...args) => {
            args[1].onFailure("insufficient fee", {stage: "sign", rawLog: "Broadcast failed: insufficient fee"});
            return false;
        });
        const user = await renderForGuardian();
        const f = form("pause-automation");

        await user.click(within(f).getByRole("button", {name: "Review the pause"}));
        await user.click(within(f).getByRole("button", {name: "Simulate and sign"}));

        expect(await within(f).findByText("Not sent: the wallet or the node stopped it.")).toBeInTheDocument();
        expect(within(f).queryByText(/did not sign/)).toBeNull();
        expect(within(f).getByRole("button", {name: "Simulate and sign again"})).toBeEnabled();
    });

    it("only warns about a channel the (possibly stale) state calls closed, and still lets it be signed", async () => {
        txMock.mockResolvedValue(true);
        const user = await renderForGuardian();
        const f = form("close-channel");

        await user.type(within(f).getByLabelText("Channel: or type it"), "channel-9");
        await user.click(within(f).getByRole("button", {name: "Review"}));

        expect(within(f).getByTestId("guardian-review-warning")).toHaveTextContent("channel-9 looks closed already");
        expect(await signIn(user, f)).toEqual([{typeUrl: "/bze.guardian.v1.MsgCloseChannel", value: {signer: GUARDIAN, channelId: "channel-9"}}]);
    });

    it("drops the review when the form's inputs change", async () => {
        const user = await renderForGuardian();
        const f = form("halt-chain");

        await user.type(within(f).getByLabelText("Halt reason"), "exploit");
        await user.type(within(f).getByLabelText("Chain id confirmation"), "beezee-1");
        await user.click(within(f).getByRole("button", {name: "Review the halt"}));
        expect(within(f).getByTestId("guardian-review")).toBeInTheDocument();

        await user.type(within(f).getByLabelText("Halt reason"), " and more");
        expect(within(f).queryByTestId("guardian-review")).toBeNull();
    });
});

describe("GuardianPage forms build the exact message", () => {
    beforeEach(() => {
        txMock.mockResolvedValue(true);
    });

    it("blocks the picked token", async () => {
        const user = await renderForGuardian();
        const f = form("block-denom");

        await user.selectOptions(within(f).getByLabelText("Token: pick"), "ibc/USDC");
        await user.click(within(f).getByRole("button", {name: "Review"}));

        expect(await signIn(user, f)).toEqual([{typeUrl: "/bze.guardian.v1.MsgBlockDenom", value: {signer: GUARDIAN, denom: "ibc/USDC"}}]);
    });

    it("halts the picked tokens plus the typed ones, in that order", async () => {
        const user = await renderForGuardian();
        const f = form("halt-trading");

        expect(within(f).queryByRole("checkbox", {name: /BZE/})).toBeNull();
        await user.click(within(f).getByRole("checkbox", {name: "USDC (ibc/USDC)"}));
        await user.type(within(f).getByLabelText("Tokens: or type them"), "factory/bze1abc/utoken, uother");
        await user.click(within(f).getByRole("button", {name: "Review"}));

        expect(await signIn(user, f)).toEqual([{
            typeUrl: "/bze.guardian.v1.MsgHaltTradingDenoms",
            value: {signer: GUARDIAN, denoms: ["ibc/USDC", "factory/bze1abc/utoken", "uother"]},
        }]);
    });

    it("pauses the automation", async () => {
        const user = await renderForGuardian();
        const f = form("pause-automation");

        await user.click(within(f).getByRole("button", {name: "Review the pause"}));

        expect(await signIn(user, f)).toEqual([{typeUrl: "/bze.guardian.v1.MsgPauseAutomation", value: {signer: GUARDIAN}}]);
    });

    it("disables the picked message types plus the typed ones, and never offers a protected one", async () => {
        const user = await renderForGuardian();
        const f = form("disable-messages");

        expect(within(f).queryByRole("checkbox", {name: "/cosmos.gov.v1.MsgVote"})).toBeNull();
        expect(within(f).queryByRole("checkbox", {name: "/bze.dao.MsgVote"})).toBeNull();
        await user.click(within(f).getByRole("checkbox", {name: "/bze.tradebin.MsgMultiSwap"}));
        await user.type(within(f).getByLabelText("Message types: or type them"), "/bze.custom.MsgThing");
        await user.click(within(f).getByRole("button", {name: "Review"}));

        expect(await signIn(user, f)).toEqual([{
            typeUrl: "/bze.guardian.v1.MsgDisableMessages",
            value: {signer: GUARDIAN, msgTypeUrls: ["/bze.tradebin.MsgMultiSwap", "/bze.custom.MsgThing"]},
        }]);
    });

    it("tightens the picked rate limit, a 0 % quota included", async () => {
        const user = await renderForGuardian();
        const f = form("tighten-rate-limit");

        await user.selectOptions(within(f).getByLabelText("Rate limit: pick"), "channel-0|ubze");
        await user.type(within(f).getByLabelText("New outgoing percent"), "0");
        await user.type(within(f).getByLabelText("New incoming percent"), "5");
        await user.click(within(f).getByRole("button", {name: "Review"}));

        expect(await signIn(user, f)).toEqual([{
            typeUrl: "/bze.guardian.v1.MsgTightenRateLimit",
            value: {signer: GUARDIAN, denom: "ubze", channelId: "channel-0", maxPercentSend: "0", maxPercentRecv: "5"},
        }]);
        expect(JSON.parse(within(f).getByTestId("guardian-review-json").textContent ?? "")).toMatchObject({max_percent_send: "0", max_percent_recv: "5"});
    });
});
