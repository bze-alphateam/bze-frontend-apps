import {describe, expect, it, vi} from 'vitest';
import type {Dao} from '../../types/dao';
import type {DaoStakeSource} from '../../utils/dao/create-sources';
import {PARAMS} from '../test/composer-fixtures';
import {pageDao} from '../test/dao-page-fixtures';
import {buildChangeTokenAdminMsg, handOverTarget, loadTokenDaoSetup, tokenDaoCreateBlocker, type TokenDaoSetupDeps} from './token-dao-setup';

const HONEY = 'factory/bze1creator/honey';
const CREATOR = 'bze1creator';
const HASH = 'A'.repeat(64);

const pool: DaoStakeSource = {kind: 'dr', id: HONEY, stakingDenom: HONEY, lock: 7, staked: '100'};
const program: DaoStakeSource = {kind: 'sr', id: '12', stakingDenom: HONEY, lock: 14, staked: '0'};
const other: DaoStakeSource = {kind: 'sr', id: '13', stakingDenom: 'ubze', lock: 14, staked: '5'};

const honeyDao = (id: string, over: Partial<Dao> = {}): Dao =>
    pageDao({id, address: `bze1dao${id}`, admin: `bze1dao${id}`, type: 'DAO_TYPE_STAKE', members: [], electorate: {sr_ids: ['12'], dr_denom: HONEY}, ...over});

const created = (id: string) => [{type: 'bze.dao.EventDaoCreated', attributes: [{key: 'id', value: `"${id}"`}, {key: 'address', value: `"bze1dao${id}"`}]}];

/** The chain and Scan with these DAOs, all made by `CREATOR` unless `creators` says otherwise. */
const world = (daos: Dao[], over: Partial<TokenDaoSetupDeps> = {}, creators: Record<string, string> = {}): TokenDaoSetupDeps => ({
    getParams: async () => PARAMS,
    getSources: async () => [pool, program, other],
    getDao: async (id) => daos.find((dao) => dao.id === id) ?? null,
    denomAdmin: async () => CREATOR,
    stakingRewardDenom: async () => HONEY,
    scan: {
        filtersSupported: async () => 'yes',
        listDaos: vi.fn(async () => ({
            items: daos.map((dao) => ({
                id: Number(dao.id), name: dao.name, type: 'stake', address: dao.address, admin: dao.admin, self_governed: dao.admin === dao.address, created_time: null, proposals_open: 0,
            })),
            next_cursor: null, supported: true, total: null,
        })),
    },
    daoDetail: async (id) => ({creator: creators[id] ?? CREATOR}),
    landing: async () => 'notfound',
    events: async () => [],
    ...over,
});
const load = (deps: TokenDaoSetupDeps, sentHash: string | null = null) => loadTokenDaoSetup({denom: HONEY, creator: CREATOR, sentHash}, deps);
const down = async (): Promise<never> => { throw new Error('down'); };

describe('loadTokenDaoSetup', () => {
    it("has the token's own sources and no DAO when the wallet made none", async () => {
        const deps = world([]);
        expect(await load(deps)).toEqual({params: PARAMS, sources: [pool, program], unfinished: null, pendingHash: null, refusedHash: null});
        expect(deps.scan.listDaos).toHaveBeenCalledWith({type: 'stake', sources: [`dr/${HONEY}`, 'sr/12'], limit: 100, cursor: null});
    });

    it('finds the newest DAO the wallet made that can run the token', async () => {
        const daos = [honeyDao('3'), honeyDao('5'), honeyDao('6'), honeyDao('7', {admin: 'bze1someone'}), honeyDao('8', {electorate: {sr_ids: [], dr_denom: 'ubze'}})];
        expect((await load(world(daos, {}, {6: 'bze1someone'}))).unfinished?.id).toBe('5');
    });

    it('reads every page of the list', async () => {
        const deps = world([honeyDao('5')]);
        const page = await deps.scan.listDaos({});
        const listDaos = vi.fn().mockResolvedValueOnce({...page, items: [], next_cursor: 'next'}).mockResolvedValueOnce(page);
        expect((await load({...deps, scan: {...deps.scan, listDaos}})).unfinished?.id).toBe('5');
        expect(listDaos.mock.calls[1][0]).toMatchObject({cursor: 'next'});
    });

    it('takes the DAO of the remembered transaction without asking Scan', async () => {
        const deps = world([honeyDao('9')], {landing: async () => 'landed', events: async () => created('9'), daoDetail: down});
        expect((await load(deps, HASH)).unfinished?.id).toBe('9');
        expect(deps.scan.listDaos).not.toHaveBeenCalled();
    });

    it('keeps a transaction the node does not know as pending, also while Scan is down', async () => {
        expect(await load(world([]), HASH)).toMatchObject({unfinished: null, pendingHash: HASH});
        expect(await load(world([], {scan: {filtersSupported: async () => 'unknown', listDaos: down}}), HASH)).toMatchObject({unfinished: null, pendingHash: HASH});
    });

    it('says when the chain refused the remembered transaction', async () => {
        expect(await load(world([], {landing: async () => 'failed'}), HASH)).toMatchObject({unfinished: null, pendingHash: null, refusedHash: HASH});
    });

    it.each<[string, Partial<TokenDaoSetupDeps>, string | null]>([
        ['Scan is down', {scan: {filtersSupported: async () => 'yes', listDaos: down}}, null],
        ['Scan ignores the filters', {scan: {filtersSupported: async () => 'no', listDaos: down}}, null],
        ['the created DAO cannot be read yet', {landing: async () => 'landed', events: async () => created('9')}, HASH],
        ['the sources cannot be read', {getSources: down}, null],
    ])('throws rather than say "no DAO" when %s', async (_, over, hash) => {
        await expect(load(world([], over), hash)).rejects.toThrow();
    });
});

