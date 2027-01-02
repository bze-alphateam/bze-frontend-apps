'use client'

import { useEffect, useRef, useState } from 'react'
import { useDaoAdmin as useSharedDaoAdmin, useDaoAdmins as useSharedDaoAdmins } from '@bze/bze-ui-kit'
import { defaultDaoAdminServices, type DaoAdminServices } from '@/lib/dao-admin'

/**
 * DAO-admin lookups for a set of addresses: the token page asks for one, "Created by you" for the admins
 * of the wallet's own tokens. The lookup is ui-kit's, shared with the DEX; only the default queries are the Factory's.
 */
export function useDaoAdmins(addresses: ReadonlyArray<string | undefined>, services: DaoAdminServices = defaultDaoAdminServices) {
    return useSharedDaoAdmins(addresses, services)
}

/** The DAO behind one address, when the address is a DAO's account. */
export function useDaoAdmin(address: string | undefined, services: DaoAdminServices = defaultDaoAdminServices) {
    return useSharedDaoAdmin(address, services)
}

/** The latest `services`, read by effects that must not run again when a caller passes a new object each render. */
function useLatestServices(services: DaoAdminServices) {
    const ref = useRef(services)
    useEffect(() => {
        ref.current = services
    }, [services])
    return ref
}

/** Whether the node runs x/dao; undefined until known and when the check failed. */
export function useDaoModuleSupported(services: DaoAdminServices = defaultDaoAdminServices): boolean | undefined {
    const [supported, setSupported] = useState<boolean | undefined>(undefined)
    const servicesRef = useLatestServices(services)
    useEffect(() => {
        let cancelled = false
        servicesRef.current.isSupported().then(
            (v) => { if (!cancelled) setSupported(v) },
            () => { if (!cancelled) setSupported(undefined) },
        )
        return () => { cancelled = true }
    }, [servicesRef])
    return supported
}
