import type {MediaType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getDbClient} from "@/server/database/async-storage";
import {isActivityFilterActive} from "@/shared/utils/media/activity";
import type {SQLiteColumn, SQLiteTable} from "drizzle-orm/sqlite-core";
import type {BrowseFilterOptions} from "@/shared/types/media-list.types";
import {mediaTags, userMediaMonthlyActivity} from "@/server/database/schema";
import type {MediaDefinition} from "@/shared/media-definitions/base/media.definition";
import type {MediaMetadataFilterKey, MediaMetadataFilters} from "@/shared/media-definitions/definition.registry";
import type {AnyMediaPersistenceDefinition, BaseMediaTables} from "@/server/media-definitions/media.definition";
import {and, asc, eq, exists, gte, inArray, isNotNull, lte, or, type SQL, sql} from "drizzle-orm";
import type {
    MediaActivityFilter,
    MediaCommonFilters,
    MediaFilterMatch,
    ScopedMediaFilterValues,
} from "@/shared/schemas/media-filters.schema";


export const getMediaTagNames = (mediaType: MediaType, userId: number) => {
    return getDbClient()
        .select({ name: mediaTags.name })
        .from(mediaTags)
        .where(and(eq(mediaTags.userId, userId), eq(mediaTags.mediaType, mediaType)))
        .orderBy(asc(mediaTags.name))
        .all();
};


type MediaFilterOptionsScope = { mediaIds: SQL; userId?: number; query?: string };
type MediaFilterSource = Omit<ArrayFilterSpec, "mediaTable" | "searchable">;
type MediaFilterArgs = MediaCommonFilters & MediaMetadataFilters & { userId?: number; now: Date };


const computeRelativeMonthCutoff = (now: Date, monthsAgo: number) => {
    const date = new Date(now);
    const day = date.getUTCDate();

    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - monthsAgo);

    const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, monthEnd));

    return date.toISOString();
};

type ArrayFilterSpec = {
    searchable?: boolean;
    splitValues?: boolean;
    filterColumn: SQLiteColumn;
    mediaTable: SQLiteTable & { id: SQLiteColumn };
    entityTable?: SQLiteTable & { mediaId: SQLiteColumn };
    optionsTable?: SQLiteTable & { mediaId: SQLiteColumn; userId: SQLiteColumn };
};


type CommonFilterDefinition = {
    personal?: boolean;
    isActive: (args: MediaFilterArgs) => boolean;
    getCondition: (args: MediaFilterArgs) => SQL;
};


type ArrayFilterRuntime = {
    personal?: boolean;
    searchable?: boolean;
    getCondition: (values: readonly string[], match?: MediaFilterMatch) => SQL;
    getOptions: (scope: MediaFilterOptionsScope) => string[];
};


export type MediaFilterDefinitions = {
    genres: ArrayFilterRuntime;
    common: Record<keyof MediaCommonFilters, CommonFilterDefinition>;
    metadata: Partial<Record<MediaMetadataFilterKey, ArrayFilterRuntime>>;
};


type StaticMediaFilterSource = {
    empty?: boolean;
    mediaIds: SQL;
    mediaType: MediaType;
    definition: AnyMediaPersistenceDefinition;
};


export const getMediaNameSearchCondition = (mediaTable: BaseMediaTables["mediaTable"], query: string, listTitleColumn?: SQLiteColumn) => {
    const trimmed = query.trim();
    const conditions: SQL[] = [sql`INSTR(LOWER(${mediaTable.name}), LOWER(${trimmed})) > 0`];

    if (mediaTable.originalName) {
        conditions.push(sql`INSTR(LOWER(${mediaTable.originalName}), LOWER(${trimmed})) > 0`);
    }

    if (listTitleColumn) {
        conditions.push(sql`INSTR(LOWER(${listTitleColumn}), LOWER(${trimmed})) > 0`);
    }

    return conditions.length > 1 ? or(...conditions)! : conditions[0];
};


