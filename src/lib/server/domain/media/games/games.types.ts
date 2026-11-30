import * as z from "zod";
import {createInsertSchema} from "drizzle-orm/zod";
import {games, gamesList} from "@/lib/server/database/schema";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import {ApiProviderType, GamesPlatformsEnum, MediaType} from "@/lib/utils/enums";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/lib/server/domain/imports/mylists-format";
import {
    importCommentSchema,
    importExternalNumericIdSchema,
    importFavoriteSchema,
    importPlaytimeSchema,
    importRatingSchema,
    importSteamAppIdSchema,
    nullableImportProgressSchema
} from "@/lib/server/domain/imports/import-list-validation";


export type Game = typeof games.$inferSelect;
export type GamesList = typeof gamesList.$inferSelect;


export type UpsertGameWithDetails = {
    mediaData: typeof games.$inferInsert,
    genresData?: { name: string }[],
    platformsData?: { name: string }[],
    companiesData?: { name: string, developer: boolean, publisher: boolean }[],
};

export type UpdateGameWithDetails = Omit<UpsertGameWithDetails, "mediaData"> & {
    mediaData: Partial<UpsertGameWithDetails["mediaData"]> & Pick<UpsertGameWithDetails["mediaData"], "apiId">;
};


export const gamesFinalListInsertSchema = createInsertSchema(gamesList).extend({
    status: mediaStatusSchema(MediaType.GAMES),
    customCover: z.string().nullable().optional(),
    platform: z.enum(GamesPlatformsEnum).nullable().optional(),
});


const gamesImportListSchema = createInsertSchema(gamesList).extend({
    rating: importRatingSchema,
    comment: importCommentSchema,
    playtime: importPlaytimeSchema,
    favorite: importFavoriteSchema,
    status: mediaStatusSchema(MediaType.GAMES),
    achievementsTotal: nullableImportProgressSchema,
    achievementsUnlocked: nullableImportProgressSchema,
    platform: z.enum(GamesPlatformsEnum).nullish(),
});


const refineGameAchievementsPair = (data: { achievementsUnlocked?: number | null; achievementsTotal?: number | null }, ctx: z.RefinementCtx) => {
    const total = data.achievementsTotal ?? null;
    const unlocked = data.achievementsUnlocked ?? null;

    if (unlocked === null && total === null) {
        return;
    }

    if (unlocked === null || total === null) {
        ctx.addIssue({
            code: "custom",
            path: ["achievementsUnlocked"],
            message: "Both unlocked and total achievements must be provided together.",
        });
        return;
    }

    if (total < 1) {
        ctx.addIssue({
            code: "custom",
            path: ["achievementsTotal"],
            message: "Total achievements must be at least 1.",
        });
    }
    else if (unlocked > total) {
        ctx.addIssue({
            code: "custom",
            path: ["achievementsUnlocked"],
            message: "Unlocked achievements cannot exceed total achievements.",
        });
    }
};


const gamesImportPayloadBaseSchema = gamesImportListSchema.omit({
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
}).extend({
    steamAppId: importSteamAppIdSchema,
});


export const gamesImportPayloadSchema = gamesImportPayloadBaseSchema.superRefine(refineGameAchievementsPair);


const refineGameIdentity = refineImportIdentity(ApiProviderType.IGDB);


export const gamesImportItemSchema = myListsImportBaseItemSchema.extend({
    mediaType: z.literal(MediaType.GAMES),
    externalApiId: importExternalNumericIdSchema,
    ...gamesImportPayloadBaseSchema.shape,
}).superRefine((data, ctx) => {
    refineGameIdentity(data, ctx);
    refineGameAchievementsPair(data, ctx);
});
