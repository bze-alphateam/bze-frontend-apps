'use client';

import {Button, chakra, Flex, Grid} from '@chakra-ui/react';
import {LuArrowUpRight, LuCrown} from 'react-icons/lu';
import {useAssets, prettyAmount, uAmountToBigNumberAmount, truncateAddress, HgCard} from '@bze/bze-ui-kit';
import {useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent} from 'react';
import BigNumber from 'bignumber.js';
import {formatCommissionRate} from '@/lib/validator-list';
import {
    hallOfFameMemberLines,
    hallOfFameMissedText,
    hallOfFameRuleText,
    type HallOfFame,
    type HallOfFameMember,
    type HallOfFameRules,
} from '@/lib/hall-of-fame';
import {ValidatorAvatar} from './validator-avatar';
import {cardsGrid, InfoRow, SectionHeader, softButton} from '@/components/ui/staking/parts';
import type {ValidatorSDKType} from '@bze/bzejs/cosmos/staking/v1beta1/staking';

/**
 * The crown after a Hall of Fame member's moniker: a button that opens a small card on hover, on
 * keyboard focus and on tap (phones have no hover), until the pointer leaves, focus moves out, a tap
 * lands elsewhere or Escape, saying why the validator is in the Hall of Fame. Mirrors BZE Scan's
 * `CrownMark` (ui/src/components/validators/hall-of-fame.tsx and ui/src/components/ui/hover-card.ts).
 */
export function HallOfFameBadge({member, rules}: {member: HallOfFameMember; rules: HallOfFameRules}) {
    const id = useId();
    const root = useRef<HTMLSpanElement>(null);
    const [hover, setHover] = useState(false);
    const [focus, setFocus] = useState(false);
    const [tapped, setTapped] = useState(false);
    const open = hover || focus || tapped;

    // A tap keeps the card open until the next tap elsewhere.
    useEffect(() => {
        if (!tapped) return;
        const away = (e: PointerEvent) => {
            if (!root.current?.contains(e.target as Node)) setTapped(false);
        };
        document.addEventListener('pointerdown', away);
        return () => document.removeEventListener('pointerdown', away);
    }, [tapped]);

    const close = () => {
        setHover(false);
        setFocus(false);
        setTapped(false);
    };

    return (
        <chakra.span
            ref={root}
            position="relative"
            display="inline-flex"
            flex="none"
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onFocus={() => setFocus(true)}
            onBlur={(e: FocusEvent) => {
                if (!root.current?.contains(e.relatedTarget as Node | null)) {
                    setFocus(false);
                    setTapped(false);
                }
            }}
            onKeyDown={(e: KeyboardEvent) => {
                if (e.key === 'Escape') close();
            }}
            data-testid="hall-of-fame-badge"
        >
            <chakra.button
                type="button"
                display="inline-flex"
                p="0"
                bg="transparent"
                border="0"
                color="hg.accent"
                cursor="help"
                borderRadius="3px"
                _focusVisible={{outline: '2px solid', outlineColor: 'app.solid', outlineOffset: '1px'}}
                aria-label="Hall of Fame member"
                aria-describedby={id}
                aria-expanded={open}
                onClick={(e) => {
                    // The crown sits inside a validator card: its tap is its own.
                    e.stopPropagation();
                    setTapped((t) => !t);
                }}
            >
                <LuCrown size={14} aria-hidden="true" />
            </chakra.button>
            <chakra.span
                id={id}
                role="tooltip"
                hidden={!open}
                position="absolute"
                left="50%"
                top="calc(100% + 8px)"
                transform="translateX(-50%)"
                zIndex="popover"
                w="260px"
                maxW="calc(100vw - 32px)"
                px="14px"
                py="12px"
                bg="hg.card"
                borderWidth="1px"
                borderColor="app.border"
                borderRadius="hg.md"
                boxShadow="0 8px 24px rgba(0,0,0,.35)"
                fontSize="12px"
                lineHeight="1.5"
                fontWeight="400"
                color="fg"
                textAlign="start"
                whiteSpace="normal"
                css={{'&:not([hidden])': {display: 'flex', flexDirection: 'column', gap: '4px'}}}
                data-testid="hall-of-fame-explanation"
            >
                <chakra.span fontWeight="600" fontSize="13px">Hall of Fame</chakra.span>
                {hallOfFameMemberLines(member, rules).map((line) => (
                    <chakra.span key={line}>{line}</chakra.span>
                ))}
            </chakra.span>
        </chakra.span>
    );
}

