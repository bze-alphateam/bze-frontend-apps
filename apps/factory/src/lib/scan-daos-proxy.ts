// Server side: the Factory's `/api/scan/daos` route forwards the DAO name search to BZE Scan's API
// (Scan sends no CORS headers for the apps). Only `q`, `limit` and `member` are forwarded: `member` is
// there for the probe that tells a Scan with filters from one that ignores them.

export type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<Response>

export interface ScanDaosProxyOptions {
    /** BZE Scan's base URL (no trailing slash needed). */
    baseUrl: string;
    fetcher?: Fetcher;
    timeoutMs?: number;
}

const PARAMS = ['q', 'limit', 'member']
const json = (body: string, status: number) =>
    new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

export function createScanDaosHandler(options: ScanDaosProxyOptions) {
    const baseUrl = options.baseUrl.replace(/\/+$/, '')
    const fetcher: Fetcher = options.fetcher ?? ((url, init) => fetch(url, init))
    const timeoutMs = options.timeoutMs ?? 8_000

    const GET = async (req: Request): Promise<Response> => {
        const incoming = new URL(req.url).searchParams
        const query = new URLSearchParams()
        for (const key of PARAMS) {
            const value = incoming.get(key)
            if (value) query.append(key, value)
        }
        const target = `${baseUrl}/api/v1/daos${query.size ? `?${query}` : ''}`
        let response: Response
        let text: string
        try {
            response = await fetcher(target, { signal: AbortSignal.timeout(timeoutMs) })
            text = await response.text()
        } catch {
            return json('{"error":"BZE Scan unavailable"}', 502)
        }
        // 400 is Scan refusing the request (an invalid address): the probe reads it
        if (!response.ok) return json(text, response.status === 400 ? 400 : 502)
        return json(text, 200)
    }
    return { GET }
}