const getMediaActivityFilterCondition = (
    mediaType: MediaType,
    listTable: BaseMediaTables["listTable"],
    userId: number,
    activity: MediaActivityFilter,
): SQL => {
    const startMonth = activity.year !== undefined ? `${activity.year}-01` : activity.startMonth;
    const endMonth = activity.year !== undefined ? `${activity.year}-12` : activity.endMonth;

    return exists(getDbClient()
        .select({ id: userMediaMonthlyActivity.id })
        .from(userMediaMonthlyActivity)
        .where(and(
            eq(userMediaMonthlyActivity.userId, userId),
            eq(userMediaMonthlyActivity.mediaType, mediaType),
            eq(userMediaMonthlyActivity.mediaId, listTable.mediaId),
            eq(userMediaMonthlyActivity.hidden, false),
            startMonth ? gte(userMediaMonthlyActivity.monthBucket, startMonth) : undefined,
            endMonth ? lte(userMediaMonthlyActivity.monthBucket, endMonth) : undefined,
        )));
};


const getAvailableActivityYears = (
    userId: number,
    sources: readonly { mediaType: MediaType; mediaIds: SQL }[],
): number[] => {
    if (sources.length === 0) return [];

    const scopeConditions = sources.map(({ mediaType, mediaIds }) => and(
        eq(userMediaMonthlyActivity.mediaType, mediaType),
        sql`${userMediaMonthlyActivity.mediaId} IN (${mediaIds})`,
    ));

    return getDbClient()
        .selectDistinct({ year: sql<number>`CAST(SUBSTR(${userMediaMonthlyActivity.monthBucket}, 1, 4) AS INTEGER)` })
        .from(userMediaMonthlyActivity)
        .where(and(
            eq(userMediaMonthlyActivity.userId, userId),
            eq(userMediaMonthlyActivity.hidden, false),
            scopeConditions.length > 1 ? or(...scopeConditions)! : scopeConditions[0],
        ))
        .orderBy(sql`1 DESC`)
        .all()
        .map(row => row.year);
};


const buildArrayValuesCondition = (
    { entityTable, filterColumn, mediaTable, splitValues }: ArrayFilterSpec,
    rawValues: readonly string[],
    match: MediaFilterMatch = "any",
): SQL => {
    const values = [...new Set(rawValues)];
    const valueList = sql.join(values.map(value => sql`${value}`), sql`, `);

    if (splitValues) {
        if (match === "all" && values.length > 1) {
            return sql`(
                SELECT COUNT(DISTINCT TRIM(value))
                FROM JSON_EACH('[' || REPLACE(JSON_QUOTE(${filterColumn}), ',', '","') || ']')
                WHERE TRIM(value) IN (${valueList})
            ) = ${values.length}`;
        }

        return sql`EXISTS (
            SELECT 1 FROM JSON_EACH('[' || REPLACE(JSON_QUOTE(${filterColumn}), ',', '","') || ']')
            WHERE TRIM(value) IN (${valueList})
        )`;
    }

    if (!entityTable) {
        if (match === "all" && values.length > 1) {
            return sql`0`;
        }
        return inArray(filterColumn, values);
    }

    if (match === "all" && values.length > 1) {
        return sql`(
            SELECT COUNT(DISTINCT ${filterColumn})
            FROM ${entityTable}
            WHERE ${entityTable.mediaId} = ${mediaTable.id}
                AND ${filterColumn} IN (${valueList})
        ) = ${values.length}`;
    }

    return exists(getDbClient()
        .select({ mediaId: entityTable.mediaId })
        .from(entityTable)
        .where(and(
            eq(entityTable.mediaId, mediaTable.id),
            inArray(filterColumn, values),
        )));
};


