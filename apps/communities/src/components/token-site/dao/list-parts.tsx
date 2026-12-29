'use client';

import React from "react";
import {Box, type BoxProps, chakra, Flex} from "@chakra-ui/react";
import {LuChevronDown} from "react-icons/lu";
import {clampPage, cursorCount, type PagedListView, type PagedPage, rangeCount} from "@bze/bze-ui-kit";

import {TsButton, TsInset, ts} from "../kit";
import {Muted} from "./bits";

// The filters and the footer the lists of the DAO page share.

interface FilterSelectProps {
    /** The accessible name; the list shows no labels. */
    label: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
}

/** A select of a list's filters. */
export function FilterSelect({label, value, options, onChange}: FilterSelectProps) {
    return (
        <Box position="relative" flex="1 1 150px" minW="0">
            <chakra.select
                aria-label={label}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                w="100%"
                minH="44px"
                pl="14px"
                pr="36px"
                font="inherit"
                fontSize="15px"
                color={ts.fg}
                bg={ts.inset}
                borderWidth="1px"
                borderStyle="solid"
                borderColor={ts.borderStrong}
                borderRadius="12px"
                appearance="none"
                textOverflow="ellipsis"
                cursor="pointer"
                _focusVisible={{outline: `2px solid ${ts.pri}`, outlineOffset: "2px"}}
                // The platform's option list keeps the text colour on its own background: paint both.
                css={{"& option": {backgroundColor: ts.bg, color: ts.fg}}}
            >
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </chakra.select>
            <Box as="span" aria-hidden="true" position="absolute" right="12px" top="50%" transform="translateY(-50%)" color={ts.muted} pointerEvents="none">
                <LuChevronDown size={16}/>
            </Box>
        </Box>
    );
}

export function FilterSwitch({label, hideLabel, checked, onChange}: { label: string; /** The label is only its accessible name. */ hideLabel?: boolean; checked: boolean; onChange: (checked: boolean) => void }) {
    return (
        <Flex align="center" gap="10px" minH="44px" fontSize="14px">
            <chakra.button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={label}
                onClick={() => onChange(!checked)}
                position="relative"
                flex="none"
                w="44px"
                h="26px"
                p="0"
                border="0"
                borderRadius="999px"
                bg={checked ? ts.gradient : ts.borderStrong}
                cursor="pointer"
                _focusVisible={{outline: `2px solid ${ts.fg}`, outlineOffset: "2px"}}
            >
                <Box
                    as="span"
                    aria-hidden="true"
                    position="absolute"
                    top="3px"
                    left={checked ? "21px" : "3px"}
                    w="20px"
                    h="20px"
                    borderRadius="50%"
                    bg={checked ? ts.onPri : ts.bg}
                    transition="left 0.15s"
                />
            </chakra.button>
            {!hideLabel && <span aria-hidden="true">{label}</span>}
        </Flex>
    );
}

interface FilterGroupProps<T extends string> {
    label: string;
    value: T;
    /** `count` follows the label; null while it isn't known. */
    options: { value: T; label: string; count: number | null }[];
    onChange: (value: T) => void;
}

/** "Active 1", or "Active" while the count isn't known. */
export const withCount = (label: string, count: number | null): string => (count === null ? label : `${label} ${count.toLocaleString("en-US")}`);

/** A list's filter as a row of buttons on an inset track, the picked one raised. It scrolls when it doesn't fit. */
export function FilterGroup<T extends string>({label, value, options, onChange, ...props}: FilterGroupProps<T> & Omit<BoxProps, "onChange">) {
    return (
        <TsInset role="group" aria-label={label} display="flex" gap="4px" p="4px" overflowX="auto" {...props}>
            {options.map((option) => {
                const selected = option.value === value;
                return (
                    <chakra.button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onChange(option.value)}
                        flex="1 0 auto"
                        font="inherit"
                        fontSize="14px"
                        lineHeight="1.2"
                        fontWeight={selected ? 700 : 600}
                        minH={{base: "44px", md: "40px"}}
                        px="14px"
                        border="0"
                        borderRadius="10px"
                        whiteSpace="nowrap"
                        cursor="pointer"
                        color={selected ? ts.fg : ts.muted}
                        bg={selected ? ts.card : "transparent"}
                        boxShadow={selected ? `0 0 0 1px ${ts.borderStrong}` : undefined}
                        _focusVisible={{outline: `2px solid ${ts.fg}`, outlineOffset: "-2px"}}
                    >
                        {withCount(option.label, option.count)}
                    </chakra.button>
                );
            })}
        </TsInset>
    );
}

interface ListFooterProps {
    count: string;
    hasPrev: boolean;
    hasNext: boolean;
    onPrev: () => void;
    onNext: () => void;
}

interface ListWords {
    /** The page asked for. */
    page: number;
    pageSize: number;
    one: string;
    many: string;
}

/** A paged list's footer: numbered while the list has a total, else forward and back only. */
export function footerOf<P extends PagedPage<unknown, string>, R extends { state: string }>(
    list: PagedListView<P, R>,
    {page: asked, pageSize, one, many}: ListWords,
    onPage: (page: number) => void,
): ListFooterProps {
    if (list.mode !== "pages" || list.pages === null) {
        return {count: cursorCount(list.page), hasPrev: list.hasPrev, hasNext: list.hasNext, onPrev: list.goPrev, onNext: list.goNext};
    }

    const page = clampPage(asked, list.pages);
    return {
        count: rangeCount({page, pageSize, rows: list.items.length, total: list.total ?? 0, one, many}),
        hasPrev: page > 1,
        hasNext: page < list.pages,
        onPrev: () => onPage(page - 1),
        onNext: () => onPage(page + 1),
    };
}

/** How much of a list is shown, and the way to the rest. */
export function ListFooter({count, hasPrev, hasNext, onPrev, onNext}: ListFooterProps) {
    return (
        <Flex wrap="wrap" align="center" justify="space-between" gap="12px">
            <Muted>{count}</Muted>
            {(hasPrev || hasNext) && (
                <Flex gap="8px">
                    <TsButton variant="ghost" disabled={!hasPrev} onClick={onPrev}>Previous</TsButton>
                    <TsButton variant="ghost" disabled={!hasNext} onClick={onNext}>Next</TsButton>
                </Flex>
            )}
        </Flex>
    );
}
