import type z from "zod";
import type {MediaSortKey} from "@/lib/media-definitions/base/media-sorting";
import type {ApiProviderType, MediaCategory, MediaType, Status} from "@/lib/utils/enums";
import type {ContinueDefinition} from "@/lib/media-definitions/base/continue.definition";
import type {commonMediaFilters, MediaFilterSchemas} from "@/lib/media-definitions/base/media-filters";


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
    unit: Readonly<{
        long: string;
        short: string;
        plural: string;
        singular: string;
    }>;
}>;


export type MediaDefinition<TMediaType extends MediaType = MediaType> = Readonly<{
    statuses: readonly Status[];
    releaseNotifications: boolean;
    statistics: MediaStatsDefinition;
    progress: MediaProgressDefinition;
    metadataSchema: z.ZodObject<z.core.$ZodShape, z.core.$strict>;
    continue: ContinueDefinition<never> | (TMediaType extends typeof MediaType.MOVIES ? null : never);
    identity: Readonly<{
        mediaType: TMediaType;
    }>;
    externalSearch?: Readonly<{
        provider: ApiProviderType;
    }>;
    filters: Readonly<{
        metadata: MediaFilterSchemas;
        common: Readonly<Partial<typeof commonMediaFilters>>;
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


export type AnyMediaDefinition =
    | MediaDefinition<typeof MediaType.MOVIES>
    | MediaDefinition<Exclude<MediaType, typeof MediaType.MOVIES>>;


export const defineMediaDefinition = <const TDefinition extends AnyMediaDefinition>(definition: TDefinition) => {
    return definition;
};
