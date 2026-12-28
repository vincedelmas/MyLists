import {and, asc, desc, eq} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {userMediaOfYear} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {ProfileRepository} from "@/server/domain/profile/profile.repository";
import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";
import type {MediaOfYearGroup, MediaOfYearItem} from "@/shared/types/media-of-year.types";
import {resolveMonthlyActivityMedia} from "@/server/domain/media/base/base.monthly-activity";


type MediaOfYearRow = typeof userMediaOfYear.$inferSelect;


const monthlyActivityRegistry = {
    get: (mediaType: MediaType) => getMediaModule(mediaType).monthlyActivity,
};


const resolveRowsGroupedByYear = (userId: number, rows: MediaOfYearRow[]): MediaOfYearGroup[] => {
    if (rows.length === 0) return [];

    const mediaDetailsByType = resolveMonthlyActivityMedia(
        rows.map(({ mediaId, mediaType }) => ({ mediaId, mediaType })),
        monthlyActivityRegistry,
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


export const getUserPicks = (userId: number, year?: number): MediaOfYearRow[] => {
    const condition = year === undefined
        ? eq(userMediaOfYear.userId, userId)
        : and(eq(userMediaOfYear.userId, userId), eq(userMediaOfYear.year, year));

    return getDbClient()
        .select()
        .from(userMediaOfYear)
        .where(condition)
        .orderBy(desc(userMediaOfYear.year), asc(userMediaOfYear.position))
        .all();
};


export const getUserYears = (userId: number, now = new Date()) => {
    const currentYear = now.getUTCFullYear();
    const rows = getUserPicks(userId);
    const activeMediaTypes = ProfileRepository.getActiveMediaTypes(userId);
    const release = yearRecapReads.getReleaseStatus(currentYear, now);
    const years = resolveRowsGroupedByYear(userId, rows);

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
        .where(eq(userMediaOfYear.userId, userId))
        .orderBy(desc(userMediaOfYear.year))
        .limit(1)
        .get();

    if (!latest) return null;

    const rows = getUserPicks(userId, latest.year);
    if (rows.length === 0) return null;

    const [group] = resolveRowsGroupedByYear(userId, rows);
    return group ?? null;
};


export const getYearPicks = (userId: number, year: number): MediaOfYearItem[] => {
    const rows = getUserPicks(userId, year);
    if (rows.length === 0) return [];
    const [group] = resolveRowsGroupedByYear(userId, rows);
    return group?.items ?? [];
};
