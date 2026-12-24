import * as z from "zod";
import {PROGRESS_MAX} from "@/shared/utils/constants";
import {mediaFilterNamesSchema} from "@/shared/schemas/common.schema";
import {defineMediaDefinition} from "@/shared/media-definitions/base/media.definition";
import {ApiProviderType, MediaCategory, MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {commonEditableFields, metadataTextSchema, metadataIntegerSchema, blankMetadataFieldSchema} from "@/shared/media-definitions/base/media-metadata";


export const MANGA_FIXED_DURATION_MIN = 7;


const mangaMetadataSchema = z.strictObject({
    ...commonEditableFields,
    publishers: metadataTextSchema,
    chapters: z.union([metadataIntegerSchema, blankMetadataFieldSchema]).nullable().optional(),
    genres: z.array(z.union([
        z.string().trim().min(1),
        z.strictObject({ name: z.string().trim().min(1) }),
    ])).optional(),
});


export const mangaDefinition = defineMediaDefinition({
    releaseNotifications: false,
    metadataSchema: mangaMetadataSchema,
    statuses: [Status.IN_PROGRESS, Status.COMPLETED, Status.ON_HOLD, Status.DROPPED, Status.PLANNED],
    filters: {
        multiValueMetadata: ["authors"],
        searchableMetadata: ["authors", "publishers"],
        metadata: {
            authors: mediaFilterNamesSchema,
            publishers: mediaFilterNamesSchema,
        },
    },
    continue: {
        getUpdate: (state: { currentChapter: number; chapters: number | null }) => {
            const nextChapter = Math.min(state.currentChapter + 1, state.chapters || PROGRESS_MAX, PROGRESS_MAX);
            if (nextChapter > state.currentChapter) {
                return { type: UpdateType.CHAPTER, currentChapter: nextChapter };
            }
            return state.chapters && state.currentChapter === state.chapters
                ? { type: UpdateType.STATUS, status: Status.COMPLETED }
                : null;
        },
    },
    sorting: {
        default: "title_asc",
        options: [
            "title_asc", "title_desc", "rating_highest", "rating_lowest",
            "release_newest", "release_oldest", "added_newest", "added_oldest",
            "modified_newest", "modified_oldest", "redo_highest", "chapters_highest", "chapters_lowest",
        ],
        labels: {
            redo_highest: "Re-Read",
            release_newest: "Published Date +",
            release_oldest: "Published Date -",
        },
    },
    identity: {
        mediaType: MediaType.MANGA,
    },
    externalSearch: {
        provider: ApiProviderType.MANGA,
    },
    terminology: {
        entry: {
            plural: "manga",
            singular: "manga",
        },
    },
    progress: {
        inputStep: 1,
        unit: {
            short: "ch.",
            plural: "chapters",
            singular: "chapter",
            long: "Chapters Read",
        },
        timing: {
            kind: "fixed",
            minutesPerUnit: MANGA_FIXED_DURATION_MIN,
        },
    },
    statistics: {
        affinities: [
            { key: "authorsStats", label: "Authors", category: MediaCategory.CREATOR },
            { key: "genresStats", label: "Genres", category: MediaCategory.GENRE },
            { key: "publishersStats", label: "Publishers", category: MediaCategory.PUBLISHER },
        ],
        repeat: {
            label: "Rereads",
            rateLabel: "Reread rate",
        },
        timeComparison: {
            referenceHours: 20,
            secondaryHours: 10 / 60,
            referenceLabel: "reads of the complete Death Note manga",
            secondaryLabel: "manga chapters, at ten minutes per chapter",
        },
        progress: {
            redoLabel: "manga re-read",
            totalSpecificLabel: "Total Chapters Read",
        },
        durationDistribution: {
            unit: "ch.",
            rangeMode: "integer",
            label: "Chapters Distribution",
        },
    },
});
