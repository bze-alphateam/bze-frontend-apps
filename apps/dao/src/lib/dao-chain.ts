import {
    getDao, getDaos, getDaosByAdmin, getDenomRewardParticipations, getStakingRewardParticipantByAddress, isDaoModuleSupported, liveDaoScan,
} from '@bze/bze-ui-kit';
import type {DaoChain, DaoDeps} from './dao-loader';

// The app's composition root. The collaborators of the DAO, proposal and composer pages are ui-kit's (shared with the
// other apps that show a DAO); the home page's own are built here.
export {
    liveDaoSearch, liveDaoViewDeps, liveNominationChain, liveProposalDeps, liveRelationDeps, liveSubDaoDeps, liveSubDaoLookup, liveTreasuryScan,
} from '@bze/bze-ui-kit';

/** The chain side of the loaders: ui-kit's x/dao and x/rewards queries. */
export const liveDaoChain: DaoChain = {
    isSupported: isDaoModuleSupported,
    getDaos,
    getDaosByAdmin,
    getDao,
    stakingRewardParticipations: async (address) => (await getStakingRewardParticipantByAddress(address)).list,
    denomRewardParticipations: getDenomRewardParticipations,
};

/** The app's real collaborators, built once (the composition root of the home page). */
export const liveDaoDeps: DaoDeps = {
    scan: liveDaoScan,
    chain: liveDaoChain,
};
