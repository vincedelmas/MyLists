import {RatingSystemType} from "@/shared/utils/enums";
import {getTmdbBackdropUrl} from "@/server/core/images/image-url";
import {AdvancedMediaStats} from "@/shared/types/user-stats.types";
import {usernameParamSchema} from "@/shared/schemas/common.schema";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {saveMediaOfYearSchema} from "@/shared/schemas/media-of-year.schema";
import type {UserMediaOfYearData} from "@/shared/types/media-of-year.types";
import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";
import {getPlatformStatsData} from "@/server/domain/stats/platform-stats-data";
import * as mediaOfYearReads from "@/server/domain/media-of-year/media-of-year.reads";
import * as mediaOfYearMutations from "@/server/domain/media-of-year/media-of-year.mutations";
import {hallOfFameSearchSchema, statsActiveTabSchema, yearRecapInputSchema} from "@/shared/schemas/stats.schema";
import {authedProcedure, profileAuthMiddleware, publicAuthProcedure, publicProcedure} from "@/server/rpc/procedures";
import {getPlatformStatsCacheKey, getUserStatsCacheKey, ONE_DAY_CACHE_TTL_MS, ONE_HOUR_CACHE_TTL_MS} from "@/server/core/cache/cache-keys";


export const statsRouter = {
    getUserStats: publicAuthProcedure
        .input(statsActiveTabSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(async ({ input: { activeTab }, context: { container, user }, errors }) => {
            const statsService = container.services.stats;
            const activatedMediaTypes = user.userMediaSettings.filter(s => s.active).map(s => s.mediaType);

            if (activeTab !== "overview" && !activatedMediaTypes.includes(activeTab)) {
                throw errors.INACTIVE_MEDIA_TYPE({
                    data: { mediaType: activeTab },
                    message: `The ${activeTab} list is not activated`,
                });
            }

            if (activeTab === "overview") {
                const stats = await container.cacheManager.wrap(
                    getUserStatsCacheKey(user.id, activeTab),
                    () => statsService.userAdvancedSummaryStats(user.id),
                    { ttl: ONE_HOUR_CACHE_TTL_MS },
                );

                return {
                    ...stats,
                    mediaType: null,
                    activatedMediaTypes,
                    scope: "user" as const,
                    kind: "overview" as const,
                    ratingSystem: user.ratingSystem,
                };
            }

            const stats = await container.cacheManager.wrap(
                getUserStatsCacheKey(user.id, activeTab),
                () => statsService.userAdvancedMediaStats(user.id, activeTab),
                { ttl: ONE_HOUR_CACHE_TTL_MS },
            );

            return {
                ...stats,
                activatedMediaTypes,
                mediaType: activeTab,
                kind: "media" as const,
                scope: "user" as const,
                ratingSystem: user.ratingSystem,
            } as AdvancedMediaStats;
        }),

    getPlatformStats: publicProcedure
        .input(statsActiveTabSchema)
        .handler(({ input: { activeTab }, context: { container } }) => {
            return container.cacheManager.wrap(
                getPlatformStatsCacheKey(activeTab),
                () => getPlatformStatsData(activeTab),
                { ttl: ONE_DAY_CACHE_TTL_MS },
            );
        }),

    getHallOfFame: publicAuthProcedure
        .input(hallOfFameSearchSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            return container.services.stats.userHallOfFameData(input, currentUser?.id);
        }),

    getYearRecap: publicAuthProcedure
        .input(yearRecapInputSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input: { year, mediaType }, context: { user } }) => {
            const release = yearRecapReads.getReleaseStatus(year);
            const recap = yearRecapReads.getYearRecap(user.id, year, { mediaType, isAvailable: release.isAvailable });
            const mediaOfYear = !release.isAvailable || mediaType ? [] : mediaOfYearReads.getYearPicks(user.id, year);

            return {
                ...recap,
                mediaOfYear,
                user: {
                    name: user.name,
                    ratingSystem: user.ratingSystem,
                },
            };
        }),

    getYearRecapReleases: publicProcedure.handler(() => {
        return yearRecapReads.getReleases();
    }),

    generateYearRecapImage: authedProcedure
        .input(yearRecapInputSchema)
        .handler(async ({ input: { year, mediaType }, context: { currentUser } }) => {
            const { isWideRecapScope, renderYearRecapImage } = await import("@/server/domain/year-recap/year-recap-image");

            const release = yearRecapReads.getReleaseStatus(year);
            const recap = yearRecapReads.getYearRecap(currentUser.id, year, { mediaType, isAvailable: release.isAvailable });

            const lead = recap.topTitles[0];
            const leadBackdropUrl = lead && isWideRecapScope(recap.scope)
                ? getTmdbBackdropUrl(getMediaModule(recap.scope).service.findById(lead.mediaId)?.backdropPath)
                : null;

            return renderYearRecapImage({
                ...recap,
                mediaOfYear: [],
                user: {
                    name: currentUser.name,
                    ratingSystem: currentUser.ratingSystem as RatingSystemType,
                },
            }, { leadBackdropUrl });
        }),

    getMediaOfYear: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { user } }): UserMediaOfYearData => {
            const data = mediaOfYearReads.getUserYears(user.id);
            return {
                ...data,
                user: { id: user.id, name: user.name, ratingSystem: user.ratingSystem },
            };
        }),

    saveMediaOfYear: authedProcedure
        .input(saveMediaOfYearSchema)
        .handler(({ input: { year, items }, context: { currentUser } }) => {
            return mediaOfYearMutations.saveYearPicks(currentUser.id, year, items);
        }),

    generateMediaOfYearImage: authedProcedure
        .input(yearRecapInputSchema)
        .handler(async ({ input: { year }, context: { currentUser }, errors }) => {
            const { renderMediaOfYearImage } = await import("@/server/domain/media-of-year/media-of-year-image");
            const items = mediaOfYearReads.getYearPicks(currentUser.id, year);

            if (items.length === 0) {
                throw errors.BAD_REQUEST({ message: `No Media of ${year} picks to share yet.` });
            }

            return renderMediaOfYearImage({ year, items, username: currentUser.name });
        }),
};
