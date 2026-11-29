"use client"

import React from 'react'
import { type DaoCreated, getDaoApp, getExplorerTxURL } from '@bze/bze-ui-kit'
import { DoneScreen } from '@/components/done'
import { useReturnTo } from '@/components/guided'
import { daoPageHref } from '@/lib/dao-admin'

/** The Done screen of a new member-list DAO: it is live, open it in the DAO app. No token to hand over. */
export function MemberDaoDone({ created }: { created: DaoCreated }) {
    const returnTo = useReturnTo()
    return (
        <DoneScreen
            avatar={{ ticker: 'DAO' }}
            title="Your DAO is **live**."
            text={`Its voters are the members you listed, one vote each. The DAO is number ${created.id}.`}
            links={[
                { label: 'Open the DAO', href: daoPageHref(getDaoApp().href, created.id), app: 'dao' },
                { label: 'Explorer', href: getExplorerTxURL(created.txHash), app: 'explorer' },
            ]}
            subject="your DAO"
            back={returnTo}
        />
    )
}
