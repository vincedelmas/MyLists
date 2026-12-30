import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";
import {MEDIA_OF_YEAR_BLURB_MAX_LENGTH, MEDIA_OF_YEAR_MAX_ITEMS, MEDIA_OF_YEAR_MAX_YEAR, MEDIA_OF_YEAR_MIN_YEAR} from "@/shared/types/media-of-year.types";


export type MediaOfYearPick = z.infer<typeof saveMediaOfYearSchema>["items"][number];


export const saveMediaOfYearSchema = z.strictObject({
    year: z.coerce.number().int().min(MEDIA_OF_YEAR_MIN_YEAR).max(MEDIA_OF_YEAR_MAX_YEAR),
    items: z.array(z.strictObject({
        mediaId: z.number().int().positive(),
        mediaType: z.enum(MediaType),
        isOverall: z.boolean().default(false),
        blurb: z.string().trim()
            .max(MEDIA_OF_YEAR_BLURB_MAX_LENGTH, `Blurb cannot exceed ${MEDIA_OF_YEAR_BLURB_MAX_LENGTH} characters.`)
            .nullish(),
    })).max(MEDIA_OF_YEAR_MAX_ITEMS, `You can pick at most ${MEDIA_OF_YEAR_MAX_ITEMS} items.`),
}).superRefine(({ items }, ctx) => {
    const seen = new Set<string>();
    let overallCount = 0;

    items.forEach((item, index) => {
        const key = toItemKey(item);
        if (seen.has(key)) {
            ctx.addIssue({
                code: "custom",
                path: ["items", index],
                message: "Duplicate media items are not allowed in the same year.",
            });
        }
        seen.add(key);

        if (item.isOverall) {
            overallCount += 1;
            if (overallCount > 1) {
                ctx.addIssue({
                    code: "custom",
                    path: ["items", index, "isOverall"],
                    message: "Only one item can be crowned Overall Media of the Year.",
                });
            }
        }
    });
});
