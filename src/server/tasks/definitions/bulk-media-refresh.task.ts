import * as z from "zod";
import {defineTask} from "@/server/tasks/define-task";
import type {ApiProviderType, MediaType} from "@/shared/utils/enums";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";


const REFRESHABLE_TYPES = ALL_MEDIA_TYPES.filter(
    (mt) => Boolean(getMediaModule(mt).definition.ingestion.refresh),
) as [MediaType, ...MediaType[]];


export const bulkMediaRefreshTask = defineTask({
    name: "bulk-media-refresh" as const,
    description: "Bulk refresh media data from API providers",
    inputSchema: z.object({
        limit: z.coerce.number().int().min(1).optional().describe("Maximum items to process per type"),
        mediaTypes: z.array(z.enum(REFRESHABLE_TYPES)).optional().describe("Media types to refresh (all if omitted)"),
    }),
    handler: async (ctx, input) => {
        const mediaTypes = input.mediaTypes;
        const typesToProcess: readonly MediaType[] = mediaTypes && mediaTypes.length > 0 ? mediaTypes : REFRESHABLE_TYPES;

        const refreshMediaType = (mediaType: MediaType) => ctx.step(`refresh-${mediaType}`, async () => {
            let processedCount = 0;

            const startTime = Date.now();
            const ingestionService = getMediaModule(mediaType).getIngestionService();

            for await (const result of ingestionService.bulkRefresh(input.limit)) {
                if (result.state === "fulfilled") {
                    ctx.increment(`${mediaType}.success`);
                }
                else {
                    ctx.increment(`${mediaType}.errors`);
                    ctx.error(`Failed to refresh ${mediaType}`, { apiId: result.apiId, reason: result.reason });
                }

                processedCount += 1;
                if (input.limit && (processedCount >= input.limit)) {
                    ctx.info(`Limit of ${input.limit} reached for ${mediaType}`);
                    break;
                }
            }

            const durationSecs = (Date.now() - startTime) / 1000;
            const rps = durationSecs > 0 ? processedCount / durationSecs : 0;

            ctx.metric(`${mediaType}.total_processed`, processedCount);
            ctx.metric(`${mediaType}.rps`, rps.toFixed(2));
        });

        // Run types sharing an external API provider sequentially to respect provider rate limits.
        const typesByProvider = new Map<ApiProviderType, MediaType[]>();
        for (const mediaType of typesToProcess) {
            const provider = getMediaModule(mediaType).definition.ingestion.externalApiSource;
            const group = typesByProvider.get(provider) ?? [];
            
            group.push(mediaType);
            typesByProvider.set(provider, group);
        }

        await Promise.all(
            [...typesByProvider.values()].map(async (group) => {
                for (const mediaType of group) {
                    await refreshMediaType(mediaType);
                }
            }),
        );
    },
});
