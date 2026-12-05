import type {Status} from "@/lib/utils/enums";
import {mediaTags} from "@/lib/server/database/schema";
import {FormattedError} from "@/lib/utils/error-classes";
import type {NameObj} from "@/lib/types/media-common.types";
import {getDbClient} from "@/lib/server/database/async-storage";
import type {SQLiteColumn, SQLiteTable} from "drizzle-orm/sqlite-core";
import type {ScopedMediaFilterValues} from "@/lib/schemas/media-filters.schema";
import type {MediaDefinition} from "@/lib/media-definitions/base/media.definition";
import {and, asc, eq, gte, inArray, isNotNull, like, or, type SQL, sql} from "drizzle-orm";
import type {AnyMediaRepositoryDefinition, BaseMediaTables} from "@/lib/media-definitions/base/media.definition.server";
import type {MediaCommonFilters, MediaMetadataFilterKey, MediaMetadataFilters} from "@/lib/media-definitions/definition.registry";


type MediaFilterOptionsScope = { mediaIds: SQL; userId?: number; query?: string };
type MediaFilterSource = Omit<ArrayFilterDefinition, "argName" | "mediaTable">;
type MediaCommonFilterArgs = Omit<MediaCommonFilters, "status"> & { status?: Status[] };
type MediaFilterArgs = MediaCommonFilterArgs & MediaMetadataFilters & { userId?: number };


type FilterDefinition = {
    personal?: boolean;
    searchable?: boolean;
    isActive: (args: MediaFilterArgs) => boolean;
    getCondition: (args: MediaFilterArgs) => SQL;
    getOptions?: (scope: MediaFilterOptionsScope) => NameObj[];
};


type ArrayFilterDefinition = {
    searchable?: boolean;
    splitValues?: boolean;
    filterColumn: SQLiteColumn;
    argName: keyof MediaFilterArgs;
    mediaTable: SQLiteTable & { id: SQLiteColumn };
    entityTable?: SQLiteTable & { mediaId: SQLiteColumn };
    optionsTable?: SQLiteTable & { mediaId: SQLiteColumn; userId: SQLiteColumn };
};


export type MediaFilterDefinitions = {
    common: Partial<Record<keyof MediaCommonFilters, FilterDefinition>>;
    metadata: Partial<Record<MediaMetadataFilterKey, FilterDefinition>>;
};


export const getMediaNameSearchCondition = (mediaTable: BaseMediaTables["mediaTable"], query: string, listTitleColumn?: SQLiteColumn) => {
    const pattern = `%${query}%`;
    const conditions: SQL[] = [like(mediaTable.name, pattern)];

    if (mediaTable.originalName) {
        conditions.push(like(mediaTable.originalName, pattern));
    }

    if (listTitleColumn) {
        conditions.push(like(listTitleColumn, pattern));
    }

    return conditions.length > 1 ? or(...conditions)! : conditions[0];
};


const createArrayFilter = ({ argName, entityTable, filterColumn, mediaTable, optionsTable, splitValues, searchable }: ArrayFilterDefinition): FilterDefinition => {
    return {
        searchable,
        personal: optionsTable !== undefined,

        isActive: (args) => {
            return Array.isArray(args[argName]) && args[argName].length > 0;
        },

        getCondition: (args) => {
            const values = args[argName] as string[];
            if (splitValues) {
                return sql`EXISTS (
                    SELECT 1 FROM JSON_EACH('[' || REPLACE(JSON_QUOTE(${filterColumn}), ',', '","') || ']')
                    WHERE TRIM(value) IN (${sql.join(values.map(value => sql`${value}`), sql`, `)})
                )`;
            }

            if (!entityTable) {
                return inArray(filterColumn, values);
            }

            const subQuery = getDbClient()
                .select({ mediaId: entityTable.mediaId })
                .from(entityTable)
                .where(inArray(filterColumn, values));

            return inArray(mediaTable.id, subQuery);
        },

        getOptions: ({ mediaIds, userId, query }) => {
            const table = entityTable ?? optionsTable ?? mediaTable;
            const mediaIdColumn = entityTable?.mediaId ?? optionsTable?.mediaId ?? mediaTable.id;

            const optionsQuery = getDbClient()
                .selectDistinct({ name: sql<string>`${filterColumn}` })
                .from(table)
                .where(and(
                    sql`${mediaIdColumn} IN (${mediaIds})`, isNotNull(filterColumn),
                    optionsTable ? eq(optionsTable.userId, userId!) : undefined,
                    query ? like(filterColumn, `%${query}%`) : undefined,
                ))
                .orderBy(asc(filterColumn))
                .$dynamic();

            if (query && !splitValues) {
                optionsQuery.limit(8);
            }

            const rows = optionsQuery.all();
            const normalizedQuery = query?.toLowerCase();

            const names = rows.flatMap(row => splitValues
                ? row.name.split(",").map(name => name.trim())
                : [row.name]
            );

            const matches = [...new Set(names.filter(name => name && (!normalizedQuery || name.toLowerCase().includes(normalizedQuery))))]
                .sort((a, b) => a.localeCompare(b));

            return (query ? matches.slice(0, 8) : matches).map(name => ({ name }));
        },
    };
};


