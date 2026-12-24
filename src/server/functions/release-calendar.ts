import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/server/core/container";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {requiredAuthMiddleware} from "@/server/middlewares/authentication";
import {RELEASE_CALENDAR_MEDIA_TYPES, releaseCalendarRangeSchema} from "@/shared/schemas/release-calendar.schema";


export const getReleaseCalendarMedia = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(releaseCalendarRangeSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const settings = await container.services.account.getMinimalUserSettings(currentUser.id);
        const activeMediaTypes = new Set(getActiveMediaTypes(settings));

        const mediaTypes = RELEASE_CALENDAR_MEDIA_TYPES.filter(type => activeMediaTypes.has(type));
        const releases = await Promise.all(mediaTypes.map(mediaType =>
            container.registries.mediaService.get(mediaType).getReleaseCalendarMedia(currentUser.id, data),
        ));

        return {
            mediaTypes,
            items: releases.flat(),
        };
    });
