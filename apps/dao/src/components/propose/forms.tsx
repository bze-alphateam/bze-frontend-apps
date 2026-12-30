'use client';

import type {ReactNode} from 'react';
import {chakra, Field, Flex, Input, NativeSelect, Textarea} from '@chakra-ui/react';
import {LuPlus, LuX} from 'react-icons/lu';
import {
    canonicalAddress, DAO_MAX_NAME_BYTES, InfoTip, MemberCsvImport, Notice, textCount, DaoRulesForm, DaoSourcePicker, summarizeDaoElectorate, toggleDaoSource,
    truncateAddress, electorateOf, electorateToFields, electorateRows, currentRulesFields, CURRENT_RULES, rulesToFields, useRulesForm, addLineErrors, memberLists,
    membersAfterForm, useMemberRows, innerDraftsOf, SUB_ADMIN_MODES, subContext, acceptLine, type DaoRulesDraft, type DaoStakeSource, type SubAdminMode,
    type ActionContext, type ActionDraft, type ActionFields,
} from '@bze/bze-ui-kit';
import {NomineeField} from './nominee-field';

/** What every action form gets: the fields typed so far, how to change them, and the DAO. */
export interface ActionFormProps {
    fields: ActionFields;
    onChange: (fields: ActionFields) => void;
    ctx: ActionContext;
    /** The first problem of these fields, shown only once the user has typed something. */
    error?: string;
    /** Draws an editable list of actions for a context (the sub-DAO's): the composer's own list, injected so a form needs no import of it. */
    renderActions: (props: {drafts: ActionDraft[]; ctx: ActionContext; onChange: (drafts: ActionDraft[]) => void}) => ReactNode;
    /**
     * The composer's form card (`ActionsList` with `staged`): the card's header and its segmented control already
     * say which SubDAO and what to do, so the forms leave those pickers out.
     */
    staged?: boolean;
}

/** The boards' field: 48 px, 12 px radius, inset fill, 15 px text. */
export const inputProps = {h: '48px', px: '14px', borderRadius: '12px', fontSize: '15px', fontWeight: '500', bg: 'hg.inset', borderColor: 'hg.lineStrong'} as const;
/** A textarea in the same field style. */
export const textareaProps = {px: '14px', py: '12px', borderRadius: '12px', fontSize: '15px', fontWeight: '500', lineHeight: '1.5', bg: 'hg.inset', borderColor: 'hg.lineStrong'} as const;
/** An address field: the mono face at 14 px. */
export const monoProps = {fontFamily: 'mono', fontSize: '14px', autoCapitalize: 'none', spellCheck: false} as const;

const Problem = ({error}: {error?: string}) =>
    error ? <chakra.p m="0" fontSize="13px" fontWeight="500" color="hg.danger.text" role="alert" data-testid="action-error">{error}</chakra.p> : null;

/** A paragraph of a form card (13 px, secondary text). */
const Note = ({children, testId}: {children: ReactNode; testId?: string}) => (
    <chakra.p m="0" fontSize="13px" lineHeight="1.55" color="hg.text.secondary" data-testid={testId}>{children}</chakra.p>
);

/** The faint line under a form. */
const Faint = ({children, testId}: {children: ReactNode; testId?: string}) => (
    <chakra.span fontSize="12px" lineHeight="1.5" color="hg.text.faint" data-testid={testId}>{children}</chakra.span>
);

const helper = {fontSize: '12px', color: 'hg.text.faint'} as const;

const label = {fontSize: '14px', fontWeight: '600'} as const;

/** A DAO in a list is named, never numbered. */
const daoLabel = (d: {id: string; name: string}): string => d.name;

export const MetadataForm = ({fields, onChange, error}: ActionFormProps) => {
    const name = textCount(fields.name ?? '', DAO_MAX_NAME_BYTES);
    return (
        <Flex direction="column" gap="16px">
            <Field.Root invalid={name.over}>
                <Field.Label {...label}>Name</Field.Label>
                <Input {...inputProps} value={fields.name ?? ''} onChange={(e) => onChange({...fields, name: e.target.value})} data-testid="meta-name" />
                <Field.HelperText {...helper} color={name.over ? 'hg.danger.text' : helper.color} data-testid="meta-name-count">{name.text}</Field.HelperText>
            </Field.Root>
            <Field.Root>
                <Field.Label {...label}>Description</Field.Label>
                <Textarea {...textareaProps} rows={2} value={fields.description ?? ''} onChange={(e) => onChange({...fields, description: e.target.value})} data-testid="meta-description" />
                <Field.HelperText {...helper}>Both are always sent; an empty description clears it.</Field.HelperText>
            </Field.Root>
            <Problem error={error} />
        </Flex>
    );
};

