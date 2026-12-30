import {lazy} from "@/server/core/lazy";
import {createTvMatcher} from "@/server/domain/media/tv/tv.matcher";
import {type ImportMediaType, MediaType} from "@/shared/utils/enums";
import type {MediaMatcher} from "@/server/domain/imports/media.matcher";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {getMediaModule, type MediaModuleByType} from "@/server/domain/media/media.registries";


type ImportMatcherDeps = {
    getExternalProvider<T extends MediaType>(mediaType: T): ReturnType<MediaModuleByType[T]["getExternalProvider"]>;
    getIngestionService<T extends MediaType>(mediaType: T): ReturnType<MediaModuleByType[T]["getIngestionService"]>;
};


const defaultMatcherDeps: ImportMatcherDeps = {
    getExternalProvider: <T extends MediaType>(mediaType: T) =>
        getMediaModule(mediaType).getExternalProvider() as ReturnType<MediaModuleByType[T]["getExternalProvider"]>,
    getIngestionService: <T extends MediaType>(mediaType: T) =>
        getMediaModule(mediaType).getIngestionService() as ReturnType<MediaModuleByType[T]["getIngestionService"]>,
};


export const createImportMatcherRegistry = (deps: ImportMatcherDeps = defaultMatcherDeps) => {
    const matchers = Object.fromEntries(
        ALL_MEDIA_TYPES.map((mediaType) => [
            mediaType,
            lazy(() => getMediaModule(mediaType).createImportMatcher(
                deps.getExternalProvider(mediaType) as never,
                deps.getIngestionService(mediaType),
            )),
        ]),
    ) as Record<ImportMediaType, () => MediaMatcher>;

    matchers.tv = lazy(() => createTvMatcher(
        "tv",
        {
            [MediaType.ANIME]: getMediaModule(MediaType.ANIME),
            [MediaType.SERIES]: getMediaModule(MediaType.SERIES),
        },
        deps.getExternalProvider(MediaType.SERIES),
        {
            [MediaType.ANIME]: deps.getIngestionService(MediaType.ANIME),
            [MediaType.SERIES]: deps.getIngestionService(MediaType.SERIES),
        },
    ));

    return {
        get: (mediaType: ImportMediaType) => matchers[mediaType](),
    };
};


const getDefaultMatcherRegistry = lazy(() => createImportMatcherRegistry());


export const getImportMatcher = (mediaType: ImportMediaType) => getDefaultMatcherRegistry().get(mediaType);
