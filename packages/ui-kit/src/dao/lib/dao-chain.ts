import {readDenomBrandKit} from '../../query/branding';
import {
    DaoModuleNotSupportedError, getDao, getDaoBallot, getDaoBallots, getDaoProposal, getDaoByAddress, getDaoController, getDaoParams, getDaoProposals,
    getDaoVotingPower, getDaosByAdmin, daoStakingRewardSource, daoDenomRewardSource,
} from '../../query/dao';
import {getAddressBalances} from '../../query/bank';
import {getDenomReward, getDenomRewardParticipations} from '../../query/denom_rewards';
import {getRestClient} from '../../query/client';
import {getDenomConfigInfo} from '../../query/denom_config';
import {getFactoryDenomAdmin, getFactoryDenomAuthority} from '../../query/factory';
import {getAllGranterGrants} from '../../query/authz';
import type {TokenControlChain} from './token-control';
import {getStakingRewardDenom} from '../../query/staking_reward_denom';
import {getAllSupplyMetadata} from '../../query/supply';
import {getDaoStakeSources, getTxEvents, getTxLanding} from '../../query/dao_sources';
import {getStakingRewardParticipantByAddress} from '../../query/rewards';
import {bze} from '@bze/bzejs';
import {PageRequest} from '@bze/bzejs/cosmos/base/query/v1beta1/pagination';
import {createDaoScanClient, browserScanGetter, type DaoScanClient} from './dao-scan';
import {createDaoPageScan} from './dao-page-scan';
import {createTreasuryScan, type TreasuryScan} from './treasury-activity';
import {loadTokenAuthorities, rememberAuthorities, type TokenAdminChain, type TokenAuthorities} from './dao-tokens';
import {createDaoProposalScan} from './dao-proposal-scan';
import {createCloseTimes} from './close-times';
import type {ProposalChain, ProposalDeps} from './proposal-loader';
import {DaoModuleUnsupported, type DaoViewChain, type DaoViewDeps} from './dao-view-loader';
import type {StakeSource} from './dao-voters';
import type {NominationChain} from './admin/nomination';
import {createRelationScan, type RelationChain, type RelationDeps} from './propose/relations';
import type {SubDaoDeps} from './dao-subdaos';
import {createDaoSearch, type DaoSearchClient} from './dao-search';
import type {SubDaoLookup} from './sub-dao-created';
import type {TokenDaoSetupDeps} from './token-dao-setup';
import {createSubDaoConsent, type SubDaoConsent} from './sub-dao-consent';
import type {ConsentedSubDaosServices} from './consented-sub-daos';
import {defaultDirectSubDaosServices} from '../../utils/dao/direct-sub-daos';

/** Scan's DAO list, one client for everything that reads it: it remembers once whether Scan runs its filters. */
export const liveDaoScan: DaoScanClient = createDaoScanClient(browserScanGetter);

const OPEN_PROPOSALS_LIMIT = 50;

/** The chain side of the DAO page. */
export const liveDaoViewChain: DaoViewChain = {
    async getDao(id) {
        try {
            return await getDao(id);
        } catch (e) {
            if (e instanceof DaoModuleNotSupportedError) throw new DaoModuleUnsupported();
            throw e;
        }
    },
    getParams: getDaoParams,
    getController: getDaoController,
    getDaoByAddress,
    getBalances: async (address) => (await getAddressBalances(address)).map((c) => ({denom: c.denom, amount: c.amount})),
    getOpenProposals: async (id) => (await getDaoProposals(id, ['VOTING'], {limit: OPEN_PROPOSALS_LIMIT})).items,
    async getStakeSources(electorate, daoAddress) {
        const client = await getRestClient();
        // What the DAO's own account stakes in its sources never votes, so it is read to be left out of the total.
        const [ownSr, ownDr] = await Promise.all([
            electorate.sr_ids.length > 0 ? getStakingRewardParticipantByAddress(daoAddress) : Promise.resolve({list: []}),
            electorate.dr_denom ? getDenomRewardParticipations(daoAddress) : Promise.resolve([]),
        ]);
        const sources: StakeSource[] = await Promise.all(electorate.sr_ids.map(async (rewardId): Promise<StakeSource> => {
            // The by-id read is made here (not through ui-kit's list helper) so a failure is thrown, not an empty list.
            const {staking_reward: reward} = await client.bze.rewards.stakingReward({rewardId});
            return {kind: 'sr', id: rewardId, stakingDenom: reward.staking_denom, lockDays: Number(reward.lock), staked: String(reward.staked_amount), own: String(ownSr.list.find((p) => p.reward_id === rewardId)?.amount ?? '0')};
        }));
        if (electorate.dr_denom) {
            const reward = await getDenomReward(electorate.dr_denom);
            if (!reward) throw new Error(`the Denom Reward of ${electorate.dr_denom} was not found`);
            sources.push({kind: 'dr', stakingDenom: reward.staking_denom, lockDays: Number(reward.lock), staked: String(reward.staked_amount), own: String(ownDr.find((p) => p.staking_denom === electorate.dr_denom)?.amount ?? '0')});
        }
        return sources;
    },
    getVotingPower: getDaoVotingPower,
};

