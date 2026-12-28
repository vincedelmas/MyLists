import {and, eq} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";
import {userMediaOfYear} from "@/server/database/schema";
import * as mediaOfYearReads from "@/server/domain/media-of-year/media-of-year.reads";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getMediaModule} from "@/server/domain/media/media.registries";
import * as profileReads from "@/server/domain/profile/profile.reads";
import {MEDIA_OF_YEAR_MIN_YEAR} from "@/shared/types/media-of-year.types";
import type {MediaOfYearPick} from "@/shared/schemas/media-of-year.schema";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";


interface MediaOfYearInsertRow {
    mediaId: number;
    position: number;
    isOverall: boolean;
    blurb: string | null;
    mediaType: MediaType;
}


export const replaceYearPicks = (userId: number, year: number, rows: MediaOfYearInsertRow[]) => {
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
        })))
        .run();
};


export const saveYearPicks = (userId: number, year: number, items: MediaOfYearPick[], now = new Date()) => {
    const currentYear = now.getUTCFullYear();
    if (year < MEDIA_OF_YEAR_MIN_YEAR || year > currentYear) {
        throw rpcErrors.BAD_REQUEST({ message: `Year must be between ${MEDIA_OF_YEAR_MIN_YEAR} and ${currentYear}.` });
    }

    if (year === currentYear && !yearRecapReads.getReleaseStatus(year, now).isAvailable) {
        throw rpcErrors.BAD_REQUEST({ message: `Media of ${year} unlocks alongside the ${year} Year Recap.` });
    }

    const activeMediaTypes = new Set(profileReads.getActiveMediaTypes(userId));
    const existingKeys = new Set(mediaOfYearReads.getUserPicks(userId, year).map(toItemKey));

    for (const item of items) {
        if (!existingKeys.has(toItemKey(item)) && !activeMediaTypes.has(item.mediaType)) {
            throw rpcErrors.BAD_REQUEST({ message: `You can only add picks from your active media types (${item.mediaType} is inactive).` });
        }

        if (!getMediaModule(item.mediaType).service.findUserMedia(userId, item.mediaId)) {
            throw rpcErrors.BAD_REQUEST({ message: "Every picked item must be in your library." });
        }
    }

    // Float the crowned MOTY to slot #1 while preserving relative order of all other picks.
    const overallItem = items.find((item) => item.isOverall);
    const ordered = overallItem
        ? [overallItem, ...items.filter((item) => item !== overallItem)]
        : items;

    const normalizedRows = ordered.map((item, position) => ({
        position,
        mediaId: item.mediaId,
        mediaType: item.mediaType,
        isOverall: item.isOverall,
        blurb: item.blurb || null,
    }));

    withTransaction(() => {
        replaceYearPicks(userId, year, normalizedRows);
    });

    return { year, count: normalizedRows.length };
};


export const deleteUserMediaPicks = (userId: number, mediaType: MediaType, mediaId: number) => {
    const db = getDbClient();

    const deleted = db.delete(userMediaOfYear)
        .where(and(
            eq(userMediaOfYear.userId, userId),
            eq(userMediaOfYear.mediaType, mediaType),
            eq(userMediaOfYear.mediaId, mediaId),
        ))
        .returning({ year: userMediaOfYear.year })
        .all();

    const affectedYears = [...new Set(deleted.map((row) => row.year))];

    for (const year of affectedYears) {
        const remaining = mediaOfYearReads.getUserPicks(userId, year);

        remaining.forEach((row, index) => {
            if (row.position !== index) {
                db.update(userMediaOfYear)
                    .set({ position: index })
                    .where(eq(userMediaOfYear.id, row.id))
                    .run();
            }
        });
    }
};
