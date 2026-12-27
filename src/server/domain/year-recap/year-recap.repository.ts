import {and, eq, gte, lte} from "drizzle-orm";
import {yearRecapRelease} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import {YearRecapReleaseMode} from "@/shared/types/year-recap.types";


export class YearRecapRepository {
    static getReleaseMode(year: number): YearRecapReleaseMode {
        return getDbClient()
            .select({ mode: yearRecapRelease.mode })
            .from(yearRecapRelease)
            .where(eq(yearRecapRelease.year, year))
            .get()?.mode ?? "automatic";
    }

    static getReleaseModes(startYear: number, endYear: number) {
        return getDbClient()
            .select({
                year: yearRecapRelease.year,
                mode: yearRecapRelease.mode,
            }).from(yearRecapRelease)
            .where(and(lte(yearRecapRelease.year, endYear), gte(yearRecapRelease.year, startYear)))
            .all();
    }

    static updateReleaseMode(year: number, mode: YearRecapReleaseMode) {
        getDbClient()
            .insert(yearRecapRelease)
            .values({
                year,
                mode,
                updatedAt: new Date().toISOString(),
            }).onConflictDoUpdate({
                target: yearRecapRelease.year,
                set: {
                    mode,
                    updatedAt: new Date().toISOString(),
                },
            })
            .run();
    }
}
