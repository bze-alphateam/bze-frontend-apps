'use client';

import React, {useId, useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuChevronDown, LuChevronUp, LuPlus, LuX} from "react-icons/lu";
import {
    acceptLine, type ActionContext, type ActionFields, addLineErrors, canonicalAddress, CURRENT_RULES, currentRulesFields, customPlaceholder,
    DAO_MAX_DESCRIPTION_BYTES, DAO_MAX_NAME_BYTES, DAO_RULE_NAMES, DaoRulesForm, DaoSourcePicker, electorateOf, electorateRows, electorateToFields, MemberCsvImport,
    memberLists, memberRowErrors, memberRowsFrom, membersAfterForm, membersCount, nomineeDaoLine, payFormModel, type RuleChange, ruleNameOf, rulesToFields, SUB_ADMIN_MODES, type SubAdminMode,
    summarizeDaoElectorate, textCount, toggleDaoSource, truncateAddress, useMemberRows, useRulesForm,
} from "@bze/bze-ui-kit";

import {TsNotice, ts} from "../../kit";
import {Muted, TextButton} from "../bits";
import {AddressField, AreaField, Facts, monoText, SelectField, TextField} from "./fields";
import {KitColors, Tip} from "./kit-colors";
import {NomineeField} from "./nominee-field";

export interface FormProps {
    fields: ActionFields;
    onChange: (fields: ActionFields) => void;
    /** The DAO at the action's place in the list. */
    ctx: ActionContext;
}

const Line = (props: React.ComponentProps<typeof chakra.p>) => <chakra.p m="0" fontSize="14px" lineHeight="1.55" color={ts.muted} overflowWrap="anywhere" {...props}/>;

export function PayForm({fields, onChange, ctx}: FormProps) {
    const set = (patch: ActionFields) => onChange({...fields, ...patch});
    const {decimals, heldAmount, options} = payFormModel(fields, ctx);

    return (
        <>
            {ctx.treasury === null
                ? <Line>The treasury could not be read right now, so its tokens cannot be listed.</Line>
                : (
                    <SelectField
                        label="Token"
                        value={fields.denom ?? ""}
                        disabled={options.length === 0}
                        options={options.length === 0
                            ? [{value: fields.denom ?? "", label: "No tokens"}]
                            : options.map((coin) => ({value: coin.denom, label: `${ctx.ticker(coin.denom)} · ${coin.balance} in the treasury`}))}
                        onChange={(denom) => set({denom})}
                    />
                )}
            <TextField
                label="Amount"
                inputMode="decimal"
                placeholder="0"
                value={fields.amount ?? ""}
                onChange={(event) => set({amount: event.target.value})}
                suffix={fields.denom ? ctx.ticker(fields.denom) : undefined}
                hint={fields.denom && decimals === null ? "This token is not known to the app: write the amount in its smallest unit." : undefined}
            />
            {heldAmount !== null && (
                <TextButton alignSelf="flex-start" mt="-8px" aria-label="Pay all the treasury holds" onClick={() => set({amount: heldAmount})}>Max</TextButton>
            )}
            <AddressField label="To" value={fields.to ?? ""} onChange={(event) => set({to: event.target.value})}/>
        </>
    );
}

export const CustomForm = ({fields, onChange, ctx}: FormProps) => (
    <AreaField
        label="Message (proto JSON with @type)"
        rows={8}
        spellCheck={false}
        {...monoText}
        placeholder={customPlaceholder(ctx.dao.address)}
        value={fields.json ?? ""}
        onChange={(event) => onChange({...fields, json: event.target.value})}
        hint={`Field names exactly as in the chain's proto files, enums as numbers, durations as nanoseconds. It runs as the DAO, so every signer must be the DAO's own address (${ctx.dao.address}).`}
    />
);

export function EditDaoForm({fields, onChange}: FormProps) {
    const name = textCount(fields.name ?? "", DAO_MAX_NAME_BYTES);
    const description = textCount(fields.description ?? "", DAO_MAX_DESCRIPTION_BYTES);
    return (
        <>
            <TextField label="Name" value={fields.name ?? ""} onChange={(event) => onChange({...fields, name: event.target.value})} hint={name.text} over={name.over}/>
            <AreaField
                label="Description"
                rows={4}
                value={fields.description ?? ""}
                onChange={(event) => onChange({...fields, description: event.target.value})}
                hint={description.text}
                over={description.over}
            />
        </>
    );
}

/** What a rules form changes, in the site's words for the rules. */
export function RuleChanges({changes}: { changes: RuleChange[] | null }) {
    if (!changes || changes.length === 0) return null;
    return (
        <Facts role="group" aria-label="Changes">
            <chakra.span color={ts.muted}>Changes</chakra.span>
            {changes.map(({field, label, before, after}) => (
                <chakra.strong key={field} overflowWrap="anywhere">
                    {`${ruleNameOf(field) ?? label} ${before === null ? "" : `${before} → `}${after}`}
                </chakra.strong>
            ))}
        </Facts>
    );
}

