import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";
import {generateDescriptors, installedBzejs} from "../../../../scripts/msg-descriptors";
import {msgValueFromJson, msgValueToJson, registeredMsgTypeUrls} from "../../../utils/signing_client_setup";
import {firstMismatch} from "../actions/custom";
import type {FieldDescriptor} from "./descriptor-types";
import {MSG_DESCRIPTORS} from "./descriptors.generated";
import {builderToJson, COIN, isLockedPath, signerLock, type FieldValue, type MessageValue} from "./form";

const GENERATED = fileURLToPath(new URL("./descriptors.generated.ts", import.meta.url));
const DAO = "bze1qpnpkg3fxqmnu32v2ddxz6r0we7cfzuju9qjws";

/** A value for each field that is not its default, so the codec has to carry every one of them. */
const sampleOf = (field: FieldDescriptor, depth: number): FieldValue => {
    const one = (): FieldValue => {
        switch (field.kind) {
            case "string": return "sample";
            case "bool": return true;
            case "int32": return "-5";
            case "uint32": return "5";
            case "int64": return "-9007199254740993";
            case "uint64": return "18446744073709551615";
            case "float": return "1.5";
            case "decimal": return "0.5";
            case "bytes": return "AQID";
            case "duration": return "90.5";
            case "timestamp": return "2027-01-31T12:00:00Z";
            case "enum": {
                const values = MSG_DESCRIPTORS.enums[field.ref ?? ""];
                return String(values[values.length - 1][1]);
            }
            case "message":
                return field.ref === COIN ? {denom: "ubze", amount: "5"} : depth < 4 ? sampleMessage(field.ref, depth + 1) : null;
            default:
                return null;
        }
    };
    if (field.kind === "map") return [["k", "v"]];
    if (field.kind === "any") return [];
    if (field.repeated) {
        const v = one();
        return v === null ? [] : [v];
    }
    return one();
};

const sampleMessage = (protoName: string | undefined, depth: number): MessageValue =>
    Object.fromEntries((MSG_DESCRIPTORS.messages[protoName ?? ""]?.fields ?? []).map((f) => [f.name, sampleOf(f, depth)]));

describe("the message builder's descriptor table", () => {
    it("is what the generator writes from the installed @bze/bzejs", () => {
        const {distDir, version} = installedBzejs(fileURLToPath(new URL(".", import.meta.url)));
        const fresh = generateDescriptors(distDir, registeredMsgTypeUrls(), version);
        if (process.env.UPDATE_MSG_DESCRIPTORS === "1") writeFileSync(GENERATED, fresh);
        // on a difference: run `pnpm --filter @bze/bze-ui-kit gen:msg-descriptors` and commit the table
        expect(readFileSync(GENERATED, "utf8")).toBe(fresh);
    });

    it("describes exactly the registered message types, in their order", () => {
        expect(Object.keys(MSG_DESCRIPTORS.types)).toEqual(registeredMsgTypeUrls());
    });

    it("has every message and enum it refers to", () => {
        for (const [name, msg] of Object.entries(MSG_DESCRIPTORS.messages)) {
            for (const f of msg.fields) {
                if (f.kind === "message") expect(MSG_DESCRIPTORS.messages[f.ref ?? ""], `${name}.${f.name}`).toBeDefined();
                if (f.kind === "enum") expect(MSG_DESCRIPTORS.enums[f.ref ?? ""]?.length, `${name}.${f.name}`).toBeGreaterThan(0);
            }
        }
        for (const typeUrl of registeredMsgTypeUrls()) expect(MSG_DESCRIPTORS.messages[MSG_DESCRIPTORS.types[typeUrl]]?.amino, typeUrl).toBeTruthy();
    });

    it.each(registeredMsgTypeUrls())("knows who signs %s, as a text field of its message", (typeUrl) => {
        const lock = signerLock(typeUrl);
        expect(lock).not.toBeNull();
        if (!lock) return;
        const fields = MSG_DESCRIPTORS.messages[MSG_DESCRIPTORS.types[typeUrl]].fields;
        if ("list" in lock) {
            const list = fields.find((f) => f.name === lock.list);
            expect(list).toMatchObject({kind: "message", repeated: true});
            expect(MSG_DESCRIPTORS.messages[list?.ref ?? ""].fields.find((f) => f.name === lock.field)).toMatchObject({kind: "string"});
            expect(isLockedPath(lock, [lock.list, 0, lock.field])).toBe(true);
        } else {
            expect(fields.find((f) => f.name === lock.field)).toMatchObject({kind: "string"});
            expect(isLockedPath(lock, [lock.field])).toBe(true);
        }
    });

    it.each(registeredMsgTypeUrls())("writes %s with every field set, and the codec reads all of it back", (typeUrl) => {
        const built = builderToJson(MSG_DESCRIPTORS, typeUrl, sampleMessage(MSG_DESCRIPTORS.types[typeUrl], 0), DAO);
        expect(built).toMatchObject({ok: true});
        if (!built.ok) return;
        const read = msgValueToJson(typeUrl, msgValueFromJson(typeUrl, built.json));
        expect(firstMismatch(built.json, read)).toBeNull();
    });
});
