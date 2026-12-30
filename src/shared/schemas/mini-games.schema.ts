import * as z from "zod";
import {isMediaType} from "@/shared/schemas/common.schema";
import {WCF_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";


export const WCF_MAX_ROUNDS = 30;


export const startWhichCameFirstRunSchema = z.object({
    mediaTypes: z.array(z.enum(WCF_MEDIA_TYPES, {
        error: (issue) => isMediaType(issue.input) ? `${issue.input.toUpperCase()} is not a permitted media type for this game.` : undefined,
    })).min(1).max(WCF_MEDIA_TYPES.length).transform((types) => [...new Set(types)]),
});

export const answerWhichCameFirstRoundSchema = z.object({
    runId: z.number().int().positive(),
    roundId: z.number().int().positive(),
    selectedSide: z.enum(["left", "right"]),
});
