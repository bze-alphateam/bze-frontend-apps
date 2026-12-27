// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { copyToClipboard } from './clipboard'

function setClipboard(value: unknown) {
    Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
}

describe('copyToClipboard', () => {
    afterEach(() => {
        Reflect.deleteProperty(navigator, 'clipboard')
    })

    it('writes the text and resolves true', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        setClipboard({ writeText })

        await expect(copyToClipboard('HASH')).resolves.toBe(true)
        expect(writeText).toHaveBeenCalledWith('HASH')
    })

    it('resolves false when the browser refuses the write', async () => {
        setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')) })

        await expect(copyToClipboard('HASH')).resolves.toBe(false)
    })

    it('resolves false when there is no clipboard API', async () => {
        setClipboard(undefined)

        await expect(copyToClipboard('HASH')).resolves.toBe(false)
    })
})