const createArrayFilter = (spec: ArrayFilterSpec): ArrayFilterRuntime => {
    const { entityTable, filterColumn, mediaTable, optionsTable, splitValues, searchable } = spec;

    return {
        searchable,
        personal: optionsTable !== undefined,

        getCondition: (values, match = "any") => buildArrayValuesCondition(spec, values, match),

        getOptions: ({ mediaIds, userId, query }) => {
            const table = entityTable ?? optionsTable ?? mediaTable;
            const mediaIdColumn = entityTable?.mediaId ?? optionsTable?.mediaId ?? mediaTable.id;
            const trimmedQuery = query?.trim();

            const optionsQuery = getDbClient()
                .selectDistinct({ name: sql<string>`${filterColumn}` })
                .from(table)
                .where(and(
                    sql`${mediaIdColumn} IN (${mediaIds})`,
                    isNotNull(filterColumn),
                    optionsTable ? eq(optionsTable.userId, userId!) : undefined,
                    trimmedQuery ? sql`INSTR(LOWER(${filterColumn}), LOWER(${trimmedQuery})) > 0` : undefined,
                ))
                .orderBy(asc(filterColumn))
                .$dynamic();

            if (trimmedQuery && !splitValues) {
                optionsQuery.limit(8);
            }

            const rows = optionsQuery.all();
            const normalizedQuery = trimmedQuery?.toLowerCase();

            const names = rows.flatMap(row => splitValues
                ? row.name.split(",").map(name => name.trim())
                : [row.name],
            );

            const matches = [...new Set(names.filter(name => name && (!normalizedQuery || name.toLowerCase().includes(normalizedQuery))))]
                .sort((a, b) => a.localeCompare(b));

            return trimmedQuery ? matches.slice(0, 8) : matches;
        },
    };
};


export const defineMediaFilterDefinitions = <const TDef extends Pick<MediaDefinition, "filters" | "identity">>(
    definition: TDef,
    { mediaTable, listTable, genreTable }: Pick<BaseMediaTables, "mediaTable" | "listTable" | "tagTable" | "genreTable">,
    metadata: Readonly<Record<NoInfer<Extract<keyof TDef["filters"]["metadata"], string>>, MediaFilterSource>>,
): MediaFilterDefinitions => {
    const releaseDateColumn = listTable.customReleaseDate
        ? sql`CASE WHEN ${listTable.id} IS NOT NULL THEN ${listTable.customReleaseDate} ELSE ${mediaTable.releaseDate} END`
        : mediaTable.releaseDate;
    const releaseYear = sql`CAST(STRFTIME('%Y', ${releaseDateColumn}) AS INTEGER)`;
    const searchableSet = new Set(definition.filters.searchableMetadata ?? []);

    const common: Record<keyof MediaCommonFilters, CommonFilterDefinition> = {
        search: {
            isActive: args => Boolean(args.search?.trim()),
            getCondition: args => getMediaNameSearchCondition(mediaTable, args.search!, listTable.customTitle),
        },
        status: {
            personal: true,
            isActive: args => Boolean(args.status?.length),
            getCondition: args => inArray(listTable.status, args.status!),
        },
        favorite: {
            personal: true,
            isActive: args => args.favorite !== undefined,
            // Titles not in current user list count as not favorites (e.g. in collections)
            getCondition: args => sql`COALESCE(${listTable.favorite}, 0) = ${Number(args.favorite)}`,
        },
        rated: {
            personal: true,
            isActive: args => args.rated !== undefined,
            getCondition: args => args.rated
                ? sql`${listTable.rating} IS NOT NULL`
                : sql`${listTable.rating} IS NULL`,
        },
        comment: {
            personal: true,
            isActive: args => args.comment !== undefined,
            getCondition: args => args.comment
                ? sql`LENGTH(TRIM(COALESCE(${listTable.comment}, ''))) > 0`
                : sql`LENGTH(TRIM(COALESCE(${listTable.comment}, ''))) = 0`,
        },
        addedBefore: {
            personal: true,
            isActive: args => args.addedBefore !== undefined,
            getCondition: args => sql`JULIANDAY(${listTable.addedAt}) < JULIANDAY(${computeRelativeMonthCutoff(args.now, args.addedBefore!.monthsAgo)})`,
        },
        addedWithin: {
            personal: true,
            isActive: args => args.addedWithin !== undefined,
            getCondition: args => sql`JULIANDAY(${listTable.addedAt}) >= JULIANDAY(${computeRelativeMonthCutoff(args.now, args.addedWithin!.monthsAgo)})`,
        },
        updatedBefore: {
            personal: true,
            isActive: args => args.updatedBefore !== undefined,
            getCondition: args => sql`JULIANDAY(${listTable.lastUpdated}) < JULIANDAY(${computeRelativeMonthCutoff(args.now, args.updatedBefore!.monthsAgo)})`,
        },
        minRating: {
            personal: true,
            isActive: args => args.minRating !== undefined,
            getCondition: args => gte(listTable.rating, args.minRating!),
        },
        maxRating: {
            personal: true,
            isActive: args => args.maxRating !== undefined,
            getCondition: args => lte(listTable.rating, args.maxRating!),
        },
        minReleaseYear: {
            isActive: args => args.minReleaseYear !== undefined,
            getCondition: args => sql`${releaseYear} >= ${args.minReleaseYear}`,
        },
        maxReleaseYear: {
            isActive: args => args.maxReleaseYear !== undefined,
            getCondition: args => sql`${releaseYear} <= ${args.maxReleaseYear}`,
        },
        activity: {
            personal: true,
            isActive: args => isActivityFilterActive(args.activity),
            getCondition: args => getMediaActivityFilterCondition(definition.identity.mediaType, listTable, args.userId!, args.activity!),
        },
    };

    const genres = createArrayFilter({
        mediaTable,
        entityTable: genreTable,
        filterColumn: genreTable.name,
    });

    const metadataDefs = Object.fromEntries(Object.keys(definition.filters.metadata).map(argName => [
        argName,
        createArrayFilter({
            ...metadata[argName as Extract<keyof TDef["filters"]["metadata"], string>],
            mediaTable,
            searchable: searchableSet.has(argName),
        }),
    ])) as Partial<Record<MediaMetadataFilterKey, ArrayFilterRuntime>>;

    return { common, genres, metadata: metadataDefs };
};


