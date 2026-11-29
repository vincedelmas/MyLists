import {MediaType} from "@/lib/utils/enums";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {createBookSchema, updateUserBookDetailsSchema} from "@/lib/schemas/books.schema";
import {requiredMediaWriteMiddleware} from "@/lib/server/middlewares/media-authentication";


export const postCreateBook = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(createBookSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const { mediaId, status } = await container.services.mediaTracking.createManualBook(currentUser.id, data);

        const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
            status,
            mediaId,
            type: "media-added",
            mediaType: MediaType.BOOKS,
        });

        return { mediaId, unlockedAchievements };
    });


export const postUpdateUserBookDetails = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(updateUserBookDetailsSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const result = container.services.mediaTracking.updateUserBookCustomDetails(currentUser.id, data);

        const unlockedAchievements = await container.services.achievements.evaluateTriggers(
            currentUser.id,
            "book-details",
            { mediaType: MediaType.BOOKS, mediaId: data.mediaId },
        );

        return { ...result, unlockedAchievements };
    });
