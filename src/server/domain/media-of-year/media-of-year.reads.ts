import {getDbClient} from "@/server/database/async-storage";
import {and, asc, desc, eq, getTableColumns} from "drizzle-orm";
import * as accountReads from "@/server/domain/account/account.reads";
import {userMediaOfYear, userMediaSettings} from "@/server/database/schema";
import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";
import {resolveMonthlyActivityMedia} from "@/server/domain/media/media.registries";
import type {MediaOfYearGroup, MediaOfYearItem} from "@/shared/types/media-of-year.types";


type MediaOfYearRow = typeof userMediaOfYear.$inferSelect;


const activeSettingsJoin = and(
    eq(userMediaSettings.userId, userMediaOfYear.userId),
    eq(userMediaSettings.mediaType, userMediaOfYear.mediaType),
    eq(userMediaSettings.active, true),
);


const resolveRowsGroupedByYear = (userId: number, rows: MediaOfYearRow[]): MediaOfYearGroup[] => {
    if (rows.length === 0) return [];

    const mediaDetailsByType = resolveMonthlyActivityMedia(
        rows.map(({ mediaId, mediaType }) => ({ mediaId, mediaType })),
        userId,
    );

    const groups = new Map<number, MediaOfYearItem[]>();

    for (const row of rows) {
        const details = mediaDetailsByType.get(row.mediaType)?.get(row.mediaId);
        if (!details) continue;

        const list = groups.get(row.year) ?? [];
        list.push({
            mediaId: row.mediaId,
            mediaType: row.mediaType,
            mediaName: details.name,
            mediaCover: details.imageCover,
            releaseDate: details.releaseDate,
            rating: details.rating,
            isOverall: row.isOverall,
            blurb: row.blurb,
            position: row.position,
        });
        groups.set(row.year, list);
    }

    return [...groups.entries()]
        .sort(([yearA], [yearB]) => yearB - yearA)
        .map(([year, items]) => ({ year, items }));
};


export const getUserPicks = (userId: number, year?: number, activeOnly = false): MediaOfYearRow[] => {
    const condition = year === undefined
        ? eq(userMediaOfYear.userId, userId)
        : and(eq(userMediaOfYear.userId, userId), eq(userMediaOfYear.year, year));

    if (activeOnly) {
        return getDbClient()
            .select(getTableColumns(userMediaOfYear))
            .from(userMediaOfYear)
            .innerJoin(userMediaSettings, activeSettingsJoin)
            .where(condition)
            .orderBy(desc(userMediaOfYear.year), asc(userMediaOfYear.position))
            .all();
    }

    return getDbClient()
        .select()
        .from(userMediaOfYear)
        .where(condition)
        .orderBy(desc(userMediaOfYear.year), asc(userMediaOfYear.position))
        .all();
};


export const getUserYears = (userId: number, options?: { activeOnly?: boolean; now?: Date }) => {
    const now = options?.now ?? new Date();
    const currentYear = now.getUTCFullYear();
    const rows = getUserPicks(userId, undefined, options?.activeOnly ?? false);

    const years = resolveRowsGroupedByYear(userId, rows);
    const activeMediaTypes = accountReads.getActiveMediaTypes(userId);
    const release = yearRecapReads.getReleaseStatus(currentYear, now);

    return {
        years,
        currentYear,
        activeMediaTypes,
        isCurrentYearUnlocked: release.isAvailable,
        currentYearAutomaticReleaseAt: release.automaticReleaseAt,
    };
};


export const getLatestYearForProfile = (userId: number): MediaOfYearGroup | null => {
    const latest = getDbClient()
        .select({ year: userMediaOfYear.year })
        .from(userMediaOfYear)
        .innerJoin(userMediaSettings, activeSettingsJoin)
        .where(eq(userMediaOfYear.userId, userId))
        .orderBy(desc(userMediaOfYear.year))
        .limit(1)
        .get();

    if (!latest) return null;

    const rows = getUserPicks(userId, latest.year, true);
    if (rows.length === 0) return null;

    const [group] = resolveRowsGroupedByYear(userId, rows);
    return group ?? null;
};


export const getYearPicks = (userId: number, year: number, activeOnly = false): MediaOfYearItem[] => {
    const rows = getUserPicks(userId, year, activeOnly);
    if (rows.length === 0) return [];

    const [group] = resolveRowsGroupedByYear(userId, rows);
    return group?.items ?? [];
};
