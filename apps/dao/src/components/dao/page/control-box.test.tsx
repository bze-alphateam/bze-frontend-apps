import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen, within} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import BigNumber from "bignumber.js";
import type {Dao, DaoControllerResponse} from "@bze/bze-ui-kit";

vi.mock("@bze/bze-ui-kit", async (importActual) => ({
    ...(await importActual<typeof import("@bze/bze-ui-kit")>()),
    useToast: () => ({toast: {error: vi.fn()}}),
    useAssets: () => ({
        getAsset: (denom: string) => (denom === "ubze" ? {denom, decimals: 6} : undefined),
        denomTicker: (denom: string) => (denom === "ubze" ? "BZE" : denom),
    }),
    useAssetsValue: () => ({denomUsdValue: () => new BigNumber(0)}),
}));

import {DAO_ADDRESS, OTHER, OTHER_DAO_ADDRESS, THIRD} from "@/test/composer-fixtures";
import {pageDao, pageView} from "@/test/dao-page-fixtures";
import type {SubDaoDeps} from "@/lib/dao-subdaos";
import type {ScanDao, ScanDaoDetail, ScanDaoList} from "@/lib/dao-types";
import type {DaoView} from "@/lib/dao-view-loader";
import {ControlBox} from "./control-box";

const subDao = (id: number, over: Partial<Dao> = {}): Dao => pageDao({id: String(id), address: `bze1sub${id}`, admin: DAO_ADDRESS, name: `Sub ${id}`, ...over});

const scanItem = (d: Dao, open: number | undefined): ScanDao => ({
    id: Number(d.id), name: d.name, type: "static_list", address: d.address, admin: d.admin, self_governed: false, created_time: null, proposals_open: open as number,
});

/** The chain lists `subs`; Scan's `admin=` list answers each one's open count (`open`), or `scan` decides. */
function subDeps(subs: Dao[], open: (id: string) => number | undefined = (id) => Number(id) % 3, scan?: SubDaoDeps["scan"]["listDaos"]): SubDaoDeps {
    return {
        chain: {getDaosByAdmin: vi.fn(async () => ({items: subs, nextKey: null}))},
        scan: {listDaos: vi.fn(scan ?? (async () => ({items: subs.map((d) => scanItem(d, open(d.id))), next_cursor: null, supported: true, total: null})))},
    };
}

const walk = (controller: string, end_reason: DaoControllerResponse["end_reason"], path: string[]): DaoView["controller"] => ({ok: true, value: {controller, end_reason, path}});

function renderBox({view = pageView(), wallet = null as string | null, detail = null as Partial<ScanDaoDetail> | null, subs = [] as Dao[], deps}: {view?: DaoView; wallet?: string | null; detail?: Partial<ScanDaoDetail> | null; subs?: Dao[]; deps?: SubDaoDeps} = {}) {
    return render(
        <ChakraProvider value={defaultSystem}>
            <ControlBox view={view} wallet={wallet} detail={detail as ScanDaoDetail | null} nameOf={() => undefined} subDaoDeps={deps ?? subDeps(subs)} />
        </ChakraProvider>,
    );
}

const admin = () => screen.getByTestId("control-admin");

