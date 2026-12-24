import {RatingSystemType} from "@/shared/utils/enums";
import {usernameParamSchema} from "@/shared/schemas/common.schema";
import {hallOfFameSearchSchema, statsActiveTabSchema, yearRecapInputSchema} from "@/shared/schemas/stats.schema";
import {saveMediaOfYearSchema} from "@/shared/schemas/media-of-year.schema";
import {AdvancedMediaStats} from "@/shared/types/user-stats.types";
import type {UserMediaOfYearData} from "@/shared/types/media-of-year.types";
import {getTmdbBackdropUrl} from "@/server/core/images/image-url";
import {getPlatformStatsData} from "@/server/domain/stats/platform-stats-data";
import {
    getPlatformStatsCacheKey,
    getUserStatsCacheKey,
    ONE_DAY_CACHE_TTL_MS,
    ONE_HOUR_CACHE_TTL_MS,
} from "@/server/core/cache/cache-keys";
import {InactiveMediaTypeRpcError} from "@/shared/schemas/rpc-errors.schema";
import {
    authedProcedure,
    mediaPublicProcedure,
    profileAuthMiddleware,
    publicAuthProcedure,
    publicProcedure,
} from "@/server/rpc/procedures";


export const statsRouter = {
    getUserStats: mediaPublicProcedure
        .errors({ INACTIVE_MEDIA_TYPE: InactiveMediaTypeRpcError })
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

    getPlatformStats: publicAuthProcedure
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

    getYearRecap: mediaPublicProcedure
        .input(yearRecapInputSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(async ({ input: { year, mediaType }, context: { container, user } }) => {
            const yearRecapService = container.services.yearRecap;
            const mediaOfYearService = container.services.mediaOfYear;

            const release = await yearRecapService.getReleaseStatus(year);
            const [recap, mediaOfYear] = await Promise.all([
                yearRecapService.getYearRecap(user.id, year, { mediaType, isAvailable: release.isAvailable }),
                !release.isAvailable || mediaType ? Promise.resolve([]) : mediaOfYearService.getYearPicks(user.id, year),
            ]);

            return {
                ...recap,
                mediaOfYear,
                user: {
                    name: user.name,
                    ratingSystem: user.ratingSystem,
                },
            };
        }),

    getYearRecapReleases: publicProcedure.handler(({ context: { container } }) => {
        return container.services.yearRecap.getReleases();
    }),

    generateYearRecapImage: authedProcedure
        .input(yearRecapInputSchema)
        .handler(async ({ input: { year, mediaType }, context: { container, currentUser } }) => {
            const { isWideRecapScope, renderYearRecapImage } = await import("@/server/domain/year-recap/year-recap-image");

            const yearRecapService = container.services.yearRecap;
            const release = await yearRecapService.getReleaseStatus(year);
            const recap = await yearRecapService.getYearRecap(currentUser.id, year, { mediaType, isAvailable: release.isAvailable });

            const lead = recap.topTitles[0];
            const leadBackdropUrl = lead && isWideRecapScope(recap.scope)
                ? getTmdbBackdropUrl(container.registries.mediaRepository.get(recap.scope).findById(lead.mediaId)?.backdropPath)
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

    getMediaOfYear: mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(async ({ context: { container, user } }): Promise<UserMediaOfYearData> => {
            const data = await container.services.mediaOfYear.getUserYears(user.id);
            return {
                ...data,
                user: { id: user.id, name: user.name, ratingSystem: user.ratingSystem },
            };
        }),

    saveMediaOfYear: authedProcedure
        .input(saveMediaOfYearSchema)
        .handler(({ input: { year, items }, context: { container, currentUser } }) => {
            return container.services.mediaOfYear.saveYearPicks(currentUser.id, year, items);
        }),

    generateMediaOfYearImage: authedProcedure
        .input(yearRecapInputSchema)
        .handler(async ({ input: { year }, context: { container, currentUser }, errors }) => {
            const { renderMediaOfYearImage } = await import("@/server/domain/media-of-year/media-of-year-image");
            const items = await container.services.mediaOfYear.getYearPicks(currentUser.id, year);

            if (items.length === 0) {
                throw errors.BAD_REQUEST({ message: `No Media of ${year} picks to share yet.` });
            }

            return renderMediaOfYearImage({ year, items, username: currentUser.name });
        }),
};