export const getMediaCommonFilterConditions = (
    definition: AnyMediaPersistenceDefinition,
    filters: MediaCommonFilters,
    userId?: number,
    now = new Date(),
) => {
    const args: MediaFilterArgs = { ...filters, userId, now };
    const conditions: SQL[] = [];

    for (const filter of Object.values(definition.filters.common)) {
        if (!filter.isActive(args)) continue;

        if (filter.personal && userId === undefined) {
            throw rpcErrors.BAD_REQUEST({ message: "Sign in to filter by your own list." });
        }

        conditions.push(filter.getCondition(args));
    }

    return conditions;
};


export const getMediaScopedFilterConditions = (
    definition: AnyMediaPersistenceDefinition,
    filters: ScopedMediaFilterValues = {},
    userId?: number,
) => {
    const conditions: SQL[] = [];

    if (filters.genres?.length) {
        conditions.push(definition.filters.genres.getCondition(filters.genres, filters.match?.genres));
    }

    for (const [key, filter] of Object.entries(definition.filters.metadata)) {
        const values = filters[key as MediaMetadataFilterKey];
        if (!values?.length) continue;

        if (filter.personal && userId === undefined) {
            throw rpcErrors.BAD_REQUEST({ message: "Sign in to filter by your own list." });
        }

        conditions.push(filter.getCondition(values, filters.match?.[key as MediaMetadataFilterKey]));
    }

    if (!filters.tags?.length) {
        return conditions;
    }

    if (userId === undefined) {
        throw rpcErrors.BAD_REQUEST({ message: "Sign in to filter by your own list." });
    }

    const { tagTable, listTable } = definition.tables;
    conditions.push(isNotNull(listTable.userId));
    const tags = [...new Set(filters.tags)];
    const matching = sql`SELECT DISTINCT ${mediaTags.id} FROM ${tagTable}
        INNER JOIN ${mediaTags} ON ${mediaTags.id} = ${tagTable.tagId}
        WHERE ${tagTable.listId} = ${listTable.id}
            AND ${mediaTags.userId} = ${userId}
            AND ${mediaTags.name} IN (${sql.join(tags.map(tag => sql`${tag}`), sql`, `)})`;
    conditions.push(filters.tagsMatch === "all"
        ? sql`(SELECT COUNT(*) FROM (${matching})) = ${tags.length}`
        : sql`EXISTS (${matching})`);

    return conditions;
};


