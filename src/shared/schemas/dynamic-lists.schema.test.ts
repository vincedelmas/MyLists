import {describe, expect, it} from "bun:test";
import {DYNAMIC_LIST_PRESETS} from "@/shared/utils/dynamic-lists-presets";
import {dynamicListPreviewSchema, dynamicListSpecSchema} from "./dynamic-lists.schema";


describe("untrusted dynamic list specifications", () => {
    const spec = DYNAMIC_LIST_PRESETS[0];

    it("rejects ownership overrides, raw SQL and unknown nested fields", () => {
        for (const candidate of [
            { ...spec, userId: 2 },
            { ...spec, sql: "SELECT * FROM user" },
            { ...spec, filters: { ...spec.filters, userId: 2 } },
            { ...spec, filters: { addedBefore: { monthsAgo: 6, date: "2020-01-01" } } },
            { ...spec, sort: { ...spec.sort, expression: "random()" } },
        ]) expect(dynamicListSpecSchema.safeParse(candidate).success).toBe(false);
        expect(dynamicListPreviewSchema.safeParse({ spec, userId: 2 }).success).toBe(false);
    });

    it("bounds titles, rejects empty statuses, and validates scoped tag names", () => {
        for (const title of ["", "  ", "x".repeat(101)]) {
            expect(dynamicListSpecSchema.safeParse({ ...spec, title }).success).toBe(false);
        }
        expect(dynamicListSpecSchema.safeParse({ ...spec, filters: { status: [] } }).success).toBe(false);
        for (const tags of [[""], ["  "], ["x".repeat(101)], [1], Array.from({ length: 21 }, (_, i) => `tag-${i}`)]) {
            expect(dynamicListSpecSchema.safeParse({ ...spec, filters: { mediaFilters: { movies: { tags } } } }).success).toBe(false);
        }
    });

    it("accepts scoped media facets and rejects unsupported or unbounded metadata", () => {
        expect(dynamicListSpecSchema.parse({ ...spec, filters: { mediaFilters: {
            movies: { actors: ["  Actor  "], directors: ["Director"], langs: ["en"], tags: ["cozy"] },
            books: { authors: ["Author"] }, games: { companies: ["Studio"], platforms: ["PC"] },
            series: { creators: ["Creator"], networks: ["Network"], langs: ["en"], countries: ["US"] },
            manga: { publishers: ["Publisher"] },
        } } })).toMatchObject({ filters: { mediaFilters: { movies: { actors: ["Actor"], tags: ["cozy"] } } } });

        for (const mediaFilters of [
            { books: { actors: ["Actor"] } }, { movies: { platforms: ["PC"] } },
            { anime: { langs: ["ja"] } }, { anime: { countries: ["JP"] } },
            { books: { favorite: true } },
            { games: { platforms: ["Unrecognized platform"] } }, { unknown: { actors: ["Actor"] } },
            { movies: { actors: ["  "] } }, { movies: { actors: ["x".repeat(101)] } },
            { movies: { actors: Array.from({ length: 21 }, (_, i) => `Actor ${i}`) } },
            { movies: { actors: ["Actor"], sql: "SELECT * FROM user" } },
        ]) expect(dynamicListSpecSchema.safeParse({ ...spec, filters: { mediaFilters } }).success).toBe(false);
    });

    it("validates activity period rules strictly without coercion or unknown keys", () => {
        expect(dynamicListSpecSchema.safeParse({ ...spec, filters: { activity: { year: 2026 } } }).success).toBe(true);
        expect(dynamicListSpecSchema.safeParse({ ...spec, filters: { activity: { startMonth: "2025-06", endMonth: "2026-03" } } }).success).toBe(true);
        for (const activity of [
            { year: "2026" },
            { year: 2026, startMonth: "2026-01" },
            { startMonth: "2026-08", endMonth: "2026-02" },
            { year: 2026, kind: "completed" },
        ]) {
            expect(dynamicListSpecSchema.safeParse({ ...spec, filters: { activity } }).success).toBe(false);
        }
    });
});
