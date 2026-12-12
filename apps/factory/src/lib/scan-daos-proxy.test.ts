import { describe, expect, it, vi } from 'vitest'
import { createScanDaosHandler, type Fetcher } from './scan-daos-proxy'

const answer = (status: number, body: unknown) => vi.fn<Fetcher>(async () => new Response(JSON.stringify(body), { status }))
const get = (handler: ReturnType<typeof createScanDaosHandler>, query: string) => handler.GET(new Request(`https://factory.test/api/scan/daos${query}`))

describe('createScanDaosHandler', () => {
    it('forwards only q, limit and member to Scan, never anything else', async () => {
        const fetcher = answer(200, { items: [] })
        const res = await get(createScanDaosHandler({ baseUrl: 'https://scan.test/', fetcher }), '?q=hive&limit=8&admin=bze1x&page=3')
        expect(res.status).toBe(200)
        expect(fetcher.mock.calls[0][0]).toBe('https://scan.test/api/v1/daos?q=hive&limit=8')
    })

    it('passes a 400 through (the probe reads it), and turns any other failure into 502', async () => {
        expect((await get(createScanDaosHandler({ baseUrl: 'https://scan.test', fetcher: answer(400, { error: 'bad member' }) }), '?member=x')).status).toBe(400)
        expect((await get(createScanDaosHandler({ baseUrl: 'https://scan.test', fetcher: answer(500, {}) }), '?q=hive')).status).toBe(502)
        const down = vi.fn<Fetcher>(async () => { throw new Error('refused') })
        expect((await get(createScanDaosHandler({ baseUrl: 'https://scan.test', fetcher: down }), '?q=hive')).status).toBe(502)
    })
})