/** The app's real collaborators for the DAO page. */
export const liveDaoViewDeps: DaoViewDeps = {
    chain: liveDaoViewChain,
    scan: createDaoPageScan(browserScanGetter),
};

/** What setting a token's DAO up reads. */
export const liveTokenDaoSetupDeps: TokenDaoSetupDeps = {
    getParams: getDaoParams,
    getSources: getDaoStakeSources,
    getDao,
    denomAdmin: getFactoryDenomAdmin,
    stakingRewardDenom: getStakingRewardDenom,
    scan: liveDaoScan,
    daoDetail: (id) => liveDaoViewDeps.scan.daoDetail(id),
    landing: getTxLanding,
    events: getTxEvents,
};

/** The DAO page's Treasury tab: Scan's activity of the DAO's account. */
export const liveTreasuryScan: TreasuryScan = createTreasuryScan(browserScanGetter);

/** The chain side of the proposal pages. */
export const liveProposalChain: ProposalChain = {
    async getProposal(id) {
        try {
            return await getDaoProposal(id);
        } catch (e) {
            if (e instanceof DaoModuleNotSupportedError) throw new DaoModuleUnsupported();
            throw e;
        }
    },
    getDao,
    getParams: getDaoParams,
    getBallot: getDaoBallot,
    getBallots: getDaoBallots,
    getVotingPower: getDaoVotingPower,
    getDaoProposals,
    async getStakingDenom(electorate) {
        if (electorate.dr_denom) return electorate.dr_denom;
        const [rewardId] = electorate.sr_ids;
        if (!rewardId) return null;
        const client = await getRestClient();
        const {staking_reward: reward} = await client.bze.rewards.stakingReward({rewardId});
        return reward.staking_denom;
    },
    async getStakes(address) {
        const client = await getRestClient();
        // Read here (not through ui-kit's list helper, which can answer an empty list on a failure), so a failed
        // read fails the whole answer: the "does not count" lines are then all left out, never only some of them.
        const [sr, dr] = await Promise.all([
            client.bze.rewards.stakingRewardParticipant(bze.rewards.QueryStakingRewardParticipantRequest.fromPartial({address, pagination: PageRequest.fromPartial({limit: BigInt(500)})})),
            getDenomRewardParticipations(address),
        ]);
        return [
            ...sr.list.map((p) => ({source: daoStakingRewardSource(p.reward_id), amount: String(p.amount)})),
            ...dr.map((p) => ({source: daoDenomRewardSource(p.staking_denom), amount: String(p.amount)})),
        ];
    },
};

/** At most this many key pages of a parent's DAOs are read to find what it created (50 each). */
const MAX_ADMIN_PAGES = 20;

/** Where the DAOs a proposal or an admin's run created are read back from: the node's copy of the transaction, else the parent's DAOs. */
export const liveSubDaoLookup: SubDaoLookup = {
    txEvents: getTxEvents,
    async daosByAdmin(admin) {
        const daos: Awaited<ReturnType<SubDaoLookup['daosByAdmin']>> = [];
        let key: string | undefined;
        for (let page = 0; page < MAX_ADMIN_PAGES; page++) {
            const {items, nextKey} = await getDaosByAdmin(admin, {limit: 50, ...(key ? {key} : {})});
            daos.push(...items);
            if (!nextKey) break;
            key = nextKey;
        }
        return daos;
    },
    getDao,
};

const liveProposalScan = createDaoProposalScan(browserScanGetter);

/** The chain's factory tokens and who administers them. The reads of ui-kit that answer a failure with a value throw here. */
export const liveTokenAdminChain: TokenAdminChain = {
    async allMetadata() {
        const metadata = await getAllSupplyMetadata();
        if (!metadata) throw new Error('the token metadata could not be read');
        return metadata;
    },
    async authority(denom) {
        const authority = await getFactoryDenomAuthority(denom);
        if (!authority) throw new Error(`the admin of ${denom} could not be read`);
        return {admin: authority.admin, mintable: authority.mintable};
    },
    async supply(denom) {
        const client = await getRestClient();
        return (await client.cosmos.bank.v1beta1.supplyOf({denom})).amount.amount;
    },
    async fees(denom) {
        // past the cache: what is not changed is sent back as it is read here
        const {status, communityPool, transferFee, gasSurcharge} = await getDenomConfigInfo(denom, {fresh: true});
        if (status !== 'ok') throw new Error(`the fees of ${denom} could not be read`);
        return {communityPool, transferFee, gasSurcharge};
    },
    brandKit: readDenomBrandKit,
};

