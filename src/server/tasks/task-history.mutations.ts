import {eq} from "drizzle-orm";
import {taskHistory} from "@/server/database/schema";
import type {TaskResult} from "@/shared/types/tasks.types";
import {getDbClient} from "@/server/database/async-storage";


export const saveTaskToDb = (result: TaskResult) => {
    getDbClient()
        .insert(taskHistory)
        .values({
            logs: result,
            taskId: result.taskId,
            startedAt: result.startedAt,
        })
        .run();
};


export const deleteArchivedTask = (taskId?: string) => {
    const db = getDbClient();

    if (taskId) {
        db.delete(taskHistory).where(eq(taskHistory.taskId, taskId)).run();
    }
    else {
        db.delete(taskHistory).run();
    }
};
