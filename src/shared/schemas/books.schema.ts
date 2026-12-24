import * as z from "zod";
import {PROGRESS_MAX} from "@/shared/utils/constants";
import {booksDefinition} from "@/shared/media-definitions/books.definition";
import {coercedPositiveIntFieldSchema, HTTP_URL_PROTOCOL} from "@/shared/schemas/common.schema";
import {blankMetadataFieldSchema, metadataDateSchema, metadataIntegerSchema} from "@/shared/media-definitions/base/media-metadata";


export type CreateBookPayload = z.infer<typeof createBookSchema>;
export type UpdateUserBookDetailsPayload = z.infer<typeof updateUserBookDetailsSchema>;


const requiredTextSchema = z.string().trim().min(1, "This field is required.");
const optionalEditionTextSchema = z.union([z.string().trim().min(1).max(255), blankMetadataFieldSchema])
    .nullish().transform(v => v ?? null);


export const createBookSchema = booksDefinition.metadataSchema.pick({
    name: true, authors: true, pages: true, language: true, publishers: true,
    releaseDate: true, synopsis: true, imageCover: true,
}).required().extend({
    language: booksDefinition.metadataSchema.shape.language.pipe(requiredTextSchema),
    synopsis: booksDefinition.metadataSchema.shape.synopsis.pipe(requiredTextSchema),
    releaseDate: booksDefinition.metadataSchema.shape.releaseDate.pipe(z.iso.date()),
    imageCover: booksDefinition.metadataSchema.shape.imageCover.pipe(z.url({ protocol: HTTP_URL_PROTOCOL }).trim()),
    publishers: booksDefinition.metadataSchema.shape.publishers.pipe(requiredTextSchema),
    pages: booksDefinition.metadataSchema.shape.pages.unwrap().pipe(z.number().int().positive("Enter the number of pages.")),
    genres: z.array(z.enum(booksDefinition.genres))
        .min(1, "Select at least one genre.")
        .max(booksDefinition.maxGenres),
    authors: booksDefinition.metadataSchema.shape.authors.unwrap().trim()
        .refine(value => value.split(",").some(name => name.trim()), "Add at least one author."),
});


export const updateUserBookDetailsSchema = z.object({
    mediaId: coercedPositiveIntFieldSchema,
    customLanguage: optionalEditionTextSchema,
    customPublisher: optionalEditionTextSchema,
    customReleaseDate: metadataDateSchema.transform(v => v ?? null),
    customTitle: z.string().trim()
        .min(1, "Title is required.")
        .max(300, "Title cannot exceed 300 characters."),
    customPages: metadataIntegerSchema.pipe(
        z.number().int("Enter a whole number of pages.")
            .min(0, "Pages cannot be negative.")
            .max(PROGRESS_MAX, `Pages cannot exceed ${PROGRESS_MAX}.`),
    ),
});