interface HallOfFameSectionProps {
    /** BZE Scan's Hall of Fame; null while unknown or when Scan failed: nothing is shown then. */
    fame: HallOfFame | null;
    /** The chain's validators; a member missing here is skipped. */
    validators: ValidatorSDKType[];
    logos: Record<string, string>;
    /** Opens the delegate form for that validator. */
    onDelegate: (validator: ValidatorSDKType) => void;
}

/**
 * The Hall of Fame above the full list: the rule as BZE Scan states it and its members in Scan's
 * order, each with a Delegate button. Scan decides who is in; this only shows it.
 */
export function HallOfFameSection({fame, validators, logos, onDelegate}: HallOfFameSectionProps) {
    if (!fame) return null;
    const byOperator = new Map(validators.map((v) => [v.operator_address, v]));
    const rows = fame.items.flatMap((member) => {
        const validator = byOperator.get(member.operator_address);
        return validator ? [{member, validator}] : [];
    });
    if (rows.length === 0) return null;
    return <HallOfFameCards fame={fame} rows={rows} logos={logos} onDelegate={onDelegate} />;
}

interface HallOfFameCardsProps {
    fame: HallOfFame;
    /** The members found among the chain's validators, in Scan's order. */
    rows: {member: HallOfFameMember; validator: ValidatorSDKType}[];
    logos: Record<string, string>;
    onDelegate: (validator: ValidatorSDKType) => void;
}

function HallOfFameCards({fame, rows, logos, onDelegate}: HallOfFameCardsProps) {
    const {nativeAsset} = useAssets();
    const decimals = nativeAsset?.decimals ?? 6;

    return (
        <Flex as="section" direction="column" gap="16px" aria-label="Hall of Fame" data-testid="hall-of-fame">
            <Flex direction="column" gap="8px">
                <SectionHeader
                    title={<><chakra.span display="inline-flex" color="hg.accent" aria-hidden="true"><LuCrown size={20} /></chakra.span>Hall of Fame</>}
                />
                <chakra.p m="0" fontSize="14px" color="hg.text.secondary" maxW="760px" lineHeight="1.55" data-testid="hall-of-fame-rule">
                    {/* The closing words follow BZE Scan's intro (ui/src/components/validators/validators-page.tsx). */}
                    {hallOfFameRuleText(fame)} Staking with them spreads the voting power.
                </chakra.p>
            </Flex>

            <Grid {...cardsGrid}>
                {rows.map(({member, validator}) => {
                    const votingPower = uAmountToBigNumberAmount(new BigNumber(validator.tokens), decimals);
                    const moniker = validator.description?.moniker || truncateAddress(validator.operator_address);
                    return (
                        <HgCard
                            key={validator.operator_address}
                            interactive
                            px="20px"
                            py="18px"
                            display="flex"
                            flexDirection="column"
                            gap="14px"
                            minW="0"
                            data-testid="hall-of-fame-card"
                        >
                            <Flex align="center" justify="space-between" gap="10px">
                                <Flex align="center" gap="12px" minW="0">
                                    <ValidatorAvatar src={logos[validator.operator_address]} name={validator.description?.moniker} size="36px" />
                                    <chakra.strong fontSize="15px" whiteSpace="nowrap" overflow="hidden" textOverflow="ellipsis">
                                        {moniker}
                                    </chakra.strong>
                                </Flex>
                                <Button size="sm" {...softButton} flex="none" aria-label={`Delegate to ${moniker}`} onClick={() => onDelegate(validator)}>
                                    <LuArrowUpRight /> Delegate
                                </Button>
                            </Flex>

                            <InfoRow label="Voting power">{prettyAmount(votingPower)} {nativeAsset?.ticker}</InfoRow>
                            <InfoRow label="Commission">{formatCommissionRate(validator.commission?.commission_rates?.rate)}%</InfoRow>
                            <chakra.span fontSize="12px" color="hg.text.faint" data-testid="hall-of-fame-missed">
                                {hallOfFameMissedText(member, fame.rules)}
                            </chakra.span>
                        </HgCard>
                    );
                })}
            </Grid>
        </Flex>
    );
}