export function RulesForm({fields, onChange, ctx}: FormProps) {
    const {read, stake, denoms, depositDenom, pins, presets} = useRulesForm(fields, onChange, ctx);
    const [all, setAll] = useState(false);
    const allId = useId();
    if (!read.ok) {
        return (
            <Flex wrap="wrap" align="center" gap="4px 12px">
                <Line>The saved rules could not be read.</Line>
                <TextButton onClick={() => onChange(currentRulesFields(ctx))}>Start again</TextButton>
            </Flex>
        );
    }

    const {presetId, rules} = read;
    const set = (patch: Partial<typeof rules>) => onChange(rulesToFields(presetId, {...rules, ...patch}));
    const Chevron = all ? LuChevronUp : LuChevronDown;
    return (
        <>
            {!all && (
                <>
                    <Flex gap="12px" align="flex-start">
                        <TextField label={DAO_RULE_NAMES.turnout} inputMode="decimal" suffix="% of all" value={rules.quorumPct} onChange={(event) => set({quorumPct: event.target.value})}/>
                        <TextField label="Yes, more than" inputMode="decimal" suffix="%" value={rules.thresholdPct} onChange={(event) => set({thresholdPct: event.target.value})}/>
                    </Flex>
                    <TextField label={DAO_RULE_NAMES.votingTime} inputMode="decimal" suffix={rules.votingUnit ?? "days"} value={rules.votingDays} onChange={(event) => set({votingDays: event.target.value})}/>
                </>
            )}
            <TextButton alignSelf="flex-start" aria-expanded={all} aria-controls={allId} onClick={() => setAll(!all)}>
                {all ? "Fewer settings" : "Expedited, proposals, deposit"}
                <Chevron size={14} aria-hidden="true"/>
            </TextButton>
            <Box id={allId} hidden={!all}>
                {all && (
                    <KitColors>
                        <DaoRulesForm
                            presetId={presetId}
                            rules={rules}
                            onChange={(preset, next) => onChange(rulesToFields(preset, next))}
                            params={ctx.params}
                            voters={stake ? "voting power" : "members"}
                            stake={stake}
                            currentRules={presets[0].rules}
                            presets={presets}
                            baselineId={CURRENT_RULES}
                            coins={ctx.coins}
                            suggestedCoins={ctx.coins ? pins : undefined}
                            denoms={denoms}
                            depositDenom={depositDenom}
                            tickerOf={ctx.ticker}
                            decimalsOf={ctx.decimalsOf}
                            nativeDenom={ctx.nativeDenom}
                            coinPresentation="popover"
                        />
                    </KitColors>
                )}
            </Box>
            <Muted>Applies to proposals submitted after this one passes.</Muted>
        </>
    );
}

const FieldProblem = ({children}: { children: string }) => <Muted role="alert" color={ts.danger} overflowWrap="anywhere">{children}</Muted>;

/** Whether the member form already says its problem at the row that has it. */
export const memberRowsHaveProblem = (fields: ActionFields, ctx: ActionContext): boolean =>
    addLineErrors(fields.add ?? "", ctx).length > 0 || memberRowErrors(memberRowsFrom(fields), ctx).some(Boolean);

export function MembersForm({fields, onChange, ctx}: FormProps) {
    const {rows, errors, add, change, remove, paste} = useMemberRows(fields, onChange, ctx);
    const typed = fields.add ?? "";
    const lines = addLineErrors(typed, ctx);
    // Several addresses pasted into one row become one row each.
    const pasteInto = (index: number, input: HTMLInputElement, text: string) =>
        paste(index, input.value.slice(0, input.selectionStart ?? input.value.length) + text + input.value.slice(input.selectionEnd ?? input.value.length));

    return (
        <>
            <AreaField
                label="Add"
                rows={4}
                placeholder="bze1…"
                spellCheck={false}
                autoCapitalize="none"
                {...monoText}
                value={typed}
                onChange={(event) => onChange({...fields, add: event.target.value})}
                hint="One address per line, or paste a list."
            />
            {lines.map(({line, address, error}, i) => (
                <FieldProblem key={`${line}-${i}`}>{`Line ${line}: ${canonicalAddress(address) ? truncateAddress(address) : address}: ${error}`}</FieldProblem>
            ))}
            <KitColors>
                <MemberCsvImport
                    listed={[...ctx.dao.members, ...memberLists(fields).add.filter((address) => canonicalAddress(address))]}
                    onImport={(addresses) => onChange({...fields, add: [typed.trim(), ...addresses].filter(Boolean).join("\n")})}
                />
            </KitColors>
            <Flex direction="column" gap="10px" role="group" aria-label="Remove">
                {rows.map((row, i) => (
                    <Box key={row.id}>
                        <Flex gap="4px" align="flex-end">
                            <AddressField
                                label={`Remove ${i + 1}`}
                                value={row.address}
                                aria-invalid={errors[i] ? true : undefined}
                                onChange={(event) => change(i, event.target.value)}
                                onPaste={(event) => {
                                    if (pasteInto(i, event.currentTarget, event.clipboardData.getData("text"))) event.preventDefault();
                                }}
                            />
                            <chakra.button type="button" aria-label={`Leave out row ${i + 1}`} onClick={() => remove(i)} w="44px" h="48px" flex="none" display="inline-flex" alignItems="center" justifyContent="center" border="0" bg="transparent" color={ts.muted} cursor="pointer">
                                <LuX size={16} aria-hidden="true"/>
                            </chakra.button>
                        </Flex>
                        {errors[i] && <FieldProblem>{errors[i]}</FieldProblem>}
                    </Box>
                ))}
                <TextButton alignSelf="flex-start" onClick={add}><LuPlus size={14} aria-hidden="true"/>Remove a member</TextButton>
            </Flex>
            <Flex align="center" gap="4px">
                <Muted>{`Result: ${membersCount(membersAfterForm(fields, ctx))} (1–${ctx.params.max_static_members})`}</Muted>
                <Tip label="About member changes">
                    {"Removed members' votes on open proposals drop to 0. Added members vote only on proposals submitted after they join."}
                </Tip>
            </Flex>
        </>
    );
}