export const defineMediaFilterDefinitions = <const TDef extends Pick<MediaDefinition, "filters">>(
    definition: TDef,
    { mediaTable, listTable, tagTable, genreTable }: Pick<BaseMediaTables, "mediaTable" | "listTable" | "tagTable" | "genreTable">,
    metadata: Readonly<Record<NoInfer<Extract<keyof TDef["filters"]["metadata"], string>>, MediaFilterSource>>,
) => {
    const commonFilters = {
        search: {
            isActive: (args) => !!args.search,
            getCondition: (args) => getMediaNameSearchCondition(mediaTable, args.search!, listTable.customTitle),
        },
        status: {
            ...createArrayFilter({
                mediaTable,
                argName: "status",
                filterColumn: listTable.status,
            }),
            personal: true,
        },
        favorite: {
            personal: true,
            isActive: (args) => args.favorite !== undefined,
            // Titles not in current user list count as not favorites (of course, like in collections)
            getCondition: (args) => sql`COALESCE(${listTable.favorite}, 0) = ${Number(args.favorite)}`,
        },
        comment: {
            personal: true,
            getCondition: () => isNotNull(listTable.comment),
            isActive: (args) => args.comment === true,
        },
        minRating: {
            personal: true,
            isActive: (args) => args.minRating !== undefined,
            getCondition: (args) => gte(listTable.rating, args.minRating!),
        },
        tags: {
            personal: true,
            isActive: (args) => !!args.tags?.length,
            getCondition: (args) => inArray(listTable.id, getDbClient()
                .select({ listId: tagTable.listId }).from(tagTable)
                .innerJoin(mediaTags, eq(mediaTags.id, tagTable.tagId))
                .where(and(
                    eq(mediaTags.userId, args.userId!),
                    inArray(mediaTags.name, args.tags!),
                ))),
        },
        genres: createArrayFilter({
            mediaTable,
            argName: "genres",
            entityTable: genreTable,
            filterColumn: genreTable.name,
        }),
    } satisfies Record<keyof MediaCommonFilters, FilterDefinition>;

    return {
        common: Object.fromEntries(Object.keys(definition.filters.common).map(key => [
            key, commonFilters[key as keyof MediaCommonFilters],
        ])) as Record<Extract<keyof TDef["filters"]["common"], string>, FilterDefinition>,

        metadata: Object.fromEntries(Object.keys(definition.filters.metadata).map(argName => [
            argName,
            createArrayFilter({
                ...metadata[argName as Extract<keyof TDef["filters"]["metadata"], string>],
                mediaTable,
                argName: argName as keyof MediaFilterArgs,
            }),
        ])) as Record<Extract<keyof TDef["filters"]["metadata"], string>, FilterDefinition>,
    };
};


const getMediaFilterConditions = (definitions: Readonly<Record<string, FilterDefinition>>, args: MediaFilterArgs) => {
    const conditions: SQL[] = [];

    for (const filter of Object.values(definitions)) {
        if (!filter.isActive(args)) continue;

        if (filter.personal && args.userId === undefined) {
            throw new FormattedError("Sign in to filter by your own list.");
        }

        conditions.push(filter.getCondition(args));
    }

    return conditions;
};


