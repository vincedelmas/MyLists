import {createServerFn} from "@tanstack/react-start";
import {AchievementCategory, MediaType} from "@/lib/utils/enums";
import {getContainer} from "@/lib/server/core/container";
import {createBookSchema, updateUserBookDetailsSchema} from "@/lib/schemas/books.schema";
import {getTriggersForStatus} from "@/lib/server/domain/achievements/achievements.service";
import {requiredMediaWriteMiddleware} from "@/lib/server/middlewares/media-authentication";


export const postCreateBook = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(createBookSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const { mediaId, status } = await container.services.mediaTracking.createManualBook(currentUser.id, data);
        const triggers = getTriggersForStatus(status, MediaType.BOOKS);
        const unlockedAchievements = await container.services.achievements.evaluateUserCategories(
            currentUser.id,
            [
                AchievementCategory.BOOKS,
                AchievementCategory.GENERAL,
                AchievementCategory.SECRETS,
            ],
            triggers,
            { mediaType: MediaType.BOOKS, mediaId },
        );

        return { mediaId, unlockedAchievements };
    });


export const postUpdateUserBookDetails = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(updateUserBookDetailsSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const result = container.services.mediaTracking.updateUserBookCustomDetails(currentUser.id, data);
        const unlockedAchievements = await container.services.achievements.evaluateUserCategories(
            currentUser.id,
            [
                AchievementCategory.BOOKS,
                AchievementCategory.GENERAL,
                AchievementCategory.SECRETS,
            ],
            ["book-details"],
            { mediaType: MediaType.BOOKS, mediaId: data.mediaId },
        );

        return { ...result, unlockedAchievements };
    });
