import {useState} from "react";
import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {ChakraProvider, defaultSystem} from "@chakra-ui/react";
import {customEntry, type ActionContext, type ActionFields} from "@bze/bze-ui-kit";
import {ctxWith, DAO, DAO_ADDRESS, OTHER} from "@/test/composer-fixtures";
import {ACTION_FORMS} from "./action-forms";

const CustomForm = ACTION_FORMS.custom;

const Harness = ({ctx, initial, onFields}: {ctx: ActionContext; initial: ActionFields; onFields: (f: ActionFields) => void}) => {
    const [fields, setFields] = useState(initial);
    const error = fields.json ? customEntry.validate(fields, ctx) : undefined;
    return (
        <ChakraProvider value={defaultSystem}>
            <CustomForm fields={fields} onChange={(next) => { setFields(next); onFields(next); }} ctx={ctx} error={error} renderActions={() => null} />
        </ChakraProvider>
    );
};

const renderForm = (initial: ActionFields = {json: ""}, over: Partial<ActionContext> = {}) => {
    const onFields = vi.fn();
    render(<Harness ctx={ctxWith(over)} initial={initial} onFields={onFields} />);
    return {last: () => onFields.mock.lastCall?.[0] as ActionFields};
};

const builder = () => screen.getByTestId("message-builder");
const open = () => fireEvent.click(screen.getByTestId("custom-build"));
const choose = (query: string, typeUrl: string) => {
    fireEvent.change(within(builder()).getByTestId("builder-search"), {target: {value: query}});
    fireEvent.click(within(builder()).getByTestId(`builder-type-${typeUrl}`));
};
const type = (path: string, value: string) => fireEvent.change(within(builder()).getByTestId(`builder-input-${path}`), {target: {value}});
const use = () => fireEvent.click(within(builder()).getByTestId("builder-use"));
/** "Use", past the list of fields left at their default. */
const useAsShown = () => {
    use();
    expect(within(builder()).getByTestId("builder-defaults")).toBeInTheDocument();
    expect(within(builder()).getByTestId("builder-use")).toHaveTextContent("Use it as shown");
    use();
};