export function VotersForm({fields, onChange, ctx}: FormProps) {
    if (ctx.sources === null) return <Line>The staking rewards could not be read right now, so the voters cannot be changed. Reload the page to try again.</Line>;
    const electorate = electorateOf(fields);
    return (
        <>
            <Line>{`Pick the rewards again: the whole list is replaced. Added rewards need at least a ${ctx.params.min_electorate_lock_days}-day lock; rewards already in use stay valid.`}</Line>
            {ctx.sources.length === 0
                ? <Line>There is no Simple reward or Compounded reward to vote with.</Line>
                : (
                    <KitColors>
                        <DaoSourcePicker
                            rows={electorateRows(ctx, electorate)}
                            summary={summarizeDaoElectorate(electorate, ctx.sources)}
                            params={ctx.params}
                            onToggle={(source, on) => onChange({...fields, ...electorateToFields(toggleDaoSource(electorate, source, on))})}
                            tickerOf={ctx.ticker}
                            decimalsOf={(denom) => ctx.decimalsOf(denom) ?? 0}
                        />
                    </KitColors>
                )}
            {ctx.dao.admin === ctx.dao.address && <Muted>A DAO that governs itself must keep someone able to vote: at least one reward with stake.</Muted>}
        </>
    );
}

const ADMIN_WARNING = "Once they accept, they can do anything as the DAO, including spending the treasury.";

export const ChangeAdminForm = ({fields, onChange, ctx}: FormProps) => (
    <>
        <NomineeField
            label="Nominate as admin"
            hint="A wallet or another DAO. They have to accept."
            value={fields.nominee ?? ""}
            onChange={(nominee) => onChange({...fields, nominee})}
            noLookup={[ctx.dao.address, ctx.dao.admin]}
            daoLine={nomineeDaoLine}
        />
        <TsNotice tone="warning">{ADMIN_WARNING}</TsNotice>
    </>
);

export const WithdrawForm = ({ctx}: FormProps) => (
    <Line>{`This cancels the pending nomination of ${ctx.dao.pending_admin ? truncateAddress(ctx.dao.pending_admin) : "the nominee"}. The DAO stays self-owned and can nominate again.`}</Line>
);

export function AcceptForm({fields, onChange, ctx}: FormProps) {
    const incoming = ctx.incoming ?? [];
    const picked = incoming.find((dao) => dao.id === fields.daoId);
    return (
        <>
            <SelectField
                label="DAO that nominated this DAO"
                value={fields.daoId ?? ""}
                options={incoming.map((dao) => ({value: dao.id, label: dao.name}))}
                onChange={(daoId) => onChange({...fields, daoId})}
            />
            {picked && <Line>{acceptLine(ctx.dao.name, picked.name)}</Line>}
        </>
    );
}

const SUBDAOS_UNREAD = "The SubDAOs could not be read right now. Reload the page to try again.";
export const SubDaosUnread = () => <Line>{SUBDAOS_UNREAD}</Line>;

/** What becomes of a SubDAO's admin; the way was picked above the form. */
export function SubAdminForm({fields, onChange, ctx}: FormProps) {
    if (ctx.subDaos === null) return <SubDaosUnread/>;
    const mode = SUB_ADMIN_MODES.find((known: SubAdminMode) => known === fields.mode) ?? "nominate";
    const sub = ctx.subDaos.find(({dao}) => dao.id === fields.daoId)?.dao;

    if (mode === "withdraw") return <Line>{`Its pending nomination is withdrawn; ${ctx.dao.name} stays its admin.`}</Line>;
    if (mode === "voters") return <Line>{`${ctx.dao.name} stops being its admin: from then on its own voters run it through their proposals.`}</Line>;
    return (
        <NomineeField
            label="New admin"
            hint="A wallet or another DAO. They have to accept."
            value={fields.nominee ?? ""}
            onChange={(nominee) => onChange({...fields, nominee})}
            noLookup={sub ? [sub.address, sub.admin] : []}
            daoLine={nomineeDaoLine}
        />
    );
}