export const RulesForm = ({fields, onChange, ctx, error}: ActionFormProps) => {
    const {read, stake, denoms, depositDenom, pins, presets} = useRulesForm(fields, onChange, ctx);

    return (
        <Flex direction="column" gap="12px">
            {read.ok ? (
                <DaoRulesForm
                    presetId={read.presetId}
                    rules={read.rules}
                    onChange={(presetId: string, rules: DaoRulesDraft) => onChange(rulesToFields(presetId, rules))}
                    params={ctx.params}
                    voters={stake ? 'voting power' : 'members'}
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
                />
            ) : (
                <Flex gap="10px" align="center" wrap="wrap">
                    <Note>The saved rules could not be read.</Note>
                    <chakra.button type="button" color="hg.link" fontWeight="600" cursor="pointer" onClick={() => onChange(currentRulesFields(ctx))} data-testid="rules-reset">Start again</chakra.button>
                </Flex>
            )}
            <Faint testId="rules-applies">Applies to proposals submitted after this one passes.</Faint>
            <Problem error={error} />
        </Flex>
    );
};

export const MembersForm = ({fields, onChange, ctx, error}: ActionFormProps) => {
    const {rows, errors: rowErrors, add: addRow, change: changeRow, remove: removeRow, paste} = useMemberRows(fields, onChange, ctx);
    // Several addresses pasted into one row become one row each.
    const pasteInto = (i: number, input: HTMLInputElement, text: string): boolean =>
        paste(i, input.value.slice(0, input.selectionStart ?? input.value.length) + text + input.value.slice(input.selectionEnd ?? input.value.length));
    const addText = fields.add ?? '';
    const addErrors = addLineErrors(addText, ctx);

    const {add} = memberLists(fields);
    const members = membersAfterForm(fields, ctx);
    return (
        <Flex direction="column" gap="12px">
            <Flex direction="column" gap="6px" data-testid="members-add-section">
                <chakra.span {...label}>Add</chakra.span>
                <Textarea
                    {...textareaProps}
                    {...monoProps}
                    rows={4}
                    placeholder="bze1…"
                    value={addText}
                    onChange={(e) => onChange({...fields, add: e.target.value})}
                    aria-label="Addresses to add"
                    aria-invalid={addErrors.length > 0 ? true : undefined}
                    data-testid="members-add"
                />
                <Faint>One address per line, or paste a list.</Faint>
                <MemberCsvImport
                    listed={[...ctx.dao.members, ...add.filter((a) => canonicalAddress(a))]}
                    onImport={(addresses) => onChange({...fields, add: [addText.trim(), ...addresses].filter(Boolean).join('\n')})}
                />
                {addErrors.map((row, i) => (
                    <chakra.span key={`${row.line}-${i}`} fontSize="12px" fontWeight="500" color="hg.danger.text" role="alert" data-testid="members-add-error">
                        {`Line ${row.line}: ${canonicalAddress(row.address) ? truncateAddress(row.address) : row.address}: ${row.error}`}
                    </chakra.span>
                ))}
            </Flex>
            <Flex direction="column" gap="10px" data-testid="member-rows">
                <chakra.span {...label}>Remove</chakra.span>
                {rows.map((row, i) => (
                    <Flex key={row.id} direction="column" gap="4px" data-testid={`member-row-${i}`}>
                        <Flex gap="8px" align="center">
                            <Input
                                {...inputProps}
                                {...monoProps}
                                flex="1"
                                minW="0"
                                placeholder="bze1…"
                                value={row.address}
                                onChange={(e) => changeRow(i, e.target.value)}
                                onPaste={(e) => { if (pasteInto(i, e.currentTarget, e.clipboardData.getData('text'))) e.preventDefault(); }}
                                aria-label={`Member to remove ${i + 1}`}
                                aria-invalid={rowErrors[i] ? true : undefined}
                                data-testid={`member-row-address-${i}`}
                            />
                            <chakra.button
                                type="button"
                                flex="none"
                                w="40px"
                                h="40px"
                                display="inline-flex"
                                alignItems="center"
                                justifyContent="center"
                                borderRadius="10px"
                                color="fg.muted"
                                cursor="pointer"
                                _hover={{color: 'fg', bg: 'hg.inset'}}
                                aria-label={`Remove row ${i + 1}`}
                                onClick={() => removeRow(i)}
                                data-testid={`member-row-remove-${i}`}
                            >
                                <LuX aria-hidden />
                            </chakra.button>
                        </Flex>
                        {rowErrors[i] && (
                            <chakra.span fontSize="12px" fontWeight="500" color="hg.danger.text" role="alert" data-testid={`member-row-error-${i}`}>{rowErrors[i]}</chakra.span>
                        )}
                    </Flex>
                ))}
                <chakra.button
                    type="button"
                    alignSelf="flex-start"
                    display="inline-flex"
                    alignItems="center"
                    gap="6px"
                    color="hg.link"
                    fontSize="14px"
                    fontWeight="600"
                    cursor="pointer"
                    onClick={addRow}
                    data-testid="member-row-add"
                >
                    <LuPlus aria-hidden /> Remove a member
                </chakra.button>
            </Flex>
            <Flex align="center" gap="4px">
                <Faint testId="members-result">{`Result: ${members} member${members === 1 ? '' : 's'} (1–${ctx.params.max_static_members})`}</Faint>
                <InfoTip label="About member changes" align="start" testId="members-result-tip">
                    Removed members&apos; votes on open proposals drop to 0. Added members vote only on proposals submitted after they join.
                </InfoTip>
            </Flex>
            {/* an entry's own problem shows by its line or row; the rest (no change, too many or too few members) here */}
            {!rowErrors.some(Boolean) && addErrors.length === 0 && <Problem error={error} />}
        </Flex>
    );
};

