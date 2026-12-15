import * as z from "zod";
import {toItemKey} from "@/lib/utils/media/item-key";
import {mediaTypeFieldSchema, positiveIntFieldSchema, usernameFieldSchema} from "@/lib/schemas/common.schema";
import {MEDIA_OF_YEAR_BLURB_MAX_LENGTH, MEDIA_OF_YEAR_MAX_ITEMS, MEDIA_OF_YEAR_MIN_YEAR} from "@/lib/types/media-of-year.types";


export type MediaOfYearPickInput = z.infer<typeof mediaOfYearPickInputSchema>;


export const mediaOfYearYearSchema = z.coerce.number().int().min(MEDIA_OF_YEAR_MIN_YEAR).max(2100);

export const mediaOfYearUsernameSchema = z.strictObject({ username: usernameFieldSchema });

export const mediaOfYearYearOnlySchema = z.strictObject({ year: mediaOfYearYearSchema });


const mediaOfYearPickInputSchema = z.strictObject({
    mediaId: positiveIntFieldSchema,
    mediaType: mediaTypeFieldSchema,
    isOverall: z.boolean().default(false),
    blurb: z.string().trim()
        .max(MEDIA_OF_YEAR_BLURB_MAX_LENGTH, `Blurb cannot exceed ${MEDIA_OF_YEAR_BLURB_MAX_LENGTH} characters.`)
        .optional().nullable(),
});


export const saveMediaOfYearSchema = z.strictObject({
    year: mediaOfYearYearSchema,
    items: z.array(mediaOfYearPickInputSchema)
        .max(MEDIA_OF_YEAR_MAX_ITEMS, `You can pick at most ${MEDIA_OF_YEAR_MAX_ITEMS} items.`),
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
