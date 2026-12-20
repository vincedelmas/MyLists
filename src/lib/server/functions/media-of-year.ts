import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {FormattedError} from "@/lib/utils/error-classes";
import type {UserMediaOfYearData} from "@/lib/types/media-of-year.types";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {contentAuthorizationMiddleware} from "@/lib/server/middlewares/authorization";
import {strictUsernameSchema} from "@/lib/schemas/common.schema";
import {mediaOfYearYearOnlySchema, saveMediaOfYearSchema} from "@/lib/schemas/media-of-year.schema";


export const getUserMediaOfYear = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(strictUsernameSchema)
    .handler(async ({ context: { user } }): Promise<UserMediaOfYearData> => {
        const mediaOfYearService = await getContainer().then((c) => c.services.mediaOfYear);
        const data = await mediaOfYearService.getUserYears(user.id);

        return {
            ...data,
            user: { id: user.id, name: user.name, ratingSystem: user.ratingSystem },
        };
    });


export const postSaveMediaOfYear = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(saveMediaOfYearSchema)
    .handler(async ({ data: { year, items }, context: { currentUser } }) => {
        const mediaOfYearService = await getContainer().then((c) => c.services.mediaOfYear);
        return mediaOfYearService.saveYearPicks(currentUser.id, year, items);
    });


export const postGenerateMediaOfYearImage = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(mediaOfYearYearOnlySchema)
    .handler(async ({ data: { year }, context: { currentUser } }) => {
        const { renderMediaOfYearImage } = await import("@/lib/server/domain/media-of-year/media-of-year-image");
        const mediaOfYearService = await getContainer().then((c) => c.services.mediaOfYear);
        const items = await mediaOfYearService.getYearPicks(currentUser.id, year);

        if (items.length === 0) {
            throw new FormattedError(`No Media of ${year} picks to share yet.`);
        }

        return renderMediaOfYearImage({ year, items, username: currentUser.name });
    });
