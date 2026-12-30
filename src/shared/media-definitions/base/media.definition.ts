import type * as z from "zod";
import type {MediaSortKey} from "@/shared/media-definitions/base/media-sorting";
import type {ApiProviderType, MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import type {ContinueDefinition} from "@/shared/media-definitions/base/continue.definition";


export type MediaFilterArraySchema = z.core.$ZodArray<z.core.$ZodType<string>> & { readonly element: z.core.SomeType };
type MediaFilterSchemas = Readonly<Record<string, MediaFilterArraySchema>>;


type MediaProgressTiming =
    | Readonly<{ kind: "fixed"; minutesPerUnit: number }>
    | Readonly<{ kind: "media-duration"; fallbackMinutes: number }>
    | Readonly<{ kind: "stored-minutes"; minutesPerInputUnit: number }>;


type MediaStatsDefinition = Readonly<{
    affinities: ReadonlyArray<Readonly<{
        label: string;
        key: `${string}Stats`;
        category?: MediaCategory;
        format?: "language" | "region";
    }>>;
    repeat: Readonly<{
        label: string;
        rateLabel: string;
    }>;
    timeComparison: Readonly<{
        referenceHours: number;
        referenceLabel: string;
        secondaryHours: number;
        secondaryLabel: string;
    }>;
    progress?: Readonly<{
        redoLabel: string;
        totalSpecificLabel: string;
    }>;
    durationDistribution: Readonly<{
        unit: string;
        label: string;
        rangeMode?: "continuous" | "integer";
    }>;
}>;


type MediaProgressDefinition = Readonly<{
    inputStep: number;
    timing: MediaProgressTiming;
    activitySummary: "units" | "entries" | "count";
    unit: Readonly<{
        long: string;
        short: string;
        plural: string;
        singular: string;
    }>;
}>;


type MediaRedoDefinition = Readonly<{
    verb: string;
    suffix: string;
}>;


export type MediaDefinition<TMediaType extends MediaType = MediaType> = Readonly<{
    alwaysActive: boolean;
    supportsWcf: boolean;
    supportsTrends: boolean;
    statuses: readonly Status[];
    releaseNotifications: boolean;
    redo: MediaRedoDefinition | null;
    statistics: MediaStatsDefinition;
    progress: MediaProgressDefinition;
    refresh?: Readonly<{
        bulk?: boolean;
        managerOnly?: boolean;
    }>;
    metadataSchema: z.ZodObject<z.core.$ZodShape, z.core.$strict>;
    updatePayloadSchema: z.ZodType;
    continue: ContinueDefinition<never> | null;
    identity: Readonly<{
        mediaType: TMediaType;
    }>;
    externalSearch: Readonly<{
        provider: ApiProviderType;
        defaultFilters?: Readonly<{
            provider: typeof ApiProviderType.TMDB;
            mediaType: typeof MediaType.MOVIES | typeof MediaType.SERIES;
        }>;
    }>;
    filters: Readonly<{
        metadata: MediaFilterSchemas;
        personalMetadata?: readonly string[];
        searchableMetadata: readonly string[];
        multiValueMetadata: readonly string[];
    }>;
    sorting: Readonly<{
        default: MediaSortKey;
        options: readonly MediaSortKey[];
        labels?: Readonly<Partial<Record<MediaSortKey, string>>>;
    }>;
    terminology: Readonly<{
        entry: Readonly<{
            plural: string;
            singular: string;
        }>;
    }>;
}>;


export type AnyMediaDefinition = MediaDefinition;


export const defineMediaDefinition = <const TDefinition extends AnyMediaDefinition>(definition: TDefinition) => {
    return definition;
};