/** Who administers what, remembered for a minute and shared by every page: opening the composer again does not list the tokens again. */
export const liveTokenAuthorities: TokenAuthorities = rememberAuthorities(() => loadTokenAuthorities(liveTokenAdminChain));

/** The app's real collaborators for the proposal pages. */
export const liveProposalDeps: ProposalDeps = {
    chain: liveProposalChain,
    scan: liveProposalScan,
    closeTimes: createCloseTimes(browserScanGetter, liveProposalScan),
    nominations: {getController: getDaoController, getDaoByAddress},
    subDaos: liveSubDaoLookup,
    async tokenMetadata(denom) {
        const client = await getRestClient();
        return (await client.cosmos.bank.v1beta1.denomMetadataByQueryString({denom})).metadata;
    },
    tokensChanged: () => liveTokenAuthorities.invalidate(),
    async treasury(address) {
        // read here, not through ui-kit's getAddressBalances, which answers an empty list on a failure:
        // an unread treasury must stay unknown, never look empty. One page of 500 denoms, as ui-kit asks.
        const client = await getRestClient();
        const {balances, pagination} = await client.cosmos.bank.v1beta1.spendableBalances({address, pagination: PageRequest.fromPartial({limit: BigInt(500)})});
        const next = pagination?.next_key;
        if (next && next.length > 0) throw new Error('the treasury holds more tokens than one page');
        return balances.map((c) => ({denom: c.denom, amount: c.amount}));
    },
};

/** The chain side of the composer's relations: the DAOs this DAO administers, and the sources it could vote with. */
export const liveRelationChain: RelationChain = {
    getDao,
    async getDaosByAdmin(admin, pageKey) {
        const {items, nextKey} = await getDaosByAdmin(admin, {limit: 50, ...(pageKey ? {key: pageKey} : {})});
        return {items, nextKey};
    },
    getBalances: liveDaoViewChain.getBalances,
    async getStakeOptions(address) {
        const [sources, ownSr, ownDr] = await Promise.all([
            getDaoStakeSources(),
            getStakingRewardParticipantByAddress(address),
            getDenomRewardParticipations(address),
        ]);
        return sources.map((source) => ({
            ...source,
            own: String((source.kind === 'sr'
                ? ownSr.list.find((p) => p.reward_id === source.id)?.amount
                : ownDr.find((p) => p.staking_denom === source.id)?.amount) ?? '0'),
        }));
    },
};

/** The DAO page's SubDAOs list: the chain's DAOs by admin, and Scan's detail for their open counts. */
export const liveSubDaoDeps: SubDaoDeps = {
    chain: {getDaosByAdmin: (admin, pageKey) => liveRelationChain.getDaosByAdmin(admin, pageKey)},
    scan: liveDaoScan,
};

/** Whether a DAO's admin created or accepted it; one for every page, so a creation is read once. */
export const liveSubDaoConsent: SubDaoConsent = createSubDaoConsent({
    history: liveDaoViewDeps.scan.history,
    proposal: (id) => liveProposalScan.detail(id),
});

/** The sub-DAOs a DAO created or accepted. */
export const liveConsentedSubDaos: ConsentedSubDaosServices = {...defaultDirectSubDaosServices, consent: liveSubDaoConsent};

export const liveRelationDeps: RelationDeps = {
    chain: liveRelationChain,
    scan: createRelationScan(browserScanGetter),
    tokens: liveTokenAdminChain,
    authorities: liveTokenAuthorities,
};

/** The chain reads that tell whether a nomination is still valid (the nominated DAO's admin chain). */
export const liveNominationChain: NominationChain = {
    getController: getDaoController,
    getDaoByAddress,
};

/** The nominee fields' DAO name search (Scan) and address lookup (chain). */
export const liveDaoSearch: DaoSearchClient = createDaoSearch(liveDaoScan, {getDaoByAddress});

/** The fresh chain reads of the token-control check (BFE-106): no read here answers from a cache. */
export const liveTokenControlChain: TokenControlChain = {
    async authority(denom) {
        const authority = await getFactoryDenomAuthority(denom);
        return authority ? {admin: authority.admin, mintable: authority.mintable} : undefined;
    },
    daoByAddress: getDaoByAddress,
    controller: getDaoController,
    granterGrants: getAllGranterGrants,
    stakingDenom: getStakingRewardDenom,
};
