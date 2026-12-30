import type * as z from "zod";
import type {CoverType} from "@/shared/types/media-common.types";
import type {MediaEditFieldByType} from "@/shared/schemas/media-details.schema";
import type {MyListsImportItemBase} from "@/server/domain/imports/mylists-format";
import type {QuerySnapshotEntryColumn} from "@/server/mcp/sql-query/query-schema";
import {getTableName, sql, type InferSelectModel, type SQL, type SQLWrapper} from "drizzle-orm";
import {MediaCategory, type ApiProviderType, type MediaType, type Status} from "@/shared/utils/enums";
import type {ContinueMediaType, MediaSortFieldFor} from "@/shared/media-definitions/definition.registry";
import type {AnyMediaDefinition, MediaDefinition} from "@/shared/media-definitions/base/media.definition";
import type {AnySQLiteColumn, AnySQLiteTable, SelectedFieldsFlat, SQLiteColumn} from "drizzle-orm/sqlite-core";
import {type CommonMediaSortField, getCommonMediaSortColumns, type MediaSortColumns} from "@/server/domain/media/base/media-sorting.reads";
import {defineMediaFilterDefinitions, type MediaFilterDefinitions, type MediaFilterSource} from "@/server/domain/media/base/media-filters.reads";


type AffinityDefinitions = Record<string, TopAffinityDef>;
type AnyMediaStatisticsDefinition = MediaStatisticsDefinition;
type NotNullColumn<T> = AnySQLiteColumn<{ data: T; notNull: true }>;
type NullableColumn<T> = AnySQLiteColumn<{ data: T; notNull: false }>;
type ImportItemSchema = z.ZodType<MyListsImportItemBase & Record<string, any>>;
type SpecificAffinityKey<T extends Pick<MediaDefinition, "statistics">> = Exclude<T["statistics"]["affinities"][number]["key"], "genresStats">;


export type AnyMediaPersistenceDefinition = MediaPersistenceDefinition;


export type TopAffinityDef = {
    limit?: number;
    filters: SQL[];
    minRatingCount?: number;
    metricNameCol: SQLiteColumn;
    joinTable?: AnySQLiteTable & { mediaId: NotNullColumn<number> };
};


type MediaTableColumns = {
    id: NotNullColumn<number>;
    name: NotNullColumn<string>;
    addedAt: NullableColumn<string>;
    synopsis: NullableColumn<string>;
    lockStatus: NotNullColumn<boolean>;
    imageCover: NotNullColumn<string>;
    voteCount?: NullableColumn<number>;
    voteAverage?: NullableColumn<number>;
    releaseDate: NullableColumn<string>;
    collectionId?: NullableColumn<number>; // movies/games collection ids, not user collections
    apiId: NotNullColumn<string | number>;
    lastApiUpdate: NullableColumn<string>;
};


type ListTableColumns = {
    id: NotNullColumn<number>;
    redo?: NotNullColumn<number>;
    playtime?: NullableColumn<number>;
    userId: NotNullColumn<number>;
    status: NotNullColumn<Status>;
    rating: NullableColumn<number>;
    mediaId: NotNullColumn<number>;
    comment: NullableColumn<string>;
    addedAt: NullableColumn<string>;
    favorite: NotNullColumn<boolean>;
    lastUpdated: NullableColumn<string>;
    customCover: NullableColumn<string>;
    releaseNotificationsEnabled: NotNullColumn<boolean>;
};


type TagTableColumns = {
    tagId: NotNullColumn<number>;
    listId: NotNullColumn<number>;
};


type ProgressTotals = {
    timeSpent: number;
    totalRedo: number;
    totalSpecific: number;
};


type RelatedEntityTableColumns = {
    id: NotNullColumn<number>;
    name: NotNullColumn<string>;
    mediaId: NotNullColumn<number>;
};


type MediaTable = AnySQLiteTable & MediaTableColumns;
type ListTable = AnySQLiteTable & ListTableColumns;
type GenreTable = AnySQLiteTable & RelatedEntityTableColumns;
type TagTable = AnySQLiteTable & TagTableColumns;


export type BaseMediaTables<
    TMediaTable extends MediaTable = MediaTable,
    TListTable extends ListTable = ListTable,
    TGenreTable extends GenreTable = GenreTable,
    TTagTable extends TagTable = TagTable,
> = {
    mediaTable: TMediaTable;
    listTable: TListTable;
    genreTable: TGenreTable;
    tagTable: TTagTable;
};


