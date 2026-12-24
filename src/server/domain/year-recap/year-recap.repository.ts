import {and, eq, gte, lte} from "drizzle-orm";
import {yearRecapRelease} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import {YearRecapReleaseMode} from "@/shared/types/year-recap.types";


export class YearRecapRepository {
    static async getReleaseMode(year: number): Promise<YearRecapReleaseMode> {
        return getDbClient()
            .select({ mode: yearRecapRelease.mode })
            .from(yearRecapRelease)
            .where(eq(yearRecapRelease.year, year))
            .get()?.mode ?? "automatic";
    }

    static async getReleaseModes(startYear: number, endYear: number) {
        return getDbClient()
            .select({
                year: yearRecapRelease.year,
                mode: yearRecapRelease.mode,
            }).from(yearRecapRelease)
            .where(and(lte(yearRecapRelease.year, endYear), gte(yearRecapRelease.year, startYear)));
    }

    static async updateReleaseMode(year: number, mode: YearRecapReleaseMode) {
        await getDbClient()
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
            });
    }
}
