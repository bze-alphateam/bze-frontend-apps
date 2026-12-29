import type {Dao} from '../../types/dao';
import {type DirectSubDaosServices, loadDirectSubDaos} from '../../utils/dao/direct-sub-daos';
import {consentedOnly, type SubDaoConsent} from './sub-dao-consent';

export interface ConsentedSubDaosServices extends DirectSubDaosServices {
    consent: SubDaoConsent;
}

/**
 * The direct sub-DAOs `dao` created or accepted: `loadDirectSubDaos` without the DAOs that only name it as their
 * admin and the ones BZE Scan has not indexed yet. Throws when a read fails, never a list cut short by it.
 */
export const loadConsentedSubDaos = async (dao: Pick<Dao, 'address'>, services: ConsentedSubDaosServices): Promise<Dao[]> =>
    consentedOnly(await loadDirectSubDaos(dao, services), dao.address, services.consent);