type MediaCategoryDefinition = {
    extraFilter?: SQL;
    matchExact?: boolean;
    sourceTable: AnySQLiteTable;
    getFilter?: (name: string) => SQL;
    mediaIdColumn: NotNullColumn<number>;
    nameColumn: NullableColumn<string> | NotNullColumn<string>;
};


export type MediaSqlExpressions = {
    readonly listTitle: NotNullColumn<string>;
    readonly joinedTitle: SQL<string>;
    readonly listReleaseDate: NullableColumn<string>;
    readonly joinedReleaseDate: SQL<string | null>;
    readonly nonBlankListTitle: SQL;
    readonly nonBlankListReleaseDate: SQL;
    readonly titleSearchColumns: readonly SQLiteColumn[];
    readonly redoColumn?: NotNullColumn<number>;
    readonly durationColumn?: AnySQLiteColumn<{ data: number; notNull: true }>;
    readonly activityTitleSubquery: (userIdCol: SQLiteColumn, mediaIdCol: SQLiteColumn) => SQL;
    readonly getLoggedTitle: (media: { name: string }, state: Record<string, unknown>) => string;
};


type MediaSqlOverrides<TMedia = any, TList = any> = {
    readonly title?: NotNullColumn<string>;
    readonly releaseDate?: NullableColumn<string>;
    readonly originalName?: NullableColumn<string>;
    readonly durationColumn?: AnySQLiteColumn<{ data: number; notNull: true }>;
    readonly getLoggedTitle?: (media: TMedia, state: TList) => string;
};


type MediaSnapshotFacet = {
    readonly role: string;
    readonly table?: string;
    readonly column?: string;
    readonly fromList?: boolean;
    readonly condition?: string;
};


export type MediaSnapshotProjection = {
    readonly people: readonly MediaSnapshotFacet[];
    readonly attributes: readonly MediaSnapshotFacet[];
    readonly columns: Readonly<Partial<Record<QuerySnapshotEntryColumn, string>>>;
    readonly activityTitleSql?: string;
    readonly extraTables?: ReadonlyArray<{
        readonly table: "seasons";
        readonly sql: string;
    }>;
};


export type MediaContinuePersistence<TExtras extends SelectedFieldsFlat = SelectedFieldsFlat> = {
    readonly previewCondition?: SQL;
    readonly selectionExtras: TExtras;
};


interface MediaPersistenceDefinition<
    TTables extends BaseMediaTables = BaseMediaTables,
    TSortColumns extends MediaSortColumns = MediaSortColumns,
    TListExtras extends SelectedFieldsFlat = SelectedFieldsFlat,
    TContinue extends MediaContinuePersistence | null = MediaContinuePersistence | null,
> {
    readonly tables: TTables;
    readonly sortColumns: TSortColumns;
    readonly expressions: MediaSqlExpressions;
    readonly filters: MediaFilterDefinitions;
    readonly categories: Partial<Record<MediaCategory, MediaCategoryDefinition>>;
    readonly popularity?: {
        readonly eligibility: SQL;
    };
    readonly listSelectionExtras: TListExtras;
    readonly continue: TContinue;
}


interface MediaStatisticsDefinition<TAffinityDefinitions extends AffinityDefinitions = AffinityDefinitions> {
    readonly affinity: TAffinityDefinitions;
    readonly allUsers: {
        readonly timeSpent: SQL<number>;
        readonly totalSpecific: SQL<number>;
        readonly needsMediaJoin?: boolean;
    };
}


interface MediaPolicy<T extends BaseMediaTables = BaseMediaTables, U extends MediaType = MediaType> {
    readonly exportOmitKeys?: readonly string[];
    readonly editableFields: readonly MediaEditFieldByType[U][];
    readonly onBeforeCatalogDelete?: (mediaIds: number[]) => void;
    readonly canRefresh?: (media: InferSelectModel<T["mediaTable"]>) => string | null;
    readonly progressTotals: (state: InferSelectModel<T["listTable"]> | null, media: InferSelectModel<T["mediaTable"]>) => ProgressTotals;
}


type MediaIdentity<T extends MediaType = MediaType> = {
    readonly mediaType: T;
    readonly coverDirectory: Extract<CoverType, `${T}-covers`>;
};


