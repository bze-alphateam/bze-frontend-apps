import {describe, expect, it} from "vitest";
import {CREATE_SUB_DAO_ID, ELECTORATE_ID, MEMBERS_ID, PAY_ID, SUB_EXECUTE_ID, type SubDao} from "@bze/bze-ui-kit";

import {CREW, GRANTS} from "@/test-support/dao";

import {EMPTY_START, manageStart, parseProposeStart, PAYMENT_START, SUB_DAO_START, votersStart} from "./propose-start";

const subDaos: SubDao[] = [CREW, GRANTS].map((dao) => ({dao, treasury: [], sources: []}));

describe("what a new proposal starts with", () => {
    it("opens the form of a payment or of a new SubDAO", () => {
        expect(parseProposeStart(PAYMENT_START, subDaos)).toEqual({pick: {type: PAY_ID}, inner: null});
        expect(parseProposeStart(SUB_DAO_START, subDaos)).toEqual({pick: {type: CREATE_SUB_DAO_ID}, inner: null});
    });

    it("acts for a SubDAO, or changes who votes in it", () => {
        const pick = (daoId: string) => ({type: SUB_EXECUTE_ID, fields: {daoId, inner: ""}});
        expect(parseProposeStart(manageStart(CREW.id), subDaos)).toEqual({pick: pick(CREW.id), inner: null});
        expect(parseProposeStart(votersStart(GRANTS.id), subDaos)).toEqual({pick: pick(GRANTS.id), inner: ELECTORATE_ID});
        expect(parseProposeStart(votersStart(CREW.id), subDaos)).toEqual({pick: pick(CREW.id), inner: MEMBERS_ID});
    });

    it.each([EMPTY_START, "", "evil", "manage-", "manage-x", "manage-99", "voters-99"])("starts empty for %j", (start) => {
        expect(parseProposeStart(start, subDaos)).toEqual({pick: null, inner: null});
    });

    it("starts empty when the SubDAOs could not be read", () => {
        expect(parseProposeStart(manageStart(CREW.id), null)).toEqual({pick: null, inner: null});
    });
});
