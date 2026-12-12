"use client"

import React from 'react'
import { chakra, Flex, Text, VStack } from '@chakra-ui/react'
import { HgCard, type CreateDaoPanel } from '@bze/bze-ui-kit'

export interface YourDaoRow {
    label: string;
    value: React.ReactNode;
}

/**
 * The "Your DAO" panel beside the wizard on a wide screen (under the steps on a phone): the answers so
 * far, then what the wallet pays, from the flow's report.
 */
export function YourDaoPanel({ leading, panel }: { leading: YourDaoRow[]; panel?: CreateDaoPanel }) {
    const rows: YourDaoRow[] = [...leading, ...(panel?.rows ?? [])]
    return (
        <HgCard p="18px" data-testid="your-dao-panel">
            <VStack align="stretch" gap="12px">
                <chakra.h2 m="0" fontSize="12px" fontWeight="700" letterSpacing="0.08em" textTransform="uppercase" color="hg.text.faint">Your DAO</chakra.h2>
                {rows.length === 0 && <Text fontSize="14px" color="fg.muted">Your answers appear here as you go.</Text>}
                {rows.map(r => (
                    <Flex key={r.label} direction="column" gap="2px" data-testid="your-dao-row">
                        <chakra.span fontSize="12px" color="hg.text.faint">{r.label}</chakra.span>
                        <chakra.span fontSize="14px" fontWeight="600" overflowWrap="anywhere">{r.value}</chakra.span>
                    </Flex>
                ))}
                {panel?.pay && (
                    <VStack align="stretch" gap="4px" pt="10px" borderTopWidth="1px" borderColor="hg.hairline" data-testid="your-dao-pay">
                        <chakra.span fontSize="12px" fontWeight="700" letterSpacing="0.08em" textTransform="uppercase" color="hg.text.faint">You will pay</chakra.span>
                        <chakra.span fontSize="14px" fontWeight="600">{panel.pay.fee}</chakra.span>
                        <chakra.span fontSize="13px" color="fg.muted">
                            You hold {panel.pay.holds}{' '}
                            {panel.pay.enough === true && <chakra.span color="hg.success">✓ enough</chakra.span>}
                            {panel.pay.enough === false && <chakra.span color="hg.danger">not enough</chakra.span>}
                        </chakra.span>
                    </VStack>
                )}
            </VStack>
        </HgCard>
    )
}