describe("the custom message's builder", () => {
    it("finds a type by its readable name or its type URL", () => {
        renderForm();
        open();
        fireEvent.change(within(builder()).getByTestId("builder-search"), {target: {value: "token factory change admin"}});
        expect(within(builder()).getByTestId("builder-type-/bze.tokenfactory.MsgChangeAdmin")).toHaveTextContent("Token factory: change admin");
        fireEvent.change(within(builder()).getByTestId("builder-search"), {target: {value: "MsgUpdateStakingReward"}});
        // plain buttons in a list, one per type
        expect(within(within(builder()).getByTestId("builder-types")).getAllByRole("button")).toHaveLength(1);
        expect(within(builder()).queryByRole("listbox")).toBeNull();
        fireEvent.change(within(builder()).getByTestId("builder-search"), {target: {value: "zzz nothing"}});
        expect(within(builder()).getByTestId("builder-no-match")).toBeInTheDocument();
    });

    it("draws one input per field, the signer locked to the DAO, and writes JSON the custom message accepts", () => {
        const {last} = renderForm();
        open();
        choose("change admin", "/bze.tokenfactory.MsgChangeAdmin");
        const creator = within(builder()).getByTestId("builder-input-creator");
        expect(creator).toHaveValue(DAO_ADDRESS);
        expect(creator).toHaveAttribute("readonly");
        expect(within(builder()).getByTestId("builder-field-newAdmin")).toHaveTextContent("newAdmin");
        type("denom", "factory/bze1x/ulmn");
        type("newAdmin", OTHER);
        use();
        expect(screen.queryByTestId("message-builder")).toBeNull();
        const fields = last();
        expect(JSON.parse(fields.json)).toEqual({"@type": "/bze.tokenfactory.MsgChangeAdmin", creator: DAO_ADDRESS, denom: "factory/bze1x/ulmn", newAdmin: OTHER});
        expect(customEntry.validate(fields, ctxWith())).toBeUndefined();
        expect(screen.getByTestId("custom-build-line")).toHaveTextContent("Built: Token factory: change admin.");
        expect(screen.getByTestId("custom-json")).toHaveValue(fields.json);
    });

    it("reopens with what was filled in, and starts over once the JSON was edited by hand", async () => {
        renderForm();
        open();
        choose("change admin", "/bze.tokenfactory.MsgChangeAdmin");
        type("denom", "factory/bze1x/ulmn");
        type("newAdmin", OTHER);
        use();
        fireEvent.click(screen.getByTestId("custom-build"));
        expect(within(builder()).getByTestId("builder-input-newAdmin")).toHaveValue(OTHER);
        fireEvent.click(within(builder()).getByTestId("message-builder-close"));
        // the dialog reports its close after the click, as the SubDAO dialog does
        await waitFor(() => expect(screen.queryByTestId("message-builder")).toBeNull());

        fireEvent.change(screen.getByTestId("custom-json"), {target: {value: "{}"}});
        expect(screen.getByTestId("custom-build")).toHaveTextContent("Build the message");
        open();
        expect(within(builder()).getByTestId("builder-search")).toBeInTheDocument();
    });

    it("a bank send: coins are rows, added and removed, and half a coin is refused", () => {
        const {last} = renderForm();
        open();
        choose("bank send tokens", "/cosmos.bank.v1beta1.MsgSend");
        expect(within(builder()).getByTestId("builder-input-from_address")).toHaveValue(DAO_ADDRESS);
        type("to_address", OTHER);
        fireEvent.click(within(builder()).getByTestId("builder-add-amount"));
        fireEvent.click(within(builder()).getByTestId("builder-add-amount"));
        type("amount[0].denom", "ubze");
        type("amount[0].amount", "2500000");
        expect(within(builder()).getByTestId("builder-coin-display-amount[0]")).toHaveTextContent("= 2.5 BZE");
        type("amount[1].denom", "uvdl");
        use();
        expect(within(builder()).getByTestId("builder-problem-amount[1].amount")).toHaveTextContent("Write the amount.");
        fireEvent.click(within(builder()).getByTestId("builder-remove-amount[1]"));
        use();
        expect(JSON.parse(last().json)).toEqual({"@type": "/cosmos.bank.v1beta1.MsgSend", from_address: DAO_ADDRESS, to_address: OTHER, amount: [{denom: "ubze", amount: "2500000"}]});
    });

    it("an enum is a list of its names and is written as the number", () => {
        const {last} = renderForm();
        open();
        choose("vote on a chain proposal", "/cosmos.gov.v1.MsgVote");
        expect(within(builder()).getByTestId("builder-input-voter")).toHaveValue(DAO_ADDRESS);
        type("proposal_id", "42");
        const option = within(builder()).getByTestId("builder-input-option");
        expect(within(option).getByRole("option", {name: "VOTE_OPTION_NO_WITH_VETO (4)"})).toBeInTheDocument();
        // the 0 value is named, as the chain reads it, and is what the select shows at first
        expect(option).toHaveValue("0");
        expect(within(option).getByRole("option", {name: "VOTE_OPTION_UNSPECIFIED (0)"})).toBeInTheDocument();
        expect(within(option).queryByRole("option", {name: /Not set/})).toBeNull();
        fireEvent.change(option, {target: {value: "1"}});
        useAsShown();
        expect(JSON.parse(last().json)).toEqual({"@type": "/cosmos.gov.v1.MsgVote", proposal_id: "42", voter: DAO_ADDRESS, option: 1});
    });

    it("keeps a 64-bit number exact and refuses one past its range", () => {
        const {last} = renderForm();
        open();
        choose("MsgVote", "/cosmos.gov.v1.MsgVote");
        type("proposal_id", "18446744073709551616");
        use();
        expect(within(builder()).getByTestId("builder-problem-proposal_id")).toHaveTextContent("18446744073709551615");
        type("proposal_id", "18446744073709551615");
        useAsShown();
        expect(JSON.parse(last().json).proposal_id).toBe("18446744073709551615");
    });

    it("says what it cannot fill, and can go on in raw JSON", () => {
        const {last} = renderForm();
        open();
        choose("grant allowance", "/cosmos.feegrant.v1beta1.MsgGrantAllowance");
        expect(within(builder()).getByTestId("builder-raw-only-allowance")).toHaveTextContent("go on in raw JSON");
        expect(within(builder()).getByTestId("builder-raw-only-allowance")).not.toHaveTextContent("Leave it out");
        type("grantee", OTHER);
        // the chain needs the allowance: the builder never sends the message without it
        use();
        expect(within(builder()).getByTestId("builder-problem-allowance")).toHaveTextContent("raw JSON");
        expect(last()).toBeUndefined();
        fireEvent.click(within(builder()).getByTestId("builder-to-raw"));
        expect(screen.queryByTestId("message-builder")).toBeNull();
        expect(JSON.parse(last().json)).toEqual({"@type": "/cosmos.feegrant.v1beta1.MsgGrantAllowance", granter: DAO_ADDRESS, grantee: OTHER});
        expect(last().builder).toBe("");
        expect(screen.getByTestId("custom-raw-missing")).toHaveTextContent('"allowance"');
    });

    it("hands a bad value over to raw JSON as typed, and names the field only raw JSON can write until it is there", () => {
        renderForm();
        open();
        choose("authz grant", "/cosmos.authz.v1beta1.MsgGrant");
        type("grantee", OTHER);
        type("grant.expiration", "tomorrow");
        fireEvent.click(within(builder()).getByTestId("builder-to-raw"));
        const json = screen.getByTestId("custom-json") as HTMLTextAreaElement;
        expect(JSON.parse(json.value).grant).toEqual({expiration: "tomorrow"});
        // the check refuses what was typed wrong: nothing is turned into a default
        expect(screen.getByTestId("action-error")).toBeInTheDocument();
        expect(screen.getByTestId("custom-raw-missing")).toHaveTextContent('"grant.authorization"');
        const withAuthorization = {...JSON.parse(json.value), grant: {expiration: "2027-01-31T12:00:00Z", authorization: {type: "cosmos-sdk/GenericAuthorization", value: {msg: "/cosmos.bank.v1beta1.MsgSend"}}}};
        fireEvent.change(json, {target: {value: JSON.stringify(withAuthorization)}});
        expect(screen.queryByTestId("custom-raw-missing")).toBeNull();
    });

    it("runs the custom message's own check and shows its refusal", () => {
        renderForm();
        open();
        choose("admin execute", "/bze.dao.MsgAdminExecute");
        type("dao_id", DAO.id);
        use();
        expect(within(builder()).getByTestId("builder-check-error")).toHaveTextContent("cannot run messages as itself");
    });

    it("a nested optional message is set and left out on demand; a packed message picks its type", () => {
        const {last} = renderForm();
        open();
        choose("authz exec", "/cosmos.authz.v1beta1.MsgExec");
        fireEvent.click(within(builder()).getByTestId("builder-add-msgs"));
        fireEvent.change(within(builder()).getByTestId("builder-any-type-msgs[0]"), {target: {value: "/bze.tokenfactory.MsgChangeAdmin"}});
        // a packed message is signed by its own signer, not locked to the DAO
        expect(within(builder()).getByTestId("builder-input-msgs[0].creator")).not.toHaveAttribute("readonly");
        type("msgs[0].creator", OTHER);
        type("msgs[0].newAdmin", DAO_ADDRESS);
        useAsShown();
        expect(JSON.parse(last().json).msgs).toEqual([{type: "bze/x/tokenfactory/MsgChangeAdmin", value: {creator: OTHER, newAdmin: DAO_ADDRESS}}]);
    });

    it("lists the fields left at their default before the message is used, and says a metadata update replaces them all", () => {
        const {last} = renderForm();
        open();
        choose("dao update metadata", "/bze.dao.MsgUpdateMetadata");
        type("name", "Hive");
        use();
        expect(last()).toBeUndefined();
        expect(within(builder()).getByText("This message replaces every field, the empty ones too")).toBeInTheDocument();
        const list = within(builder()).getByTestId("builder-defaults");
        expect(list).toHaveTextContent("dao_id: 0");
        expect(list).toHaveTextContent("description: empty text");
        expect(list).not.toHaveTextContent("name:");
        expect(list).not.toHaveTextContent("authority");
        // a change closes the notice: it is shown again for what is left
        type("dao_id", "9");
        expect(within(builder()).queryByTestId("builder-defaults")).toBeNull();
    });

    it("a message with nothing left at its default is used at once", () => {
        const {last} = renderForm();
        open();
        choose("change admin", "/bze.tokenfactory.MsgChangeAdmin");
        type("denom", "factory/bze1x/ulmn");
        type("newAdmin", OTHER);
        use();
        expect(last().json).toContain("newAdmin");
    });

    it("an empty message row is refused, not sent as an empty message", () => {
        renderForm();
        open();
        choose("send tokens to several", "/cosmos.bank.v1beta1.MsgMultiSend");
        fireEvent.click(within(builder()).getByTestId("builder-add-outputs"));
        use();
        expect(within(builder()).getByTestId("builder-problem-outputs[0]")).toHaveTextContent("Empty row: fill it in or remove it.");
    });

    it("names the unit of an amount written as plain text", () => {
        renderForm();
        open();
        choose("join staking", "/bze.rewards.MsgJoinStaking");
        expect(within(builder()).getByTestId("builder-unit-amount")).toHaveTextContent("in the token's smallest unit");
        expect(within(builder()).queryByTestId("builder-unit-reward_id")).toBeNull();
    });

    it("removing a middle row keeps each other row's values and its denom mode", () => {
        const known = [{denom: "ubze", ticker: "BZE", name: "BeeZee", type: "Native"}];
        renderForm({json: ""}, {knownCoins: known});
        open();
        choose("bank send tokens", "/cosmos.bank.v1beta1.MsgSend");
        for (let i = 0; i < 3; i++) fireEvent.click(within(builder()).getByTestId("builder-add-amount"));
        // rows 0 and 2 type their denom by hand, row 1 keeps the picker
        fireEvent.click(within(builder()).getByTestId("builder-coin-mode-amount[0]"));
        fireEvent.click(within(builder()).getByTestId("builder-coin-mode-amount[2]"));
        type("amount[0].denom", "ubze");
        type("amount[0].amount", "1");
        type("amount[1].amount", "2");
        type("amount[2].denom", "uvdl");
        type("amount[2].amount", "3");
        fireEvent.click(within(builder()).getByTestId("builder-remove-amount[1]"));
        expect(within(builder()).getByTestId("builder-input-amount[0].denom")).toHaveValue("ubze");
        expect(within(builder()).getByTestId("builder-input-amount[0].amount")).toHaveValue("1");
        expect(within(builder()).getByTestId("builder-input-amount[1].denom")).toHaveValue("uvdl");
        expect(within(builder()).getByTestId("builder-input-amount[1].amount")).toHaveValue("3");
        expect(within(builder()).queryByTestId("builder-input-amount[2].amount")).toBeNull();
    });

    it("gives every input its own id, rows and a coin's two inputs included", () => {
        renderForm();
        open();
        choose("bank send tokens", "/cosmos.bank.v1beta1.MsgSend");
        fireEvent.click(within(builder()).getByTestId("builder-add-amount"));
        fireEvent.click(within(builder()).getByTestId("builder-add-amount"));
        const ids = Array.from(builder().querySelectorAll("input, select, textarea")).map((el) => el.id).filter(Boolean);
        expect(ids.length).toBeGreaterThan(0);
        expect(new Set(ids).size).toBe(ids.length);
        expect(within(builder()).getByRole("group", {name: /amount/})).toBeInTheDocument();
    });

    it("the raw JSON line names the rule the chain reads with", () => {
        renderForm();
        expect(screen.getByTestId("custom-json-help")).toHaveTextContent("Field names exactly as in the chain's proto files, enums as numbers");
        expect(screen.getByTestId("custom-json-help")).not.toHaveTextContent("snake_case");
    });
});