export const ElectorateForm = ({fields, onChange, ctx, error}: ActionFormProps) => {
    const electorate = electorateOf(fields);
    if (ctx.sources === null) {
        return <Note>The staking rewards could not be read right now, so the voters cannot be changed. Reload the page to try again.</Note>;
    }
    const decimalsOf = (denom: string) => ctx.decimalsOf(denom) ?? 0;
    return (
        <Flex direction="column" gap="12px">
            <Note>
                {`Pick the rewards again (the whole list is replaced): the same picker as creation. Added rewards need at least a ${ctx.params.min_electorate_lock_days}-day lock; rewards already in use stay valid.`}
            </Note>
            {ctx.sources.length === 0
                ? <Note testId="no-sources">There is no Simple reward or Compounded reward to vote with.</Note>
                : <DaoSourcePicker
                    rows={electorateRows(ctx, electorate)}
                    summary={summarizeDaoElectorate(electorate, ctx.sources)}
                    params={ctx.params}
                    onToggle={(source: DaoStakeSource, on: boolean) => onChange({...fields, ...electorateToFields(toggleDaoSource(electorate, source, on))})}
                    tickerOf={ctx.ticker}
                    decimalsOf={decimalsOf}
                />}
            {ctx.dao.admin === ctx.dao.address && <Faint>A DAO that governs itself must keep someone able to vote: at least one reward with stake.</Faint>}
            <Problem error={error} />
        </Flex>
    );
};

export const NominateForm = ({fields, onChange, ctx, error}: ActionFormProps) => (
    <Flex direction="column" gap="16px">
        <Field.Root>
            <Field.Label {...label}>Nominate as admin</Field.Label>
            <NomineeField value={fields.nominee ?? ''} onChange={(nominee) => onChange({...fields, nominee})} inputStyle={inputProps} noLookup={[ctx.dao.address, ctx.dao.admin]} />
            <Field.HelperText {...helper}>A person or another DAO, never this DAO itself. One nomination at a time.</Field.HelperText>
        </Field.Root>
        <Notice status="warning">
            If this passes and the nominee accepts, they become a superuser: they can run any message as the DAO, including spending the treasury. Until they accept, the DAO keeps governing itself; a later proposal can withdraw the nomination.
        </Notice>
        <Problem error={error} />
    </Flex>
);

export const WithdrawForm = ({ctx, error}: ActionFormProps) => (
    <Flex direction="column" gap="8px">
        <Note>{`This cancels the pending nomination of ${ctx.dao.pending_admin || 'the nominee'}. The DAO stays self-owned and can nominate again.`}</Note>
        <Problem error={error} />
    </Flex>
);

export const AcceptForm = ({fields, onChange, ctx, error, staged}: ActionFormProps) => {
    const incoming = ctx.incoming ?? [];
    const picked = incoming.find((d) => d.id === fields.daoId);
    return (
        <Flex direction="column" gap="16px">
            {/* the picker row already chose the DAO: the select is only for a list that did not */}
            {!(staged && picked) && (
                <Field.Root>
                    <Field.Label {...label}>DAO that nominated this DAO</Field.Label>
                    <NativeSelect.Root>
                        <NativeSelect.Field {...inputProps} value={fields.daoId ?? ''} onChange={(e) => onChange({...fields, daoId: e.target.value})} data-testid="accept-dao" aria-label="DAO that nominated this DAO">
                            {incoming.map((d) => <option key={d.id} value={d.id}>{daoLabel(d)}</option>)}
                        </NativeSelect.Field>
                        <NativeSelect.Indicator />
                    </NativeSelect.Root>
                </Field.Root>
            )}
            {picked && <Note testId="accept-text">{acceptLine(ctx.dao.name, picked.name)}</Note>}
            <Problem error={error} />
        </Flex>
    );
};

