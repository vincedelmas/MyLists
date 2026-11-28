import {AchievementCategory, MediaType} from "@/lib/utils/enums";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {continueRequestSchema} from "@/lib/schemas/continue.schema";
import {getActiveMediaTypes} from "@/lib/utils/media/list-activation";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {getContinueItems} from "@/lib/server/domain/continue/continue.repository";
import {contentAuthorizationMiddleware} from "@/lib/server/middlewares/authorization";
import {mediaTypeFieldSchema, mediaTypeMediaIdSchema} from "@/lib/schemas/common.schema";


export const getContinueMedia = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(continueRequestSchema)
    .handler(async ({ data, context: { user } }) => {
        const mediaTypes = getActiveMediaTypes(user.userMediaSettings).filter(mt => mt !== MediaType.MOVIES);

        return {
            mediaTypes,
            ...await getContinueItems({ userId: user.id, mediaTypes, data }),
        };
    });


export const postContinueMedia = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(mediaTypeMediaIdSchema.extend({ mediaType: mediaTypeFieldSchema.exclude(["MOVIES"]) }))
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const result = container.services.mediaTracking.continueUserMedia({ ...data, userId: currentUser.id });
        const unlockedAchievements = result.completed || result.item !== null
            ? await container.services.achievements.evaluateUserCategories(
                currentUser.id,
                [
                    data.mediaType,
                    AchievementCategory.GENERAL,
                    AchievementCategory.SECRETS,
                ],
                result.completed ? ["progress", "completed", "active-status"] : ["progress"],
                { mediaType: data.mediaType, mediaId: data.mediaId },
            )
            : [];

        return { ...result, unlockedAchievements };
    });
