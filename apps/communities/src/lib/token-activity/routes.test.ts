import {describe, expect, it} from "vitest";

import {tokenActivityPath, tokenDaoPath, tokenHolderPath, tokenSectionPath, tokenTxPath} from "./routes";

const DENOM = "factory/bze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l/noadmin";
const ENCODED = "factory%2Fbze1z3mkcr2jz424w6m49frgjmy9uhlrx69phqwg3l%2Fnoadmin";

describe("token activity routes", () => {
    it("keeps the denom, address and hash in the query, URL-encoded", () => {
        expect(tokenActivityPath(DENOM)).toBe(`/token/activity?denom=${ENCODED}`);
        expect(tokenHolderPath(DENOM, "bze1abc")).toBe(`/token/holder?denom=${ENCODED}&address=bze1abc`);
        expect(tokenTxPath(DENOM, "ABCD")).toBe(`/token/tx?denom=${ENCODED}&hash=ABCD`);
        expect(tokenSectionPath(DENOM, "stake")).toBe(`/token?denom=${ENCODED}#stake`);
    });

    it("says which DAO, tab, list page or proposal, and leaves a first page out", () => {
        const base = `/token/dao?denom=${ENCODED}`;
        expect(tokenDaoPath(DENOM)).toBe(base);
        expect(tokenDaoPath(DENOM, {dao: "8", proposal: "20"})).toBe(`${base}&dao=8&proposal=20`);
        expect(tokenDaoPath(DENOM, {tab: "proposals", status: "active", page: 2})).toBe(`${base}&tab=proposals&status=active&page=2`);
        expect(tokenDaoPath(DENOM, {tab: "proposals", page: 1})).toBe(`${base}&tab=proposals`);
        expect(tokenDaoPath(DENOM, {dao: "8", propose: "new"})).toBe(`${base}&dao=8&propose=new`);
        expect(tokenDaoPath(DENOM, {create: true})).toBe(`${base}&create=new`);
    });
});
