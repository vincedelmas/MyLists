import {desc, eq} from "drizzle-orm";
import {SaveTaskToDb} from "@/lib/types/tasks.types";
import {taskHistory} from "@/lib/server/database/schema";
import {getDbClient} from "@/lib/server/database/async-storage";


export class TaskHistoryRepository {
    static async saveTaskToDb(data: SaveTaskToDb) {
        await getDbClient()
            .insert(taskHistory)
            .values({
                logs: data.logs,
                taskId: data.taskId,
                status: data.status,
                taskName: data.taskName,
                startedAt: data.startedAt,
                finishedAt: data.finishedAt,
                triggeredBy: data.triggeredBy,
                errorMessage: data.errorMessage ?? null,
                userId: "userId" in data ? data.userId : null,
            });
    }

    static async getArchivedTasks() {
        return getDbClient()
            .select()
            .from(taskHistory)
            .orderBy(desc(taskHistory.startedAt));
    }

    static async deleteArchivedTask(taskId: string) {
        await getDbClient()
            .delete(taskHistory)
            .where(eq(taskHistory.taskId, taskId));
    }
}
