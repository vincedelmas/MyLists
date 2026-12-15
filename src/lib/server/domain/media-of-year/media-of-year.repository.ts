import {and, asc, desc, eq} from "drizzle-orm";
import {MediaType} from "@/lib/utils/enums";
import {userMediaOfYear} from "@/lib/server/database/schema";
import {getDbClient} from "@/lib/server/database/async-storage";


export type MediaOfYearRow = typeof userMediaOfYear.$inferSelect;


export interface MediaOfYearInsertRow {
    mediaId: number;
    position: number;
    isOverall: boolean;
    blurb: string | null;
    mediaType: MediaType;
}


export class MediaOfYearRepository {
    static getUserPicks(userId: number, year?: number): MediaOfYearRow[] {
        const condition = year === undefined
            ? eq(userMediaOfYear.userId, userId)
            : and(eq(userMediaOfYear.userId, userId), eq(userMediaOfYear.year, year));

        return getDbClient()
            .select()
            .from(userMediaOfYear)
            .where(condition)
            .orderBy(desc(userMediaOfYear.year), asc(userMediaOfYear.position))
            .all();
    }

    static getLatestYearPicks(userId: number): MediaOfYearRow[] {
        const latest = getDbClient()
            .select({ year: userMediaOfYear.year })
            .from(userMediaOfYear)
            .where(eq(userMediaOfYear.userId, userId))
            .orderBy(desc(userMediaOfYear.year))
            .limit(1)
            .get();

        return latest ? this.getUserPicks(userId, latest.year) : [];
    }

    static replaceYearPicks(userId: number, year: number, rows: MediaOfYearInsertRow[]) {
        const db = getDbClient();

        db.delete(userMediaOfYear)
            .where(and(eq(userMediaOfYear.userId, userId), eq(userMediaOfYear.year, year)))
            .run();

        if (rows.length === 0) return;

        db.insert(userMediaOfYear)
            .values(rows.map((row) => ({
                year,
                userId,
                blurb: row.blurb,
                mediaId: row.mediaId,
                position: row.position,
                mediaType: row.mediaType,
                isOverall: row.isOverall,
            }))).run();
    }

    static deleteUserMediaPicks(userId: number, mediaType: MediaType, mediaId: number) {
        const db = getDbClient();

        const deleted = db.delete(userMediaOfYear)
            .where(and(
                eq(userMediaOfYear.userId, userId),
                eq(userMediaOfYear.mediaType, mediaType),
                eq(userMediaOfYear.mediaId, mediaId),
            )).returning({ year: userMediaOfYear.year })
            .all();

        const affectedYears = [...new Set(deleted.map((row) => row.year))];

        for (const year of affectedYears) {
            const remaining = this.getUserPicks(userId, year);

            remaining.forEach((row, index) => {
                if (row.position !== index) {
                    db.update(userMediaOfYear)
                        .set({ position: index })
                        .where(eq(userMediaOfYear.id, row.id))
                        .run();
                }
            });
        }
    }
}
