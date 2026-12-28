import {desc} from "drizzle-orm";
import {taskHistory} from "@/server/database/schema";
import type {TaskResult} from "@/shared/types/tasks.types";
import {getDbClient} from "@/server/database/async-storage";


export const getArchivedTasks = (): TaskResult[] => {
    const rows = getDbClient()
        .select({ logs: taskHistory.logs })
        .from(taskHistory)
        .orderBy(desc(taskHistory.startedAt))
        .all();

    return rows.map((row) => row.logs);
};
