import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";
import {yearRecapRelease} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {YEAR_RECAP_FIRST_YEAR, type YearRecapReleaseMode} from "@/shared/types/year-recap.types";


export const updateReleaseMode = (year: number, mode: YearRecapReleaseMode) => {
    const currentYear = new Date().getUTCFullYear();
    if (year < YEAR_RECAP_FIRST_YEAR || year > currentYear) {
        throw rpcErrors.BAD_REQUEST({ message: "This recap year cannot be configured" });
    }

    getDbClient()
        .insert(yearRecapRelease)
        .values({
            year,
            mode,
            updatedAt: new Date().toISOString(),
        })
        .onConflictDoUpdate({
            target: yearRecapRelease.year,
            set: {
                mode,
                updatedAt: new Date().toISOString(),
            },
        })
        .run();

    return yearRecapReads.getReleaseStatus(year);
};
