import {RatingSystemType} from "@/shared/utils/enums";
import * as statsReads from "@/server/domain/stats/stats.reads";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import {getTmdbBackdropUrl} from "@/server/core/images/image-url";
import {usernameParamSchema} from "@/shared/schemas/common.schema";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import type {AdvancedMediaStats} from "@/server/domain/stats/stats.types";
import {saveMediaOfYearSchema} from "@/shared/schemas/media-of-year.schema";
import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";
import * as mediaOfYearReads from "@/server/domain/media-of-year/media-of-year.reads";
import * as mediaOfYearMutations from "@/server/domain/media-of-year/media-of-year.mutations";
import {hallOfFameSearchSchema, statsActiveTabSchema, yearRecapInputSchema} from "@/shared/schemas/stats.schema";
import {authedProcedure, profileAuthMiddleware, publicAuthProcedure, publicProcedure} from "@/server/rpc/procedures";
import {getPlatformStatsCacheKey, getUserStatsCacheKey, ONE_DAY_CACHE_TTL_MS, ONE_HOUR_CACHE_TTL_MS} from "@/server/core/cache/cache-keys";


export const statsRouter = {
    getUserStats: publicAuthProcedure
        .input(statsActiveTabSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(async ({ input: { activeTab }, context: { user }, errors }) => {
            const activatedMediaTypes = getActiveMediaTypes(user.userMediaSettings);

            if (activeTab !== "overview" && !activatedMediaTypes.includes(activeTab)) {
                throw errors.INACTIVE_MEDIA_TYPE({
                    data: { mediaType: activeTab },
                    message: `The ${activeTab} list is not activated`,
                });
            }

            if (activeTab === "overview") {
                const stats = await getCacheManager().wrap(
                    getUserStatsCacheKey(user.id, activeTab),
                    () => statsReads.userAdvancedSummaryStats(user.id),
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

            const stats = await getCacheManager().wrap(
                getUserStatsCacheKey(user.id, activeTab),
                () => statsReads.userAdvancedMediaStats(user.id, activeTab),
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
        .handler(({ input: { activeTab } }) => {
            return getCacheManager().wrap(
                getPlatformStatsCacheKey(activeTab),
                () => statsReads.getPlatformStatsData(activeTab),
                { ttl: ONE_DAY_CACHE_TTL_MS },
            );
        }),

    getHallOfFame: publicAuthProcedure
        .input(hallOfFameSearchSchema)
        .handler(({ input, context: { currentUser } }) => {
            return statsReads.userHallOfFameData(input, currentUser?.id);
        }),

    getYearRecap: publicAuthProcedure
        .input(yearRecapInputSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input: { year, mediaType }, context: { user } }) => {
            const release = yearRecapReads.getReleaseStatus(year);
            const recap = yearRecapReads.getYearRecap(user.id, year, { mediaType, isAvailable: release.isAvailable });
            const mediaOfYear = !release.isAvailable || mediaType ? [] : mediaOfYearReads.getYearPicks(user.id, year, true);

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
                ? getTmdbBackdropUrl(getMediaModule(recap.scope).reads.findById(lead.mediaId)?.backdropPath)
                : null;

            return renderYearRecapImage({
                ...recap,
                user: {
                    name: currentUser.name,
                    ratingSystem: currentUser.ratingSystem as RatingSystemType,
                },
            }, { leadBackdropUrl });
        }),

    getMediaOfYear: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { user, currentUser } }) => {
            const data = mediaOfYearReads.getUserYears(user.id, { activeOnly: currentUser?.id !== user.id });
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
        .input(yearRecapInputSchema.pick({ year: true }))
        .handler(async ({ input: { year }, context: { currentUser }, errors }) => {
            const { renderMediaOfYearImage } = await import("@/server/domain/media-of-year/media-of-year-image");
            const items = mediaOfYearReads.getYearPicks(currentUser.id, year, true);

            if (items.length === 0) {
                throw errors.BAD_REQUEST({ message: `No Media of ${year} picks to share yet.` });
            }

            return renderMediaOfYearImage({ year, items, username: currentUser.name });
        }),
};
