import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {positiveIntFieldSchema} from "@/lib/schemas/common.schema";


export const WCF_MAX_ROUNDS = 30;
export const WCF_MEDIA_TYPES = [MediaType.SERIES, MediaType.ANIME, MediaType.MOVIES, MediaType.GAMES, MediaType.MANGA] as const;
export type WcfMediaType = (typeof WCF_MEDIA_TYPES)[number];


export const mediadleSuggestionsSchema = z.object({
    query: z.string().trim().min(1),
});

export const addMediadleGuessSchema = z.object({
    guess: z.string().trim().min(1),
});


export const startWhichCameFirstRunSchema = z.object({
    mediaTypes: z.array(z.enum(WCF_MEDIA_TYPES, {
        error: (issue) => issue.input === MediaType.BOOKS ? "BOOKS is not a permitted media type for this game." : undefined,
    })).min(1).max(WCF_MEDIA_TYPES.length).transform((types) => [...new Set(types)]),
});

export const answerWhichCameFirstRoundSchema = z.object({
    runId: positiveIntFieldSchema,
    roundId: positiveIntFieldSchema,
    selectedSide: z.enum(["left", "right"]),
});

export const abandonWhichCameFirstRunSchema = z.object({
    runId: positiveIntFieldSchema,
});