describe('tokenDaoCreateBlocker', () => {
    const blocker = (deps: TokenDaoSetupDeps, sentHash: () => string | null = () => null) => tokenDaoCreateBlocker({denom: HONEY, wallet: CREATOR, sentHash}, deps);

    it('lets the admin create a DAO when there is none, also after a refused one', async () => {
        expect(await blocker(world([]))).toBeNull();
        expect(await blocker(world([], {landing: async () => 'failed'}), () => HASH)).toBeNull();
    });

    it.each<[string, TokenDaoSetupDeps, string | null, string]>([
        ['another admin', world([], {denomAdmin: async () => 'bze1someone'}), null, 'not-admin'],
        ['another admin while Scan is down', world([], {denomAdmin: async () => 'bze1someone', getSources: down}), null, 'not-admin'],
        ['a DAO already created', world([honeyDao('5')]), null, 'exists'],
        ['a transaction on its way', world([]), HASH, 'exists'],
        ['an unread admin', world([], {denomAdmin: async () => undefined}), null, 'unread'],
        ['an admin read that fails', world([], {denomAdmin: down}), null, 'unread'],
        ['a failed look-up', world([], {getSources: down}), null, 'unread'],
    ])('stops at %s', async (_, deps, hash, expected) => {
        expect(await blocker(deps, () => hash)).toBe(expected);
    });

    it('sees a transaction another tab sends during the look-up', async () => {
        let hash: string | null = null;
        const deps = world([], {getSources: async () => { hash = HASH; return [pool]; }});
        expect(await blocker(deps, () => hash)).toBe('exists');
    });
});

describe('handOverTarget', () => {
    const target = (deps: TokenDaoSetupDeps) => handOverTarget({denom: HONEY, wallet: CREATOR, daoId: '5'}, deps);

    it("is the DAO's account as the chain has it", async () => {
        expect(await target(world([honeyDao('5')]))).toEqual({address: 'bze1dao5'});
    });

    it.each<[string, TokenDaoSetupDeps, string]>([
        ['another admin', world([honeyDao('5')], {denomAdmin: async () => 'bze1someone'}), "This wallet is no longer the token's admin."],
        ['an unread admin', world([honeyDao('5')], {denomAdmin: async () => undefined}), "The token's admin could not be read. Try again in a moment."],
        ['a DAO someone else controls', world([honeyDao('5', {admin: 'bze1someone'})]), "This DAO is not run by the token's stakers any more."],
        ['no such DAO', world([]), "This DAO is not run by the token's stakers any more."],
        ['a failed read', world([], {getDao: down}), 'The DAO could not be checked. Try again in a moment.'],
    ])('refuses with %s', async (_, deps, error) => {
        expect(await target(deps)).toEqual({error});
    });
});

it('builds the message that changes the admin', () => {
    expect(buildChangeTokenAdminMsg({creator: CREATOR, denom: HONEY, newAdmin: 'bze1dao5'}))
        .toEqual({typeUrl: '/bze.tokenfactory.MsgChangeAdmin', value: {creator: CREATOR, denom: HONEY, newAdmin: 'bze1dao5'}});
});
