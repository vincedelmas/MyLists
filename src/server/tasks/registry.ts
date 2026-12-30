import * as z from "zod";
import {TaskMetadata} from "@/shared/types/tasks.types";
import {curateWCFTask} from "@/server/tasks/definitions/curate-wcf.task";
import {createUserTask} from "@/server/tasks/definitions/create-user.task";
import {maintenanceTask} from "@/server/tasks/definitions/maintenance.task";
import {dbMaintenanceTask} from "@/server/tasks/definitions/db-maintenance.task";
import {lockOldMoviesTask} from "@/server/tasks/definitions/lock-old-movies.task";
import {checkHltbWorksTask} from "@/server/tasks/definitions/check-hltb-works.task";
import {seedAchievementsTask} from "@/server/tasks/definitions/seed-achievements.task";
import {bulkMediaRefreshTask} from "@/server/tasks/definitions/bulk-media-refresh.task";
import {deleteOldImportsTask} from "@/server/tasks/definitions/delete-old-imports.task";
import {computeUsersStatsTask} from "@/server/tasks/definitions/compute-users-stats.task";
import {flushApiMonitoringTask} from "@/server/tasks/definitions/flush-api-monitoring.task";
import {removeAllOrphansMediaTask} from "@/server/tasks/definitions/remove-all-orphans-media.task";
import {calculateAchievementsTask} from "@/server/tasks/definitions/calculate-achievements.task";
import {inactiveAccountDeletionTask} from "@/server/tasks/definitions/inactive-account-deletion.task";
import {precomputePlatformStatsTask} from "@/server/tasks/definitions/precompute-platform-stats.task";
import {deleteNonActivatedUsersTask} from "@/server/tasks/definitions/delete-non-activated-users.task";
import {removeUnusedMediaCoversTask} from "@/server/tasks/definitions/remove-unused-media-covers.task";
import {createMediaNotificationsTask} from "@/server/tasks/definitions/create-media-notifications.task";
import {removeUnusedProfileImagesTask} from "@/server/tasks/definitions/remove-unused-profile-images.task";


export type TaskName = keyof typeof taskRegistry;


export const taskRegistry = {
    [curateWCFTask.name]: curateWCFTask,
    [createUserTask.name]: createUserTask,
    [maintenanceTask.name]: maintenanceTask,
    [lockOldMoviesTask.name]: lockOldMoviesTask,
    [dbMaintenanceTask.name]: dbMaintenanceTask,
    [checkHltbWorksTask.name]: checkHltbWorksTask,
    [bulkMediaRefreshTask.name]: bulkMediaRefreshTask,
    [seedAchievementsTask.name]: seedAchievementsTask,
    [deleteOldImportsTask.name]: deleteOldImportsTask,
    [computeUsersStatsTask.name]: computeUsersStatsTask,
    [flushApiMonitoringTask.name]: flushApiMonitoringTask,
    [calculateAchievementsTask.name]: calculateAchievementsTask,
    [removeAllOrphansMediaTask.name]: removeAllOrphansMediaTask,
    [deleteNonActivatedUsersTask.name]: deleteNonActivatedUsersTask,
    [inactiveAccountDeletionTask.name]: inactiveAccountDeletionTask,
    [removeUnusedMediaCoversTask.name]: removeUnusedMediaCoversTask,
    [precomputePlatformStatsTask.name]: precomputePlatformStatsTask,
    [createMediaNotificationsTask.name]: createMediaNotificationsTask,
    [removeUnusedProfileImagesTask.name]: removeUnusedProfileImagesTask,
};


export const getTask = (name: string) => {
    if (!Object.hasOwn(taskRegistry, name)) return null;
    return taskRegistry[name as TaskName];
};


export const getAllTasksMetadata = (): TaskMetadata[] => {
    return Object.values(taskRegistry).map((task) => ({
        name: task.name,
        description: task.description,
        inputSchema: z.toJSONSchema(task.inputSchema, { io: "input" }) as TaskMetadata["inputSchema"],
    }));
};
