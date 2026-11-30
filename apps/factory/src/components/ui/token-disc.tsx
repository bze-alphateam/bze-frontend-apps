"use client"

import React, { useEffect, useState } from 'react'
import { chakra } from '@chakra-ui/react'
import { TOKEN_LOGO_PLACEHOLDER } from '@bze/bze-ui-kit'

/**
 * A token's logo in a list row: the token's own logo, or, when it has none (empty, or the generic
 * placeholder image) or the image fails to load, a letter disc in the app tint. The generic
 * placeholder is never drawn: it is what left an empty gap in the token lists.
 */
export function TokenDisc({ logo, ticker, size = 32 }: { logo?: string; ticker: string; size?: number }) {
    const real = logo && logo !== TOKEN_LOGO_PLACEHOLDER ? logo : undefined
    const [failed, setFailed] = useState(false)
    useEffect(() => setFailed(false), [real])
    const box = { flex: 'none', w: `${size}px`, h: `${size}px`, borderRadius: 'full', overflow: 'hidden' } as const

    if (real && !failed) {
        return (
            <chakra.span {...box} display="inline-flex" bg="hg.inset">
                <chakra.img src={real} alt={`${ticker} logo`} w="full" h="full" objectFit="contain" onError={() => setFailed(true)} />
            </chakra.span>
        )
    }
    return (
        <chakra.span {...box} display="inline-flex" alignItems="center" justifyContent="center" bg="app.subtle" color="app.fg" fontSize={`${Math.round(size * 0.42)}px`} fontWeight="700" aria-hidden data-testid="token-letter-disc">
            {(ticker.charAt(0) || '?').toUpperCase()}
        </chakra.span>
    )
}