const getMediaMetadataFilterOptions = (
    definition: AnyMediaPersistenceDefinition,
    scope: Omit<MediaFilterOptionsScope, "query">,
) => {
    const options: Partial<Record<MediaMetadataFilterKey, string[]>> = {};

    for (const [key, filter] of Object.entries(definition.filters.metadata)) {
        if (filter.searchable) continue;

        if (!filter.personal || scope.userId !== undefined) {
            options[key as MediaMetadataFilterKey] = filter.getOptions(scope);
        }
    }

    return options;
};


const getEmptyMediaMetadataFilterOptions = (definition: AnyMediaPersistenceDefinition, hasUserId: boolean) => {
    const options: Partial<Record<MediaMetadataFilterKey, string[]>> = {};

    for (const [key, filter] of Object.entries(definition.filters.metadata)) {
        if (!filter.searchable && (!filter.personal || hasUserId)) {
            options[key as MediaMetadataFilterKey] = [];
        }
    }

    return options;
};


export const searchMediaMetadataFilterOptions = (
    definition: AnyMediaPersistenceDefinition,
    scope: Omit<MediaFilterOptionsScope, "query">,
    field: MediaMetadataFilterKey,
    query: string,
) => {
    const filter = definition.filters.metadata[field];

    if (!filter?.searchable) {
        throw rpcErrors.BAD_REQUEST({ message: "This search filter is not available for this media type." });
    }

    if (filter.personal && scope.userId === undefined) {
        throw rpcErrors.BAD_REQUEST({ message: "Sign in to filter by your own list." });
    }

    return filter.getOptions({ ...scope, query });
};


export const collectStaticMediaFilterOptions = (options: {
    userId?: number;
    allUserTags?: boolean;
    includePersonal?: boolean;
    includeActivityYears?: boolean;
    sources: readonly StaticMediaFilterSource[];
}): BrowseFilterOptions => {
    const { userId, sources, allUserTags = false, includePersonal = true, includeActivityYears = false } = options;
    const db = getDbClient();
    const effectiveUserId = includePersonal ? userId : undefined;
    const mediaFilters: NonNullable<BrowseFilterOptions["mediaFilters"]> = {};
    const nonEmptySources: { mediaType: MediaType; mediaIds: SQL }[] = [];

    for (const source of sources) {
        if (source.empty) {
            mediaFilters[source.mediaType] = {
                ...getEmptyMediaMetadataFilterOptions(source.definition, effectiveUserId !== undefined),
                genres: [],
                tags: [],
            };
            continue;
        }

        nonEmptySources.push({ mediaType: source.mediaType, mediaIds: source.mediaIds });
        const { genreTable, listTable, tagTable } = source.definition.tables;

        const genres = db.all<{ name: string }>(sql`
            SELECT DISTINCT ${genreTable.name} AS "name"
            FROM ${genreTable}
            WHERE ${genreTable.mediaId} IN (${source.mediaIds})
            ORDER BY "name" COLLATE NOCASE
        `).map(row => row.name);

        const tags = effectiveUserId === undefined
            ? []
            : (allUserTags
                ? getMediaTagNames(source.mediaType, effectiveUserId)
                : db.all<{ name: string }>(sql`
                    SELECT DISTINCT ${mediaTags.name} AS "name"
                    FROM ${tagTable}
                    INNER JOIN ${mediaTags} ON ${mediaTags.id} = ${tagTable.tagId}
                    INNER JOIN ${listTable} ON ${listTable.id} = ${tagTable.listId}
                    WHERE ${listTable.userId} = ${effectiveUserId}
                        AND ${listTable.mediaId} IN (${source.mediaIds})
                    ORDER BY "name" COLLATE NOCASE
                `)
            ).map(row => row.name);

        mediaFilters[source.mediaType] = {
            ...getMediaMetadataFilterOptions(source.definition, {
                userId: effectiveUserId,
                mediaIds: source.mediaIds,
            }),
            genres,
            tags,
        };
    }

    return {
        mediaFilters,
        mediaTypes: sources.map(source => source.mediaType),
        ...(includeActivityYears && {
            activityYears: effectiveUserId !== undefined ? getAvailableActivityYears(effectiveUserId, nonEmptySources) : [],
        }),
    };
};
