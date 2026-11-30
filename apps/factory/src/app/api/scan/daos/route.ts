import { createScanDaosHandler } from '@/lib/scan-daos-proxy'

export const { GET } = createScanDaosHandler({ baseUrl: process.env.NEXT_PUBLIC_EXPLORER_URL || 'https://explorer.getbze.com' })
