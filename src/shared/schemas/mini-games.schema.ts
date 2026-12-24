import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";


export const WCF_MAX_ROUNDS = 30;
export const WCF_MEDIA_TYPES = [MediaType.SERIES, MediaType.ANIME, MediaType.MOVIES, MediaType.GAMES, MediaType.MANGA] as const;
export type WcfMediaType = (typeof WCF_MEDIA_TYPES)[number];


export const startWhichCameFirstRunSchema = z.object({
    mediaTypes: z.array(z.enum(WCF_MEDIA_TYPES, {
        error: (issue) => issue.input === MediaType.BOOKS ? "BOOKS is not a permitted media type for this game." : undefined,
    })).min(1).max(WCF_MEDIA_TYPES.length).transform((types) => [...new Set(types)]),
});

export const answerWhichCameFirstRoundSchema = z.object({
    runId: z.number().int().positive(),
    roundId: z.number().int().positive(),
    selectedSide: z.enum(["left", "right"]),
});