type MediaIngestionPolicy = {
    readonly defaultPages?: number;
    readonly defaultDuration?: number;
    readonly externalApiSource: ApiProviderType;
    readonly limits?: {
        readonly genres?: number;
        readonly actors?: number;
        readonly writers?: number;
        readonly authors?: number;
        readonly networks?: number;
    };
    readonly refresh?: {
        readonly chunkSize?: number;
        readonly staleAfterDays?: number;
        readonly lockAfterMonths?: number;
        readonly releaseGraceMonths?: number;
        readonly activeProdStatuses?: readonly string[];
    };
};


type ProviderAttribution = {
    readonly name: string;
    readonly mediaUrl?: string;
};


export type AnyServerMediaDefinition = {
    readonly identity: MediaIdentity;
    readonly ingestion: MediaIngestionPolicy;
    readonly attribution: ProviderAttribution;
    readonly snapshot: MediaSnapshotProjection;
    readonly persistence: AnyMediaPersistenceDefinition;
    readonly statistics: AnyMediaStatisticsDefinition;
    readonly listImport: {
        readonly itemSchema: ImportItemSchema;
    };
    readonly policy: {
        readonly exportOmitKeys?: readonly string[];
        readonly onBeforeCatalogDelete?: (mediaIds: number[]) => void;
        readonly canRefresh?: (media: any) => string | null;
        readonly editableFields: readonly MediaEditFieldByType[MediaType][];
        readonly progressTotals: (state: any, media: any) => ProgressTotals;
    };
};


const createMediaExpressions = <TTables extends BaseMediaTables>(
    { mediaTable, listTable }: TTables,
    overrides?: MediaSqlOverrides<InferSelectModel<TTables["mediaTable"]>, InferSelectModel<TTables["listTable"]>>,
): MediaSqlExpressions => {
    const titleOverride = overrides?.title;
    const releaseDateOverride = overrides?.releaseDate;

    const titleSearchColumns: SQLiteColumn[] = [mediaTable.name];
    if (titleOverride) titleSearchColumns.push(titleOverride);
    if (overrides?.originalName) titleSearchColumns.push(overrides.originalName);

    return {
        listTitle: titleOverride ?? mediaTable.name,
        listReleaseDate: releaseDateOverride ?? mediaTable.releaseDate,
        joinedTitle: titleOverride
            ? sql<string>`COALESCE(${titleOverride}, ${mediaTable.name})`
            : sql<string>`${mediaTable.name}`,
        joinedReleaseDate: releaseDateOverride
            ? sql<string | null>`CASE WHEN ${listTable.id} IS NOT NULL THEN ${releaseDateOverride} ELSE ${mediaTable.releaseDate} END`
            : sql<string | null>`${mediaTable.releaseDate}`,
        nonBlankListTitle: titleOverride
            ? sql`COALESCE(NULLIF(trim(${titleOverride}), ''), ${mediaTable.name})`
            : sql`${mediaTable.name}`,
        nonBlankListReleaseDate: releaseDateOverride
            ? sql`COALESCE(NULLIF(trim(${releaseDateOverride}), ''), NULLIF(trim(${mediaTable.releaseDate}), ''))`
            : sql`${mediaTable.releaseDate}`,
        titleSearchColumns,
        redoColumn: listTable.redo,
        durationColumn: overrides?.durationColumn,
        activityTitleSubquery: (userIdCol, mediaIdCol) => {
            const mediaNameSubquery = sql`(SELECT ${mediaTable.name}
                FROM ${mediaTable}
                WHERE ${mediaTable.id} = ${mediaIdCol})`;

            return titleOverride
                ? sql`COALESCE((SELECT ${titleOverride}
                    FROM ${listTable}
                    WHERE ${listTable.userId} = ${userIdCol}
                        AND ${listTable.mediaId} = ${mediaIdCol}),
                    ${mediaNameSubquery})`
                : mediaNameSubquery;
        },
        getLoggedTitle: overrides?.getLoggedTitle
            ? (media, state) => overrides.getLoggedTitle!(media as InferSelectModel<TTables["mediaTable"]>, state as InferSelectModel<TTables["listTable"]>)
            : (media) => media.name,
    };
};


