import type {MediaType} from "@/shared/utils/enums";
import {getMediaModule, type MediaModuleByType} from "@/server/domain/media/media.registries";


export function setupProviderModule() {
    return {
        registries: {
            externalProviders: {
                get<T extends MediaType>(mediaType: T): ReturnType<MediaModuleByType[T]["getExternalProvider"]> {
                    return getMediaModule(mediaType).getExternalProvider() as ReturnType<MediaModuleByType[T]["getExternalProvider"]>;
                },
            },
            ingestionServices: {
                get<T extends MediaType>(mediaType: T): ReturnType<MediaModuleByType[T]["getIngestionService"]> {
                    return getMediaModule(mediaType).getIngestionService() as ReturnType<MediaModuleByType[T]["getIngestionService"]>;
                },
            },
        },
    };
}


export type ProviderModule = ReturnType<typeof setupProviderModule>;
