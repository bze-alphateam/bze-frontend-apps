import { describe, expect, it, vi } from 'vitest'
import type { Dao } from '@bze/bze-ui-kit'
import { createDaoNameSearch, NAME_SEARCH_LIMIT, type DaoDirectory } from './dao-name-search'

const dao = (id: number, name: string, type = 'DAO_TYPE_STATIC_LIST') => ({ id: String(id), name, address: `bze1dao${id}`, type }) as unknown as Dao

const directory = (pages: Dao[][], over: Partial<DaoDirectory> = {}): DaoDirectory => ({
    getDaos: vi.fn(async (req) => {
        const i = req?.key ? Number(req.key) : 0
        return { items: pages[i], nextKey: i + 1 < pages.length ? String(i + 1) : null }
    }),
    getDaoByAddress: vi.fn(async () => null),
    ...over,
})

describe('createDaoNameSearch', () => {
    it('finds DAOs by part of the name, any case, across pages, with how they are governed', async () => {
        const search = createDaoNameSearch(directory([[dao(1, 'Hive Council')], [dao(2, 'Honey Stakers', 'DAO_TYPE_STAKE'), dao(3, 'Other')]]))
        const answer = await search.search('ho')
        expect(answer).toEqual({
            state: 'ok',
            items: [{ id: '2', name: 'Honey Stakers', address: 'bze1dao2', governed: 'Governed by stakers' }],
        })
        expect(await search.search('HIVE')).toMatchObject({ items: [{ name: 'Hive Council', governed: 'Governed by a member list' }] })
    })

    it('reads the list once, and caps the answer', async () => {
        const many = Array.from({ length: 20 }, (_, i) => dao(i, `Council ${i}`))
        const dir = directory([many])
        const search = createDaoNameSearch(dir)
        const answer = await search.search('council')
        expect(answer.state === 'ok' && answer.items).toHaveLength(NAME_SEARCH_LIMIT)
        await search.search('council 1')
        expect(dir.getDaos).toHaveBeenCalledTimes(1)
    })

    it('answers nothing under two letters, and unavailable when the list cannot be read (then retries)', async () => {
        const getDaos = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ items: [dao(1, 'Hive')], nextKey: null })
        const search = createDaoNameSearch(directory([[]], { getDaos }))
        expect(await search.search('h')).toEqual({ state: 'ok', items: [] })
        expect(getDaos).not.toHaveBeenCalled()
        expect(await search.search('hive')).toEqual({ state: 'unavailable' })
        expect(await search.search('hive')).toMatchObject({ state: 'ok', items: [{ name: 'Hive' }] })
    })

    it('byAddress names the DAO behind an account, and never throws', async () => {
        const search = createDaoNameSearch(directory([[]], { getDaoByAddress: vi.fn().mockResolvedValueOnce(dao(4, 'Hive')).mockRejectedValueOnce(new Error('x')) }))
        expect(await search.byAddress(' bze1dao4 ')).toMatchObject({ id: '4', name: 'Hive' })
        expect(await search.byAddress('bze1dao4')).toBeNull()
    })
})