export const defineServerMediaDefinition = <
    const TTables extends BaseMediaTables,
    const TSharedDef extends AnyMediaDefinition,
    const TImportSchema extends ImportItemSchema,
    const TListExtras extends SelectedFieldsFlat,
    const TIngestion extends Omit<MediaIngestionPolicy, "externalApiSource">,
    const TAffinityDefs extends Readonly<Record<SpecificAffinityKey<TSharedDef>, TopAffinityDef>>,
    const TContinue extends (TSharedDef["identity"]["mediaType"] extends ContinueMediaType ? MediaContinuePersistence : null),
    const TSpeSortColumns extends Record<Exclude<MediaSortFieldFor<TSharedDef["identity"]["mediaType"]>, CommonMediaSortField>, SQLWrapper>,
>(definition: {
    readonly shared: TSharedDef;
    readonly ingestion: TIngestion;
    readonly attribution: ProviderAttribution;
    readonly snapshot: MediaSnapshotProjection;
    readonly statistics: MediaStatisticsDefinition<TAffinityDefs>;
    readonly policy: MediaPolicy<TTables, TSharedDef["identity"]["mediaType"]>;
    readonly listImport: {
        readonly itemSchema: TImportSchema;
    };
    readonly persistence: {
        readonly tables: TTables;
        readonly continue: TContinue;
        readonly sortColumns: TSpeSortColumns;
        readonly listSelectionExtras: TListExtras;
        readonly popularity?: { readonly eligibility: SQL };
        readonly categories?: Partial<Record<MediaCategory, MediaCategoryDefinition>>;
        readonly overrides?: MediaSqlOverrides<InferSelectModel<TTables["mediaTable"]>, InferSelectModel<TTables["listTable"]>>;
        readonly filters: Readonly<Record<NoInfer<Extract<keyof TSharedDef["filters"]["metadata"], string>>, MediaFilterSource>>;
    };
}) => {
    const mediaType = definition.shared.identity.mediaType as TSharedDef["identity"]["mediaType"];
    const identity: MediaIdentity<TSharedDef["identity"]["mediaType"]> = {
        mediaType,
        coverDirectory: `${mediaType}-covers` as Extract<CoverType, `${TSharedDef["identity"]["mediaType"]}-covers`>,
    };
    const ingestion = {
        externalApiSource: definition.shared.externalSearch.provider,
        ...definition.ingestion,
    };

    const expressions = createMediaExpressions(definition.persistence.tables, definition.persistence.overrides);

    const sortColumns: MediaSortColumns & TSpeSortColumns = {
        ...getCommonMediaSortColumns(definition.persistence.tables, expressions),
        ...definition.persistence.sortColumns,
    };

    const filters = defineMediaFilterDefinitions(definition.shared, definition.persistence.tables, expressions, definition.persistence.filters);
    const continuePersistence = (definition.persistence.continue
        ? {
            selectionExtras: definition.persistence.continue.selectionExtras,
            previewCondition: definition.persistence.continue.previewCondition,
        }
        : null) as TContinue extends MediaContinuePersistence<infer TContinueExtras>
        ? { readonly previewCondition: SQL | undefined; readonly selectionExtras: TContinueExtras }
        : null;

    return {
        identity,
        ingestion,
        policy: definition.policy,
        snapshot: definition.snapshot,
        statistics: definition.statistics,
        listImport: definition.listImport,
        attribution: definition.attribution,
        persistence: {
            filters,
            expressions,
            sortColumns,
            continue: continuePersistence,
            tables: definition.persistence.tables,
            popularity: definition.persistence.popularity,
            listSelectionExtras: definition.persistence.listSelectionExtras,
            categories: {
                [MediaCategory.GENRE]: {
                    matchExact: true,
                    sourceTable: definition.persistence.tables.genreTable,
                    nameColumn: definition.persistence.tables.genreTable.name,
                    mediaIdColumn: definition.persistence.tables.genreTable.mediaId,
                },
                ...definition.persistence.categories,
            },
        },
    };
};


export const createCommaSplitCategoryFilter = (mediaIdColumn: SQLiteColumn, table: AnySQLiteTable, column: SQLiteColumn) => {
    const col = sql.raw(column.name);
    const tableSql = sql.raw(getTableName(table));

    return (name: string) => {
        const escaped = name.replace(/[\\%_]/g, "\\$&");
        return sql`${mediaIdColumn} IN (
            SELECT id FROM ${tableSql} WHERE ${col} = ${name}
            UNION ALL
            SELECT id FROM ${tableSql} WHERE instr(${col}, ',') > 0 AND (',' || REPLACE(${col}, ', ', ',') || ',') LIKE ${`%,${escaped},%`} ESCAPE '\\'
        )`;
    };
};
