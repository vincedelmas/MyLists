import {MAX_IMPORT_ROWS} from "@/lib/utils/constants";
import {IMPORT_MEDIA_TYPES} from "@/lib/utils/imports";
import {ParsedImport, ParsedImportItem} from "@/lib/types/imports.types";
import {autoTvImportItemSchema} from "@/lib/server/domain/media/tv/tv.types";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import {MYLISTS_FORMAT_ERROR, myListsImportEnvelopeSchema} from "@/lib/server/domain/imports/mylists-format";
import {ApiProviderType, ImportItemStatus, type ImportMediaType, Status} from "@/lib/utils/enums";


const validImportMediaTypes = new Set<string>(IMPORT_MEDIA_TYPES);


const legacyStatuses: Record<string, Status> = {
    "Plan to Watch": Status.PLANNED,
    "Plan to Play": Status.PLANNED,
    "Plan to Read": Status.PLANNED,
    Watching: Status.IN_PROGRESS,
    Reading: Status.IN_PROGRESS,
    Playing: Status.IN_PROGRESS,
};


const parseApiProvider = (value: unknown) => {
    if (typeof value !== "string") return null;
    const provider = Object.values(ApiProviderType).find((apiProvider) => apiProvider === value.trim());

    return provider === ApiProviderType.USERS ? null : provider ?? null;
};


const parseImportMediaType = (value: unknown): ImportMediaType | null => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();

    return validImportMediaTypes.has(trimmed) ? trimmed as ImportMediaType : null;
};


const getImportItemSchema = (mediaType: ImportMediaType) => {
    return mediaType === "tv"
        ? autoTvImportItemSchema
        : getServerMediaDefinition(mediaType).listImport.itemSchema;
};


const asTrimmedStringOrNull = (value: unknown) => {
    if (typeof value === "string") return value.trim() || null;
    if (typeof value === "number" && Number.isFinite(value)) return String(value);

    return null;
};


export const parseMyListsJson = (contents: string): ParsedImport => {
    let rawJson: unknown;
    try {
        rawJson = JSON.parse(contents.replace(/^\uFEFF/, ""));
    }
    catch (error) {
        throw new Error(`The JSON file could not be parsed. ${MYLISTS_FORMAT_ERROR}`, { cause: error });
    }

    const envelope = myListsImportEnvelopeSchema.safeParse(rawJson);
    if (!envelope.success) {
        throw new Error(MYLISTS_FORMAT_ERROR);
    }

    const { items: rawItems, source } = envelope.data;

    if (rawItems.length === 0) {
        throw new Error("The JSON file contains no items.");
    }

    if (rawItems.length > MAX_IMPORT_ROWS) {
        throw new Error(`The JSON file contains too many items. Max is ${MAX_IMPORT_ROWS}.`);
    }

    const items = rawItems.map((rawItem, idx): ParsedImportItem => {
        const rowNumber = idx + 1;

        if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
            return {
                rowNumber,
                name: null,
                mediaType: null,
                releaseDate: null,
                externalApiId: null,
                externalApiSource: null,
                payload: { value: rawItem },
                status: ImportItemStatus.FAILED,
                statusReason: "Item must be a JSON object",
            };
        }

        const record = rawItem as Record<string, unknown>;
        const mediaType = parseImportMediaType(record.mediaType);

        if (!mediaType) {
            return {
                rowNumber,
                payload: record,
                mediaType: null,
                status: ImportItemStatus.FAILED,
                name: asTrimmedStringOrNull(record.mediaName),
                releaseDate: asTrimmedStringOrNull(record.releaseDate),
                externalApiId: asTrimmedStringOrNull(record.externalApiId),
                externalApiSource: parseApiProvider(record.externalApiSource),
                statusReason: `mediaType: Unsupported media type. Expected one of: ${[...validImportMediaTypes].join(", ")}`,
            };
        }

        const normalizedStatus = typeof record.status === "string"
            ? legacyStatuses[record.status] ?? record.status
            : record.status;

        const parsedItem = getImportItemSchema(mediaType).safeParse({
            ...record,
            status: normalizedStatus,
        });

        if (!parsedItem.success) {
            return {
                rowNumber,
                mediaType,
                payload: record,
                status: ImportItemStatus.FAILED,
                name: asTrimmedStringOrNull(record.mediaName),
                releaseDate: asTrimmedStringOrNull(record.releaseDate),
                externalApiId: asTrimmedStringOrNull(record.externalApiId),
                externalApiSource: parseApiProvider(record.externalApiSource),
                statusReason: parsedItem.error.issues.map(i => `${i.path.join(".") || "item"}: ${i.message}`).join("; "),
            };
        }

        const {
            mediaName,
            releaseDate,
            externalApiId,
            externalApiSource,
            mediaType: validatedMediaType,
            ...payload
        } = parsedItem.data;

        return {
            rowNumber,
            releaseDate,
            externalApiId,
            name: mediaName,
            externalApiSource,
            statusReason: null,
            mediaType: validatedMediaType,
            status: ImportItemStatus.QUEUED,
            payload: Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined)),
        };
    });

    return {
        items,
        totalCount: items.length,
        source: source?.toLowerCase() ?? "mylists",
        failedCount: items.filter(item => item.status === ImportItemStatus.FAILED).length,
    };
};
