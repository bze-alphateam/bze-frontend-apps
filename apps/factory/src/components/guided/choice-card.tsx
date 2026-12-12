"use client"

import React from 'react'
import { chakra, VStack } from '@chakra-ui/react'

/**
 * One option of a guided step's radio group, as a card with a title and a line of text. Put the
 * cards inside an element with `role="radiogroup"` and an `aria-label`.
 */
export function ChoiceCard({ selected, title, text, onSelect }: { selected: boolean; title: string; text: string; onSelect: () => void }) {
    return (
        <chakra.button
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={onSelect}
            display="flex"
            alignItems="start"
            gap="12px"
            w="full"
            p="14px"
            textAlign="left"
            borderRadius="hg.md"
            borderWidth="1px"
            borderColor={selected ? 'app.solid/60' : 'hg.hairline'}
            bg={selected ? 'app.subtle' : 'hg.inset'}
            cursor="pointer"
            focusVisibleRing="outside"
        >
            <chakra.span
                aria-hidden
                mt="2px"
                boxSize="18px"
                flexShrink={0}
                display="inline-flex"
                alignItems="center"
                justifyContent="center"
                borderRadius="full"
                borderWidth="2px"
                borderColor={selected ? 'app.solid' : 'hg.hairline'}
            >
                {selected && <chakra.span boxSize="8px" borderRadius="full" bg="app.solid" />}
            </chakra.span>
            <VStack as="span" align="start" gap="2px" minW={0}>
                <chakra.span fontSize="15px" fontWeight="700">{title}</chakra.span>
                <chakra.span fontSize="14px" lineHeight="1.5" color="fg.muted">{text}</chakra.span>
            </VStack>
        </chakra.button>
    )
}
