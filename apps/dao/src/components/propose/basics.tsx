'use client';

import {useId, useState} from 'react';
import {chakra, Flex} from '@chakra-ui/react';
import type {Dao, DaoParams} from '@bze/bze-ui-kit';
import {InfoTip, textCount} from '@bze/bze-ui-kit';
import {expeditedLines, expeditedText} from '@/lib/propose/expedite';
import {PlainText} from '@/components/ui/plain-text';
import {NeutralNote} from './neutral-note';
import {Segmented} from './segmented';

interface Props {
    dao: Pick<Dao, 'type' | 'config'>;
    params: Pick<DaoParams, 'max_title_len' | 'max_summary_len' | 'min_expedite_delay'>;
    title: string;
    summary: string;
    expedited: boolean;
    onTitle: (value: string) => void;
    onSummary: (value: string) => void;
    onExpedited: (value: boolean) => void;
}

/** The boards' field: a 12 px inset box with a strong hairline; red while the text is over its limit. */
const field = (over: boolean) => ({
    display: 'flex',
    gap: '10px',
    px: '14px',
    borderRadius: '12px',
    bg: 'hg.inset',
    borderWidth: '1px',
    borderColor: over ? 'hg.danger/60' : 'hg.lineStrong',
    _focusWithin: {borderColor: over ? 'hg.danger' : 'app.focusRing'},
}) as const;

const control = {flex: '1', minW: '0', bg: 'transparent', border: '0', outline: 'none', color: 'fg', fontSize: '15px', fontWeight: '500'} as const;

const Count = ({line, testId}: {line: {text: string; over: boolean}; testId: string}) => (
    <chakra.span fontSize="12px" fontWeight={line.over ? '500' : '400'} color={line.over ? 'hg.danger.text' : 'hg.text.faint'} data-testid={testId} aria-live="polite">
        {line.text}
    </chakra.span>
);

/** Title, summary (Write / Preview) and the expedited switch: the top of the composer's main card (board F1). */
export const Basics = ({dao, params, title, summary, expedited, onTitle, onSummary, onExpedited}: Props) => {
    const [view, setView] = useState<'write' | 'preview'>('write');
    const titleLine = textCount(title, Number(params.max_title_len));
    const maxSummary = Number(params.max_summary_len);
    const summaryCount = textCount(summary, maxSummary);
    const expediteLines = expeditedLines(dao, params.min_expedite_delay);
    const expediteDetailsId = useId();

    return (
        <Flex direction="column" gap="22px" minW="0" data-testid="basics-panel">
            <chakra.label display="flex" flexDirection="column" gap="8px" fontSize="14px" fontWeight="600" minW="0">
                Title
                <chakra.span {...field(titleLine.over)} alignItems="center" h="48px">
                    <chakra.input {...control} value={title} onChange={(e) => onTitle(e.target.value)} placeholder="What are you proposing?" aria-invalid={titleLine.over || undefined} data-testid="proposal-title" />
                </chakra.span>
                <Count line={titleLine} testId="title-count" />
            </chakra.label>

            {maxSummary > 0 && (
                <Flex direction="column" gap="8px" minW="0">
                    <Flex gap="16px" align="center" justify="space-between" wrap="wrap">
                        <chakra.span id="summary-label" fontSize="14px" fontWeight="600">Summary</chakra.span>
                        {/* a phone has no Preview (board I5) */}
                        <chakra.div display={{base: 'none', md: 'block'}} data-testid="summary-view-wrap">
                            <Segmented
                            label="Summary"
                            value={view}
                            onChange={setView}
                            options={[{value: 'write', label: 'Write', testId: 'summary-write'}, {value: 'preview', label: 'Preview', testId: 'summary-preview-toggle'}]}
                            testId="summary-view"
                            />
                        </chakra.div>
                    </Flex>
                    {view === 'preview' && (
                        <chakra.div {...field(summaryCount.over)} display={{base: 'none', md: 'block'}} minH="168px" py="12px" fontSize="15px" lineHeight="1.5" overflowWrap="anywhere" data-testid="summary-preview">
                            {summary.trim() === '' ? <chakra.span color="fg.muted">Nothing to preview yet.</chakra.span> : <PlainText text={summary} />}
                        </chakra.div>
                    )}
                    {/* a phone has no Preview: its textarea stays, even when Preview was picked on a wider screen */}
                    <chakra.span {...field(summaryCount.over)} alignItems="flex-start" display={view === 'preview' ? {base: 'flex', md: 'none'} : 'flex'} data-testid="summary-write-box" data-view={view}>
                        <chakra.textarea
                            {...control}
                            rows={6}
                            h={{base: '114px', md: 'auto'}}
                            resize="vertical"
                            lineHeight="1.5"
                            py="12px"
                            value={summary}
                            onChange={(e) => onSummary(e.target.value)}
                            placeholder="Why, and what happens next."
                            aria-labelledby="summary-label"
                            aria-invalid={summaryCount.over || undefined}
                            data-testid="proposal-summary-input"
                        />
                    </chakra.span>
                    {/* only the counter, on every screen */}
                    <Count line={summaryCount} testId="summary-count" />
                </Flex>
            )}

            {dao.config.allow_expedite ? (
                <Flex align="center" gap="8px" data-testid="expedite-box">
                    <chakra.label display="flex" alignItems="center" gap="12px" cursor="pointer" fontSize="14px" fontWeight="600">
                        <chakra.span position="relative" flex="none" w="44px" h="25px" borderRadius="999px" bg={expedited ? 'app.solid' : 'hg.switchOff'} transition="background 120ms">
                            <chakra.input
                                type="checkbox"
                                role="switch"
                                aria-label="Expedited"
                                aria-describedby={expediteDetailsId}
                                checked={expedited}
                                onChange={(e) => onExpedited(e.target.checked)}
                                position="absolute"
                                inset="0"
                                opacity={0}
                                m="0"
                                cursor="pointer"
                                data-testid="expedited-switch"
                            />
                            <chakra.span position="absolute" top="3px" left={expedited ? '22px' : '3px'} boxSize="19px" borderRadius="999px" bg="white" transition="left 120ms" pointerEvents="none" />
                        </chakra.span>
                        Expedited
                    </chakra.label>
                    {/* centred under its button, so it fits a phone on both sides */}
                    <InfoTip label="About expedited proposals" align="center" testId="expedite-info">
                        {expediteLines.map((line) => (
                            <chakra.span key={line.text} display="block" {...(line.caption ? {mt: '4px', fontSize: '12px', color: 'hg.text.faint'} : {})}>{line.text}</chakra.span>
                        ))}
                    </InfoTip>
                    {/* the closed tip is not in the page: the switch's description for screen readers is here */}
                    <span id={expediteDetailsId} hidden>{expeditedText(expediteLines)}</span>
                </Flex>
            ) : (
                <NeutralNote testId="expedite-not-allowed">This DAO doesn&apos;t allow expedited proposals.</NeutralNote>
            )}
        </Flex>
    );
};