const SubDaoSelect = ({fields, onPick, ctx, testId}: {fields: ActionFields; onPick: (id: string) => void; ctx: ActionContext; testId: string}) => (
    <Field.Root>
        <Field.Label {...label}>SubDAO</Field.Label>
        <NativeSelect.Root>
            <NativeSelect.Field value={fields.daoId ?? ''} onChange={(e) => onPick(e.target.value)} data-testid={testId} aria-label="SubDAO">
                {(ctx.subDaos ?? []).map((s) => <option key={s.dao.id} value={s.dao.id}>{daoLabel(s.dao)}</option>)}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
        </NativeSelect.Root>
    </Field.Root>
);

const MODE_TEXT: Record<SubAdminMode, string> = {
    nominate: 'Nominate a new admin',
    withdraw: 'Withdraw its pending nomination',
    voters: 'Hand it to its own voters',
};

export const SubAdminForm = ({fields, onChange, ctx, error, staged}: ActionFormProps) => {
    if (ctx.subDaos === null) return <Note>The SubDAOs could not be read right now. Reload the page to try again.</Note>;
    const mode = fields.mode ?? 'nominate';
    return (
        <Flex direction="column" gap="16px">
            {!staged && <SubDaoSelect fields={fields} ctx={ctx} testId="sub-admin-dao" onPick={(daoId) => onChange({...fields, daoId})} />}
            {!staged && <Field.Root>
                <Field.Label {...label}>What to do</Field.Label>
                <NativeSelect.Root>
                    <NativeSelect.Field value={fields.mode ?? 'nominate'} onChange={(e) => onChange({...fields, mode: e.target.value})} data-testid="sub-admin-mode" aria-label="What to do with the admin">
                        {SUB_ADMIN_MODES.map((m) => <option key={m} value={m}>{MODE_TEXT[m]}</option>)}
                    </NativeSelect.Field>
                    <NativeSelect.Indicator />
                </NativeSelect.Root>
            </Field.Root>}
            {mode === 'nominate' && (
                <Field.Root>
                    <Field.Label {...label}>New admin</Field.Label>
                    <Input {...inputProps} {...monoProps} placeholder="bze1…" value={fields.nominee ?? ''} onChange={(e) => onChange({...fields, nominee: e.target.value})} data-testid="sub-admin-nominee" />
                </Field.Root>
            )}
            {staged && mode === 'withdraw' && <Note>Its pending nomination is withdrawn; this DAO stays its admin.</Note>}
            {staged && mode === 'voters' && <Note>This DAO stops being its admin: from then on its own voters run it through their proposals.</Note>}
            <Problem error={error} />
        </Flex>
    );
};

export const SubExecuteForm = ({fields, onChange, ctx, error, renderActions, staged}: ActionFormProps) => {
    if (ctx.subDaos === null) return <Note>The SubDAOs could not be read right now. Reload the page to try again.</Note>;
    const sub = ctx.subDaos.find((s) => s.dao.id === fields.daoId);
    return (
        <Flex direction="column" gap="16px">
            {!staged && (
                <Note>
                    The DAO you pick signs these actions and this DAO runs them as its admin. Authz grants, fee allowances and authz exec are refused on this path.
                </Note>
            )}
            {/* the actions depend on the sub-DAO (its treasury, its members), so a new pick starts the list again */}
            {!staged && <SubDaoSelect fields={fields} ctx={ctx} testId="sub-execute-dao" onPick={(daoId) => onChange({...fields, daoId, inner: ''})} />}
            {sub && renderActions({
                drafts: innerDraftsOf(fields),
                ctx: subContext(ctx, sub),
                onChange: (drafts) => onChange({...fields, inner: JSON.stringify(drafts.map(({type, fields: f}) => ({type, fields: f})))}),
            })}
            {staged && sub && (
                <Faint>{`Sent as MsgAdminExecute from ${ctx.dao.name}. Actions come from the same list, signed by ${sub.dao.name}. Grants (authz, feegrant) are refused on this path, and DAOs can nest at most 5 levels.`}</Faint>
            )}
            <Problem error={error} />
        </Flex>
    );
};