describe("Admin", () => {
    it("no admin: 'Nobody' with the check, and neither a card title nor prose", () => {
        renderBox();
        expect(admin()).toHaveAttribute("data-kind", "none");
        expect(admin()).toHaveTextContent(/^AdminNobody$/);
        expect(within(admin()).getByTestId("control-check")).toHaveAttribute("aria-hidden", "true");
        expect(screen.queryByTestId("control-external")).toBeNull();
        expect(screen.queryByRole("heading")).toBeNull();
        expect(screen.getByRole("region", {name: "Control"})).toBe(screen.getByTestId("control-panel"));
        expect(screen.getByTestId("control-panel")).not.toHaveTextContent(/Who controls it|passed proposal/);
    });

    it("an account: its address and one short tag that it needs no vote, without the check", () => {
        const dao = pageDao({admin: THIRD});
        renderBox({view: pageView(dao, {controller: walk(THIRD, "ACCOUNT", [DAO_ADDRESS])}), wallet: OTHER});
        expect(admin()).toHaveAttribute("data-kind", "account");
        expect(screen.queryByTestId("control-check")).toBeNull();
        const tag = within(admin()).getByTestId("control-external");
        expect(tag).toHaveTextContent(/^Can act without a vote$/);
        expect(tag).toHaveAttribute("data-tone", "amber");
        expect(tag).toHaveAttribute("title", "This account can run any action as the DAO, including spending its treasury.");
        expect(within(admin()).getByTestId("control-headline")).toHaveTextContent(THIRD.slice(0, 6));
    });

    it("an account: its short address with the whole one in the title, a copy button and the Explorer link", () => {
        const dao = pageDao({admin: THIRD});
        renderBox({view: pageView(dao, {controller: walk(THIRD, "ACCOUNT", [DAO_ADDRESS])}), wallet: OTHER});
        const headline = within(admin()).getByTestId("control-headline");
        expect(headline).toHaveTextContent(`${THIRD.slice(0, 6)}…${THIRD.slice(-5)}`);
        expect(headline).toHaveAttribute("title", THIRD);
        expect(within(admin()).getByRole("button", {name: `Copy address ${THIRD}`})).toBeInTheDocument();
        const explorer = within(admin()).getByRole("link", {name: "Explorer"});
        expect(explorer).toHaveAttribute("href", expect.stringContaining(`/accounts/${THIRD}`));
        expect(explorer).toHaveAttribute("data-app", "explorer");
    });

    it("the connected wallet is the admin: 'You', the short address and the same tag, no check", () => {
        const dao = pageDao({admin: THIRD});
        renderBox({view: pageView(dao, {controller: walk(THIRD, "ACCOUNT", [DAO_ADDRESS])}), wallet: THIRD});
        expect(admin()).toHaveAttribute("data-kind", "you");
        expect(admin()).toHaveTextContent(`AdminYou ${THIRD.slice(0, 6)}…${THIRD.slice(-5)}`);
        expect(within(admin()).getByTestId("control-external")).toHaveTextContent("Can act without a vote");
        expect(screen.queryByTestId("control-check")).toBeNull();
    });

    it("the connected wallet is the admin while the chain cannot be asked: a wallet is an account, so the tag shows", () => {
        const dao = pageDao({admin: THIRD});
        renderBox({view: pageView(dao, {controller: {ok: false}, unresolved: new Set([THIRD])}), wallet: THIRD});
        expect(admin()).toHaveAttribute("data-kind", "you");
        expect(within(admin()).getByTestId("control-external")).toBeInTheDocument();
    });

    it("another DAO: its name links to it, marked as the parent DAO, no check and no DAO number", () => {
        const dao = pageDao({admin: OTHER_DAO_ADDRESS});
        const knownDaos = new Map([[DAO_ADDRESS, {id: "4", name: "Founders"}], [OTHER_DAO_ADDRESS, {id: "9", name: "Hive Council"}]]);
        renderBox({view: pageView(dao, {knownDaos, controller: walk(OTHER_DAO_ADDRESS, "SELF_OWNED", [DAO_ADDRESS, OTHER_DAO_ADDRESS])})});
        expect(admin()).toHaveAttribute("data-kind", "dao");
        expect(within(admin()).getByTestId("control-headline")).toHaveAttribute("href", "/dao/9");
        expect(within(admin()).getByTestId("control-headline")).toHaveTextContent("Hive Council");
        expect(admin()).toHaveTextContent(/^AdminHive CouncilParent DAO$/);
        expect(screen.queryByTestId("control-check")).toBeNull();
        expect(admin()).not.toHaveTextContent(/#9|DAO #/);
        expect(screen.queryByTestId("control-chain")).toBeNull();
        // it is run by its voters
        expect(screen.queryByTestId("control-external")).toBeNull();
    });

    it("a parent DAO run by an account: the whole chain is shown, ending at that account", () => {
        const dao = pageDao({admin: OTHER_DAO_ADDRESS});
        const knownDaos = new Map([[DAO_ADDRESS, {id: "4", name: "Founders"}], [OTHER_DAO_ADDRESS, {id: "9", name: "Hive Council"}]]);
        renderBox({view: pageView(dao, {knownDaos, controller: walk(THIRD, "ACCOUNT", [DAO_ADDRESS, OTHER_DAO_ADDRESS])})});
        const chain = screen.getByTestId("control-chain");
        expect(chain).toHaveTextContent("Founders");
        expect(chain).toHaveTextContent("Hive Council");
        expect(chain).toHaveTextContent(`${THIRD.slice(0, 6)}…${THIRD.slice(-5)}`);
        // one tag, beside that account
        expect(screen.getAllByTestId("control-external")).toHaveLength(1);
        expect(chain.lastElementChild).toContainElement(screen.getByTestId("control-external"));
    });

    it("the chain cannot tell what the admin is, but Scan's label says it is a DAO: shown by Scan's name", () => {
        const dao = pageDao({admin: OTHER_DAO_ADDRESS});
        renderBox({
            view: pageView(dao, {controller: {ok: false}, unresolved: new Set([OTHER_DAO_ADDRESS])}),
            detail: {admin_label: {name: "Hive Council", kind: "dao"}},
        });
        expect(admin()).toHaveAttribute("data-kind", "dao");
        expect(admin()).toHaveTextContent("Hive Council");
    });

    it("unknown, and Scan does not say either: neither called an account nor a DAO", () => {
        const dao = pageDao({admin: OTHER_DAO_ADDRESS});
        renderBox({view: pageView(dao, {controller: {ok: false}, unresolved: new Set([OTHER_DAO_ADDRESS])})});
        expect(admin()).toHaveAttribute("data-kind", "unknown");
        expect(admin()).toHaveTextContent("It could not be checked right now whether this is an account or a DAO.");
        expect(screen.queryByTestId("control-external")).toBeNull();
        expect(screen.queryByTestId("control-check")).toBeNull();
    });

    it("a pending nomination is said under the admin", () => {
        const dao = pageDao({admin: THIRD, pending_admin: OTHER});
        renderBox({view: pageView(dao, {controller: walk(THIRD, "ACCOUNT", [DAO_ADDRESS])})});
        expect(screen.getByTestId("control-pending")).toHaveTextContent(/is nominated as the new admin\.$/);
    });

    it("a self-owned DAO that nominated another DAO: Nobody, then an amber Pending box waiting for its voters", () => {
        const dao = pageDao({pending_admin: OTHER_DAO_ADDRESS});
        const knownDaos = new Map([[dao.address, {id: dao.id, name: dao.name}], [OTHER_DAO_ADDRESS, {id: "3", name: "Hive Council"}]]);
        renderBox({view: pageView(dao, {knownDaos})});
        expect(admin()).toHaveAttribute("data-kind", "none");
        expect(screen.getByTestId("control-headline")).toHaveTextContent("Nobody");
        const pending = screen.getByTestId("control-pending");
        expect(pending).toHaveTextContent("Nominated Hive Council");
        expect(screen.getByTestId("control-pending-pill")).toHaveTextContent("Pending");
        expect(pending).toHaveTextContent("Waiting for Hive Council to accept: its voters need to pass a proposal.");
        expect(screen.getByTestId("control-pending-dao")).toHaveAttribute("href", "/dao/3");
    });
});

describe("Voters", () => {
    const voters = () => screen.getByTestId("control-voters");
    const stakeDao = (sources: DaoView["sources"]) => pageView(pageDao({type: "DAO_TYPE_STAKE", members: [], electorate: {sr_ids: ["000000000017"], dr_denom: ""}}), {sources});
    const source = (id: string, stakingDenom: string) => ({kind: "sr" as const, id, stakingDenom, lockDays: 7, staked: "1", own: "0"});

    it("a member list: only the member count", () => {
        const {unmount} = renderBox();
        expect(voters()).toHaveTextContent(/^Voters2 members$/);
        unmount();
        renderBox({view: pageView(pageDao({members: [OTHER]}))});
        expect(voters()).toHaveTextContent(/^Voters1 member$/);
    });

    it("stakers: only the staked tokens, each named once", () => {
        const {unmount} = renderBox({view: stakeDao({ok: true, value: [source("17", "ubze"), source("18", "ubze")]})});
        expect(voters()).toHaveTextContent(/^VotersBZE Stakers$/);
        unmount();
        renderBox({view: stakeDao({ok: true, value: [source("17", "ubze"), source("18", "uhoney")]})});
        expect(voters()).toHaveTextContent(/^VotersBZE, uhoney Stakers$/);
    });

    it("sources that could not be read: Stakers", () => {
        renderBox({view: stakeDao({ok: false})});
        expect(voters()).toHaveTextContent(/^VotersStakers$/);
    });
});

describe("the SubDAOs", () => {
    it("none: no SubDAOs section", async () => {
        const deps = subDeps([pageDao()]);
        renderBox({deps});
        await vi.waitFor(() => expect(deps.chain.getDaosByAdmin).toHaveBeenCalledWith(DAO_ADDRESS, null));
        expect(screen.queryByTestId("subdaos")).toBeNull();
    });

    it("three: each with its name as a link, who governs it and its open count from one Scan list", async () => {
        const deps = subDeps([subDao(1, {type: "DAO_TYPE_STAKE"}), subDao(3), subDao(5)]);
        renderBox({deps});
        const section = await screen.findByTestId("subdaos");
        expect(section).toHaveTextContent("SubDAOs · 3");
        await within(section).findAllByTestId("subdao-open");
        expect(deps.scan.listDaos).toHaveBeenCalledTimes(1);
        expect(deps.scan.listDaos).toHaveBeenCalledWith({admin: DAO_ADDRESS, cursor: null, limit: 50});
        const rows = within(section).getAllByTestId("subdao-row");
        expect(rows).toHaveLength(3);
        expect(rows[0]).toHaveAttribute("href", "/dao/1");
        expect(rows[0]).toHaveTextContent("Sub 1");
        expect(rows[0]).toHaveTextContent("Governed by stakers");
        expect(rows[0]).toHaveTextContent("1 voting");
        expect(rows[1]).toHaveTextContent("Governed by a member list");
        expect(rows[1]).toHaveTextContent("Nothing to vote on");
        expect(screen.queryByTestId("subdaos-all")).toBeNull();
    });

    it("eight: five rows, then 'Show all 8' expands the list", async () => {
        renderBox({subs: Array.from({length: 8}, (_, i) => subDao(i + 1))});
        const section = await screen.findByTestId("subdaos");
        expect(within(section).getAllByTestId("subdao-row")).toHaveLength(5);
        fireEvent.click(screen.getByTestId("subdaos-all"));
        expect(within(section).getAllByTestId("subdao-row")).toHaveLength(8);
        expect(screen.queryByTestId("subdaos-all")).toBeNull();
    });

    it("none: Scan is not asked", async () => {
        const deps = subDeps([]);
        renderBox({deps});
        await vi.waitFor(() => expect(deps.chain.getDaosByAdmin).toHaveBeenCalled());
        expect(deps.scan.listDaos).not.toHaveBeenCalled();
    });

    it("the rows show without waiting for Scan, and the counts fill in when it answers", async () => {
        let answer: (list: ScanDaoList) => void = () => undefined;
        const subs = [subDao(1), subDao(2)];
        const deps = subDeps(subs, () => 2, () => new Promise<ScanDaoList>((resolve) => { answer = resolve; }));
        renderBox({deps});
        const section = await screen.findByTestId("subdaos");
        expect(within(section).getAllByTestId("subdao-row")).toHaveLength(2);
        expect(within(section).queryByTestId("subdao-open")).toBeNull();
        // Scan is asked after the chain answers: resolve it only once it holds the request
        await vi.waitFor(() => expect(deps.scan.listDaos).toHaveBeenCalled());
        answer({items: subs.map((d) => scanItem(d, 2)), next_cursor: null, supported: true, total: null});
        expect(await within(section).findAllByTestId("subdao-open")).toHaveLength(2);
    });

    it("Scan down: the rows stay, without counts", async () => {
        const deps = subDeps([subDao(1), subDao(2)], () => 1, async () => { throw new Error("down"); });
        renderBox({deps});
        const section = await screen.findByTestId("subdaos");
        await vi.waitFor(() => expect(deps.scan.listDaos).toHaveBeenCalled());
        expect(within(section).getAllByTestId("subdao-row")).toHaveLength(2);
        expect(within(section).queryByTestId("subdao-open")).toBeNull();
        expect(screen.queryByTestId("subdaos-error")).toBeNull();
    });

    it("Scan without counts (or missing a DAO): the count of that row is left out", async () => {
        renderBox({deps: subDeps([subDao(1), subDao(2)], (id) => (id === "1" ? 3 : undefined))});
        const section = await screen.findByTestId("subdaos");
        expect(await within(section).findByTestId("subdao-open")).toHaveTextContent("3 voting");
        expect(within(section).getAllByTestId("subdao-open")).toHaveLength(1);
    });

    it("the chain failing: an error line, and Retry reads it again", async () => {
        const getDaosByAdmin = vi.fn()
            .mockRejectedValueOnce(new Error("rest"))
            .mockResolvedValueOnce({items: [subDao(1)], nextKey: null});
        const deps: SubDaoDeps = {chain: {getDaosByAdmin}, scan: {listDaos: vi.fn(async () => ({items: [], next_cursor: null, supported: true, total: null}))}};
        renderBox({deps});
        const error = await screen.findByTestId("subdaos-error");
        expect(error).toHaveTextContent("could not be read");
        fireEvent.click(within(error).getByRole("button", {name: "Retry"}));
        expect(await screen.findByTestId("subdaos")).toHaveTextContent("Sub 1");
        expect(getDaosByAdmin).toHaveBeenCalledTimes(2);
        expect(screen.queryByTestId("subdaos-error")).toBeNull();
    });
});

it("the governance rules are not in this card", () => {
    renderBox();
    expect(screen.queryByTestId("rules-toggle")).toBeNull();
});
