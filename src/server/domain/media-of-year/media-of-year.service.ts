import {toItemKey} from "@/shared/utils/media/item-key";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {withTransaction} from "@/server/database/async-storage";
import type {MediaOfYearPick} from "@/shared/schemas/media-of-year.schema";
import {ProfileRepository} from "@/server/domain/profile/profile.repository";
import {YearRecapService} from "@/server/domain/year-recap/year-recap.service";
import {resolveMonthlyActivityMedia} from "@/server/domain/media/base/base.monthly-activity";
import {MediaMonthlyActivityRegistry, MediaServiceRegistry} from "@/server/domain/media/media.registries";
import {MediaOfYearRepository, type MediaOfYearRow} from "@/server/domain/media-of-year/media-of-year.repository";
import {MEDIA_OF_YEAR_MIN_YEAR, type MediaOfYearGroup, type MediaOfYearItem} from "@/shared/types/media-of-year.types";


export class MediaOfYearService {
    constructor(
        private repository: typeof MediaOfYearRepository,
        private profileRepository: typeof ProfileRepository,
        private mediaMonthlyActivityRegistry: MediaMonthlyActivityRegistry,
        private mediaServiceRegistry: MediaServiceRegistry,
        private yearRecapService: YearRecapService,
    ) {
    }

    async getUserYears(userId: number, now = new Date()) {
        const currentYear = now.getUTCFullYear();
        const rows = this.repository.getUserPicks(userId);
        const [activeMediaTypes, release, years] = await Promise.all([
            this.profileRepository.getActiveMediaTypes(userId),
            this.yearRecapService.getReleaseStatus(currentYear, now),
            this._resolveRowsGroupedByYear(userId, rows),
        ]);

        return {
            years,
            currentYear,
            activeMediaTypes,
            isCurrentYearUnlocked: release.isAvailable,
            currentYearAutomaticReleaseAt: release.automaticReleaseAt,
        };
    }

    async getLatestYearForProfile(userId: number): Promise<MediaOfYearGroup | null> {
        const rows = this.repository.getLatestYearPicks(userId);
        if (rows.length === 0) return null;

        const [group] = await this._resolveRowsGroupedByYear(userId, rows);
        return group ?? null;
    }

    async getYearPicks(userId: number, year: number): Promise<MediaOfYearItem[]> {
        const rows = this.repository.getUserPicks(userId, year);
        if (rows.length === 0) return [];
        const [group] = await this._resolveRowsGroupedByYear(userId, rows);
        return group?.items ?? [];
    }

    async saveYearPicks(userId: number, year: number, items: MediaOfYearPick[], now = new Date()) {
        const currentYear = now.getUTCFullYear();
        if (year < MEDIA_OF_YEAR_MIN_YEAR || year > currentYear) {
            throw rpcErrors.BAD_REQUEST({ message: `Year must be between ${MEDIA_OF_YEAR_MIN_YEAR} and ${currentYear}.` });
        }

        if (year === currentYear && !(await this.yearRecapService.getReleaseStatus(year, now)).isAvailable) {
            throw rpcErrors.BAD_REQUEST({ message: `Media of ${year} unlocks alongside the ${year} Year Recap.` });
        }

        const activeMediaTypes = new Set(await this.profileRepository.getActiveMediaTypes(userId));
        const existingKeys = new Set(this.repository.getUserPicks(userId, year).map(toItemKey));

        for (const item of items) {
            if (!existingKeys.has(toItemKey(item)) && !activeMediaTypes.has(item.mediaType)) {
                throw rpcErrors.BAD_REQUEST({ message: `You can only add picks from your active media types (${item.mediaType} is inactive).` });
            }

            if (!this.mediaServiceRegistry.get(item.mediaType).findUserMedia(userId, item.mediaId)) {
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
            this.repository.replaceYearPicks(userId, year, normalizedRows);
        });

        return { year, count: normalizedRows.length };
    }

    private async _resolveRowsGroupedByYear(userId: number, rows: MediaOfYearRow[]): Promise<MediaOfYearGroup[]> {
        if (rows.length === 0) return [];

        const mediaDetailsByType = await resolveMonthlyActivityMedia(
            rows.map(({ mediaId, mediaType }) => ({ mediaId, mediaType })),
            this.mediaMonthlyActivityRegistry,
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
    }
}
