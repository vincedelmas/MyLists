import {describe, expect, it} from "bun:test";
import {MAX_IMPORT_FILE_SIZE} from "@/shared/utils/constants";
import {importUploadSchema} from "@/shared/schemas/imports.schema";


describe("importUploadSchema", () => {
    const file = new File(["{}"], "mylists-import.json", { type: "application/json" });

    it("accepts a valid MyLists JSON upload", () => {
        expect(importUploadSchema.parse({ file })).toEqual({ file });
    });

    it.each([
        new File([], "mylists-import.json", { type: "application/json" }),
        new File(["csv"], "ratings.csv", { type: "text/csv" }),
        new File(["zip"], "letterboxd.zip", { type: "application/zip" }),
        new File(["{}"], "mylists-import.json", { type: "text/html" }),
    ])("rejects empty and non-JSON uploads", invalidFile => {
        expect(importUploadSchema.safeParse({ file: invalidFile }).success).toBe(false);
    });

    it("accepts exactly the max file size and rejects larger uploads", () => {
        expect(importUploadSchema.safeParse({
            file: new File([new Uint8Array(MAX_IMPORT_FILE_SIZE)], "backup.json", { type: "application/json" }),
        }).success).toBe(true);

        expect(importUploadSchema.safeParse({
            file: new File([new Uint8Array(MAX_IMPORT_FILE_SIZE + 1)], "backup.json", { type: "application/json" }),
        }).success).toBe(false);
    });
});
