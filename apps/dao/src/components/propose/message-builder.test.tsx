import {useState} from "react";
import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen, within} from "@testing-library/react";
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

const renderForm = (initial: ActionFields = {json: ""}) => {
    const onFields = vi.fn();
    render(<Harness ctx={ctxWith()} initial={initial} onFields={onFields} />);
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

describe("the custom message's builder", () => {
    it("finds a type by its readable name or its type URL", () => {
        renderForm();
        open();
        fireEvent.change(within(builder()).getByTestId("builder-search"), {target: {value: "token factory change admin"}});
        expect(within(builder()).getByTestId("builder-type-/bze.tokenfactory.MsgChangeAdmin")).toHaveTextContent("Token factory: change admin");
        fireEvent.change(within(builder()).getByTestId("builder-search"), {target: {value: "MsgUpdateStakingReward"}});
        expect(within(builder()).getAllByRole("option")).toHaveLength(1);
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

    it("reopens with what was filled in, and starts over once the JSON was edited by hand", () => {
        renderForm();
        open();
        choose("change admin", "/bze.tokenfactory.MsgChangeAdmin");
        type("denom", "factory/bze1x/ulmn");
        type("newAdmin", OTHER);
        use();
        fireEvent.click(screen.getByTestId("custom-build"));
        expect(within(builder()).getByTestId("builder-input-newAdmin")).toHaveValue(OTHER);
        fireEvent.click(within(builder()).getByTestId("message-builder-close"));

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
        fireEvent.change(option, {target: {value: "1"}});
        use();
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
        use();
        expect(JSON.parse(last().json).proposal_id).toBe("18446744073709551615");
    });

    it("says what it cannot fill, and can go on in raw JSON", () => {
        const {last} = renderForm();
        open();
        choose("grant allowance", "/cosmos.feegrant.v1beta1.MsgGrantAllowance");
        expect(within(builder()).getByTestId("builder-raw-only-allowance")).toHaveTextContent("raw JSON");
        type("grantee", OTHER);
        fireEvent.click(within(builder()).getByTestId("builder-to-raw"));
        expect(screen.queryByTestId("message-builder")).toBeNull();
        expect(JSON.parse(last().json)).toEqual({"@type": "/cosmos.feegrant.v1beta1.MsgGrantAllowance", granter: DAO_ADDRESS, grantee: OTHER});
        expect(last().builder).toBe("");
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
        use();
        expect(JSON.parse(last().json).msgs).toEqual([{type: "bze/x/tokenfactory/MsgChangeAdmin", value: {creator: OTHER, newAdmin: DAO_ADDRESS}}]);
    });

    it("the raw JSON line names the rule the chain reads with", () => {
        renderForm();
        expect(screen.getByTestId("custom-json-help")).toHaveTextContent("Field names exactly as in the chain's proto files, enums as numbers");
        expect(screen.getByTestId("custom-json-help")).not.toHaveTextContent("snake_case");
    });
});
