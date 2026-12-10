import {desc, eq} from "drizzle-orm";
import type {TaskResult} from "@/lib/types/tasks.types";
import {taskHistory} from "@/lib/server/database/schema";
import {getDbClient} from "@/lib/server/database/async-storage";


export class TaskHistoryRepository {
    static async saveTaskToDb(result: TaskResult) {
        await getDbClient()
            .insert(taskHistory)
            .values({
                logs: result,
                taskId: result.taskId,
                startedAt: result.startedAt,
            });
    }

    static async getArchivedTasks(): Promise<TaskResult[]> {
        const rows = await getDbClient()
            .select({ logs: taskHistory.logs })
            .from(taskHistory)
            .orderBy(desc(taskHistory.startedAt));

        return rows.map(row => row.logs);
    }

    static async deleteArchivedTask(taskId?: string) {
        const db = getDbClient();

        if (taskId) {
            await db.delete(taskHistory).where(eq(taskHistory.taskId, taskId));
        }
        else {
            await db.delete(taskHistory);
        }
    }
}
