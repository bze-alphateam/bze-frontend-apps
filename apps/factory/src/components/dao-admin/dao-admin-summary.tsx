"use client"

import React from 'react'
import { Box, Text, VStack } from '@chakra-ui/react'
import { AppLink, getDaoApp, useAssets, validateBZEBech32Address } from '@bze/bze-ui-kit'
import type { Dao } from '@bze/bze-ui-kit'
import { daoControllerLine, daoLabel, daoPageHref, daoTypeLine } from '@/lib/dao-admin'
import { useDaoAdmin, useDaoController } from '@/hooks/useDaoAdmin'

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
 * What a DAO that is (or is about to become) a token's admin is: name and id, how it votes and, with
 * `showController`, who ultimately controls it. A failed controller lookup just omits that line.
 */
export function DaoAdminSummary({ dao, showController = false }: { dao: Dao; showController?: boolean }) {
    const tickerOf = useTickerOf()
    const control = useDaoController(showController ? dao : undefined)
    return (
        <VStack align="stretch" gap="2px" data-testid="dao-admin-summary">
            <Text fontSize="14px" fontWeight="600" overflowWrap="anywhere">{daoLabel(dao)}</Text>
            <Text fontSize="13px" color="fg.muted" data-testid="dao-admin-type">{daoTypeLine(dao, tickerOf)}</Text>
            {control && <Text fontSize="13px" color="fg.muted" data-testid="dao-admin-controller">{daoControllerLine(dao.address, control.controller, control.controllerDao)}</Text>}
        </VStack>
    )
}

/** The Permissions section's DAO details under the status line: how it votes, and the way to its page. */
export function DaoAdminDetails({ dao }: { dao: Dao }) {
    const tickerOf = useTickerOf()
    return (
        <Box mt="4px" data-testid="dao-admin-details">
            <Text fontSize="13px" color="fg.muted" data-testid="dao-admin-type">{daoTypeLine(dao, tickerOf)}</Text>
            <OpenDaoLink dao={dao} />
        </Box>
    )
}

/** Under an address field: the DAO line when the (valid) address is a DAO's account; nothing otherwise. */
export function DaoAddressNote({ address }: { address: string }) {
    const trimmed = address.trim()
    // An empty field has nothing to check yet.
    const { dao } = useDaoAdmin(trimmed !== '' && validateBZEBech32Address(trimmed).isValid ? trimmed : undefined)
    return dao ? <DaoAdminSummary dao={dao} showController /> : null
}