export const getMediaCommonFilterConditions = (definition: AnyMediaRepositoryDefinition, filters: MediaCommonFilterArgs, userId?: number) => {
    return getMediaFilterConditions(definition.filters.common, { ...filters, userId });
};


export const getMediaMetadataFilterConditions = (definition: AnyMediaRepositoryDefinition, filters: MediaMetadataFilters = {}, userId?: number) => {
    return getMediaFilterConditions(definition.filters.metadata, { ...filters, userId });
};


export const getMediaMetadataFilterOptions = (definition: AnyMediaRepositoryDefinition, scope: MediaFilterOptionsScope, fields?: readonly MediaMetadataFilterKey[]) => {
    const options: Partial<Record<MediaMetadataFilterKey, NameObj[]>> = {};

    for (const [key, filter] of Object.entries(definition.filters.metadata)) {
        if (fields ? !fields.includes(key as MediaMetadataFilterKey) : filter.searchable) {
            continue;
        }

        if (filter.getOptions && (!filter.personal || scope.userId !== undefined)) {
            options[key as MediaMetadataFilterKey] = filter.getOptions(scope);
        }
    }

    return options;
};


export const getEmptyMediaMetadataFilterOptions = (definition: AnyMediaRepositoryDefinition, hasUserId: boolean) => {
    const options: Partial<Record<MediaMetadataFilterKey, NameObj[]>> = {};

    for (const [key, filter] of Object.entries(definition.filters.metadata)) {
        if (!filter.searchable && filter.getOptions && (!filter.personal || hasUserId)) {
            options[key as MediaMetadataFilterKey] = [];
        }
    }

    return options;
};


const foldAscii = (value: string) => {
    return value.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}


export const mergeDistinctNamesNocase = (lists: Iterable<readonly NameObj[]>) => {
    const names = new Set<string>();

    for (const list of lists) {
        for (const item of list) {
            names.add(item.name);
        }
    }

    return [...names].sort((a, b) => {
        const af = foldAscii(a);
        const bf = foldAscii(b);
        return af < bf ? -1 : af > bf ? 1 : 0;
    });
};


export const searchMediaMetadataFilterOptions = (
    definition: AnyMediaRepositoryDefinition,
    scope: MediaFilterOptionsScope,
    field: MediaMetadataFilterKey,
    query: string,
) => {
    const filter = definition.filters.metadata[field];

    if (!filter?.searchable || !filter.getOptions) {
        throw new FormattedError("This search filter is not available for this media type.");
    }

    return filter.getOptions({ ...scope, query });
};


export const getMediaScopedFilterConditions = (definition: AnyMediaRepositoryDefinition, filters: ScopedMediaFilterValues = {}, userId?: number) => {
    const conditions = [
        ...getMediaCommonFilterConditions(definition, { genres: filters.genres }, userId),
        ...getMediaMetadataFilterConditions(definition, filters, userId),
    ];

    if (!definition.filters.common.tags || (!filters.tags?.length && !filters.excludeTags?.length)) {
        return conditions;
    }

    if (userId === undefined) {
        throw new FormattedError("Sign in to filter by your own list.");
    }

    const { tagTable, listTable } = definition.tables;
    conditions.push(isNotNull(listTable.userId));

    if (filters.tags?.length) {
        const tags = [...new Set(filters.tags)];
        const matching = sql`SELECT DISTINCT ${mediaTags.id} FROM ${tagTable}
            INNER JOIN ${mediaTags} ON ${mediaTags.id} = ${tagTable.tagId}
            WHERE ${tagTable.listId} = ${listTable.id}
                AND ${mediaTags.name} IN (${sql.join(tags.map(tag => sql`${tag}`), sql`, `)})`;
        conditions.push(filters.tagsMatch === "all"
            ? sql`(SELECT COUNT(*) FROM (${matching})) = ${tags.length}`
            : sql`EXISTS (${matching})`);
    }

    if (filters.excludeTags?.length) {
        conditions.push(sql`NOT EXISTS (SELECT 1 FROM ${tagTable}
            INNER JOIN ${mediaTags} ON ${mediaTags.id} = ${tagTable.tagId}
            WHERE ${tagTable.listId} = ${listTable.id}
                AND ${mediaTags.name} IN (${sql.join(filters.excludeTags.map(tag => sql`${tag}`), sql`, `)}))`);
    }

    return conditions;
};
