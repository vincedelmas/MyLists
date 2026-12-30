import type {ToolContext} from "@/server/mcp/tool-context";
import { mediaFilterAutocompleteSchema } from "@/shared/schemas/media-filters.schema";
import {addMediaToListSchema, updateUserMediaSchema} from "@/shared/schemas/user-media.schema";
import {mediaTypeApiIdSchema, mediaTypeMediaIdSchema, mediaTypeSchema} from "@/shared/schemas/common.schema";
import {
    editMediaTagInputSchema,
    gamePlatformsInputSchema,
    mediaListInputSchema,
    mediaSearchInputSchema,
    tvSeasonsInputSchema,
} from "@/server/mcp/tools/tool-schemas";


export const registerMediaTools = ({ register, rpc, userId, username }: ToolContext) => {
    register("media_details", {
        inputSchema: mediaTypeMediaIdSchema,
        description: "Read catalog details, your list entry and similar titles. mediaId is a MyLists ID; userMedia is null if unlisted.",
    }, async (data) => {
        const { media, userMedia, similarMedia } = await rpc.media.getDetails(data);
        return { media, userMedia, similarMedia };
    });

    register("tv_seasons", {
        inputSchema: tvSeasonsInputSchema,
        description: "Read your TV seasons: episode counts, ratings and rewatches.",
    }, (data) => rpc.userMedia.getTvSeasons({ ...data, userId }));

    register("game_platforms", {
        inputSchema: gamePlatformsInputSchema,
        description: "List a game's compatible platforms.",
    }, (data) => rpc.media.getGamePlatforms(data));

    register("media_history", {
        inputSchema: mediaTypeMediaIdSchema,
        description: "Read your entry's history, newest first. " +
            "Use completion/rewatch events for consumption dates, other edits do not record consumption.",
    }, (data) => rpc.userMedia.getHistory(data));

    register("search_catalog", {
        inputSchema: mediaSearchInputSchema,
        annotations: { openWorldHint: true },
        description: "Search external catalogs; filters must match the provider. " +
            "Result id is the provider ID; mediaId, when present, is a MyLists ID. " +
            "Resolve provider IDs with resolve_catalog_media before add_media.",
    }, (data) => rpc.search.query(data));

    register("game_search_options", {
        annotations: { openWorldHint: true },
        description: "List game genre and platform IDs for advanced searches.",
    }, () => rpc.search.gameAdvancedOptions());

    register("search_my_list", {
        inputSchema: mediaListInputSchema,
        description: "Search your list. Use my_list_filters and search_my_list_filters for filter values; " +
            "results.pagination.availableSorting lists valid sort keys. " +
            "modified_newest/modified_oldest include rating/note edits; use media_history for consumption dates.",
    }, (data) => rpc.lists.getMediaList({ ...data, username }));

    register("my_list_filters", {
        inputSchema: mediaTypeSchema,
        description: "List available filters and tags for your media list.",
    }, (data) => rpc.lists.getFilters({ ...data, username }));

    register("search_my_list_filters", {
        inputSchema: mediaFilterAutocompleteSchema,
        description: "Find filter values for searchable people and companies: " +
            "movies (actors, directors), series/anime (actors, creators, networks), " +
            "games (companies), books (authors), manga (authors, publishers).",
    }, (data) => rpc.lists.searchFilters({ ...data, username }));

    register("my_tags", {
        inputSchema: mediaTypeSchema,
        description: "List your tag names for a media type.",
    }, (data) => rpc.userMedia.getTagNames(data));

    register("resolve_catalog_media", {
        write: true,
        inputSchema: mediaTypeApiIdSchema,
        annotations: { openWorldHint: true },
        description: "Convert a provider apiId to a MyLists mediaId, importing metadata if needed. " +
            "Then call add_media to add it to your list.",
    }, (data) => rpc.media.resolveExternal(data));

    register("add_media", {
        write: true,
        inputSchema: addMediaToListSchema,
        annotations: { idempotentHint: false },
        description: "Add a MyLists mediaId to your list. Omitted status uses the media default; set ratings with update_media.",
    }, (data) => rpc.userMedia.add(data));

    register("update_media", {
        write: true,
        inputSchema: updateUserMediaSchema,
        annotations: { destructiveHint: true },
        description: "Update one existing entry. Ratings are 0–10; progress, playtime in minutes and repeats are absolute totals. " +
            "Game achievements require both achievementsUnlocked and achievementsTotal, or null for both to clear. " +
            "TV rewatches require seasonRedos; read seasons first. Status changes can reset progress/repeats. " +
            "loggedAt backdates activity only. " +
            "kind=saved confirms persistence; kind=correction-required is an unsaved preview to review before supplying activityCorrection.",
    }, (data) => rpc.userMedia.update(data));

    register("edit_media_tag", {
        write: true,
        inputSchema: editMediaTagInputSchema,
        annotations: { idempotentHint: false, destructiveHint: true },
        description: "Add or detach a tag on one list entry. Global tag changes are unavailable.",
    }, (data) => rpc.userMedia.editTag(data));
};
