import {customType} from "drizzle-orm/sqlite-core";
import {CoverType} from "@/shared/types/media-common.types";
import {getImageFilename, getImageUrl} from "@/server/core/images/image-url";


export const customJson = <TData>(name: string, options?: { acceptSerialized?: boolean }) => customType<{ data: TData; driverData: string }>({
    dataType() {
        return "text";
    },
    toDriver(value: TData | string) {
        // Better Auth serializes SQLite JSON before handing it to Drizzle.
        if (options?.acceptSerialized && typeof value === "string") return value;
        return JSON.stringify(value);
    },
    fromDriver(value: string): TData {
        return JSON.parse(value);
    }
})(name);


export const imageUrl = (name: string, coverType: CoverType) => customType<{ data: string; driverData: string }>({
    dataType() {
        return "text";
    },
    toDriver(value: string) {
        return getImageFilename(value);
    },
    fromDriver(value: string) {
        return getImageUrl(coverType, value);
    },
})(name);


/**
 * Converts better-auth's Date objects (for user `createdAt`/`updatedAt`) to UTC strings in SQLite text format
 * (replacing 'T' with space and 'Z' with '000' for 6-digit microseconds) and passes strings through unchanged.
 */
export const dateAsString = (name: string) => customType<{ data: string; driverData: string }>({
    dataType() {
        return "text";
    },
    toDriver(value: string | Date) {
        if (value instanceof Date) {
            return value.toISOString().replace("T", " ").replace("Z", "000");
        }
        return value;
    },
})(name);
