"use client"

import React from 'react'
import { Box, Button, HStack, Text, VStack } from '@chakra-ui/react'
import { AppLink, getDaoApp, tokenControlText, useAssets, useDaoAdminControl, useTokenControl, validateBZEBech32Address } from '@bze/bze-ui-kit'
import type { Dao, TokenControl } from '@bze/bze-ui-kit'
import { daoLabel, daoPageHref, daoTypeLine } from '@/lib/dao-admin'
import { useDaoAdmin } from '@/hooks/useDaoAdmin'

/** The staked token's ticker for a stake DAO's type line. */
function useTickerOf() {
    const { assets } = useAssets()
    return (denom: string) => assets?.find(a => a.denom === denom)?.ticker
}

/** The DAO's page in the DAO app. */
export function OpenDaoLink({ dao }: { dao: Pick<Dao, 'id' | 'name'> }) {
    return <AppLink app="dao" href={daoPageHref(getDaoApp().href, dao.id)} aria-label={`Open DAO ${dao.name}`} flush>DAO</AppLink>
}

/**
 * The shared check's one line on who can change the token (BFE-106): orange when one address can act
 * without a vote, muted otherwise; a failed check says so, with a retry, and is never left out.
 * Nothing while the check runs.
 */
export function TokenControlLine({ control, ticker, onRetry, testId }: { control: TokenControl | undefined; ticker: string; onRetry: () => void; testId: string }) {
    const tickerOf = useTickerOf()
    if (!control) return null
    const text = tokenControlText(control, ticker, tickerOf)
    return (
        <HStack gap="8px" align="baseline" flexWrap="wrap" data-testid={testId} data-kind={control.kind}>
            <Text fontSize="13px" color={text.tone === 'warning' ? 'hg.warning.text' : 'fg.muted'}>{text.line}</Text>
            {control.kind === 'unknown' && (
                <Button variant="plain" size="xs" h="auto" p="0" color="hg.link" onClick={onRetry}>Retry</Button>
            )}
        </HStack>
    )
}

/**
 * What a DAO that is (or is about to become) a token's admin is: name and id, how it votes and, with
 * `showController`, whether one address can act for it without a vote: the shared check, worded for
 * the token's `mintable`, so it waits while that is unknown.
 */
export function DaoAdminSummary({ dao, showController = false, ticker = 'the token', mintable, mintableFailed }: {
    dao: Dao;
    showController?: boolean;
    ticker?: string;
    mintable: boolean | undefined;
    /** The token's minting flag could not be read: the check says so, and Retry calls this to read it again. */
    mintableFailed?: () => void;
}) {
    const tickerOf = useTickerOf()
    const { control: checked, retry: retryCheck } = useDaoAdminControl(showController && mintable !== undefined ? dao : undefined, mintable ?? false)
    const readAgain = showController && mintable === undefined ? mintableFailed : undefined
    const control = readAgain ? { kind: 'unknown' as const, dao: { id: dao.id, name: dao.name } } : checked
    const retry = readAgain ?? retryCheck
    return (
        <VStack align="stretch" gap="2px" data-testid="dao-admin-summary">
            <Text fontSize="14px" fontWeight="600" overflowWrap="anywhere">{daoLabel(dao)}</Text>
            <Text fontSize="13px" color="fg.muted" data-testid="dao-admin-type">{daoTypeLine(dao, tickerOf)}</Text>
            <TokenControlLine control={control && { ...control, admin: dao.address, mintable: mintable ?? false }} ticker={ticker} onRetry={retry} testId="dao-admin-controller" />
        </VStack>
    )
}

/** The Permissions section's DAO details under the status line: how it votes, who can change the token, and the way to its page. */
export function DaoAdminDetails({ dao, denom, ticker }: { dao: Dao; denom: string; ticker: string }) {
    const tickerOf = useTickerOf()
    const { control, retry } = useTokenControl(denom)
    return (
        <Box mt="4px" data-testid="dao-admin-details">
            <Text fontSize="13px" color="fg.muted" data-testid="dao-admin-type">{daoTypeLine(dao, tickerOf)}</Text>
            <TokenControlLine control={control} ticker={ticker} onRetry={retry} testId="dao-admin-control" />
            <OpenDaoLink dao={dao} />
        </Box>
    )
}

/** Under an address field: the DAO line when the (valid) address is a DAO's account; nothing otherwise. */
export function DaoAddressNote({ address }: { address: string }) {
    const trimmed = address.trim()
    // An empty field has nothing to check yet.
    const { dao } = useDaoAdmin(trimmed !== '' && validateBZEBech32Address(trimmed).isValid ? trimmed : undefined)
    // a token being created can still mint
    return dao ? <DaoAdminSummary dao={dao} showController mintable /> : null
}
