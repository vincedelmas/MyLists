import {logger} from "@/lib/server/core/logger";
import {AsyncLocalStorage} from "node:async_hooks";
import {TaskName} from "@/lib/server/tasks/registry";
import {TaskLog, TaskResult, TaskStatus, TaskStep, TaskTrigger} from "@/lib/types/tasks.types";


export type StepFn<T = void> = () => Promise<T>;


export interface TaskContext {
    taskId: string;
    taskName: TaskName;
    triggeredBy: TaskTrigger;
    increment: (key: string, by?: number) => void;
    metric: (key: string, value: number | string) => void;
    warn: (message: string, data?: Record<string, unknown>) => void;
    info: (message: string, data?: Record<string, unknown>) => void;
    step: <T>(name: string, fn: StepFn<T>) => Promise<T | undefined>;
    error: (message: string, data?: Record<string, unknown>) => void;
}


type TaskContextOptions = {
    taskId: string;
    taskName: TaskName;
    triggeredBy: TaskTrigger;
};


export const createTaskContext = ({ taskId, taskName, triggeredBy }: TaskContextOptions) => {
    const startedAtMs = Date.now();
    const startedAt = new Date().toISOString();
    const taskLogger = logger.child({ taskId, taskName });

    const logs: TaskLog[] = [];
    const steps: TaskStep[] = [];
    const stepsWithErrors = new WeakSet<TaskStep>();
    const stepStorage = new AsyncLocalStorage<TaskStep>();
    const metrics: Record<string, number | string> = {};

    const addLog = (level: "info" | "warn" | "error", message: string, data?: Record<string, any>) => {
        const currentStep = stepStorage.getStore();

        if (process.env.NODE_ENV !== "test") {
            taskLogger[level]({ step: currentStep?.name, ...data }, message);
        }

        if (level === "info") return;

        logs.push({
            data,
            level,
            message,
            step: currentStep?.name,
            time: new Date().toISOString(),
        });

        if (level === "error" && currentStep) {
            stepsWithErrors.add(currentStep);
        }
    };

    const ctx: TaskContext = {
        taskId,
        taskName,
        triggeredBy,
        step: async <T>(name: string, fn: StepFn<T>): Promise<T | undefined> => {
            const stepStart = Date.now();
            const stepObj: TaskStep = {
                name,
                metrics: {},
                children: [],
                durationMs: 0,
                finishedAt: "",
                status: "completed",
                startedAt: new Date().toISOString(),
            };

            const parentStep = stepStorage.getStore();
            if (parentStep) {
                parentStep.children ??= [];
                parentStep.children.push(stepObj);
            }
            else {
                steps.push(stepObj);
            }

            return stepStorage.run(stepObj, async () => {
                try {
                    addLog("info", `Starting step: ${name}`);
                    const result = await fn();
                    stepObj.durationMs = Date.now() - stepStart;
                    stepObj.finishedAt = new Date().toISOString();

                    const children = stepObj.children ?? [];
                    const hasFailedChildren = children.some(c => c.status === "failed");
                    const hasPartialChildren = children.some(c => c.status === "partial");

                    if (hasFailedChildren) {
                        stepObj.status = children.every(c => c.status === "failed") ? "failed" : "partial";
                    }
                    else if (stepsWithErrors.has(stepObj) || hasPartialChildren) {
                        stepObj.status = "partial";
                    }

                    addLog("info", `Completed step: ${name}`, { durationMs: stepObj.durationMs, ...stepObj.metrics });
                    return result;
                }
                catch (err) {
                    const errorMessage = err instanceof Error ? err.message : String(err);

                    stepObj.status = "failed";
                    stepObj.error = errorMessage;
                    stepObj.durationMs = Date.now() - stepStart;
                    stepObj.finishedAt = new Date().toISOString();

                    addLog("error", `Step failed: ${name}`, { error: errorMessage, durationMs: stepObj.durationMs });
                    return undefined;
                }
                finally {
                    if (stepObj.children?.length === 0) {
                        delete stepObj.children;
                    }
                }
            });
        },
        metric: (key, value) => {
            metrics[key] = value;
            const currentStep = stepStorage.getStore();
            if (currentStep) currentStep.metrics[key] = value;
        },
        increment: (key, by = 1) => {
            metrics[key] = ((metrics[key] as number) || 0) + by;
            const currentStep = stepStorage.getStore();
            if (currentStep) currentStep.metrics[key] = ((currentStep.metrics[key] as number) || 0) + by;
        },
        info: (message, data) => addLog("info", message, data),
        warn: (message, data) => addLog("warn", message, data),
        error: (message, data) => addLog("error", message, data),
    };

    const finalize = (status: TaskStatus, errorMessage?: string): TaskResult => {
        const finishedAt = new Date().toISOString();
        const durationMs = Date.now() - startedAtMs;

        // Parent step statuses already include failures from their children.
        const allStepsFailed = steps.length > 0 && steps.every(step => step.status === "failed");
        const hasErrors = steps.some(step => step.status !== "completed") || logs.some(log => log.level === "error");

        const actualStatus: TaskStatus = status === "failed" || errorMessage || allStepsFailed
            ? "failed"
            : hasErrors
                ? "partial"
                : status;

        const findFirstError = (stepList: TaskStep[]): string | undefined => {
            for (const s of stepList) {
                if (s.error) return s.error;
                if (s.children) {
                    const childError = findFirstError(s.children);
                    if (childError) return childError;
                }
            }
            return undefined;
        };

        return {
            logs,
            steps,
            taskId,
            metrics,
            taskName,
            startedAt,
            durationMs,
            finishedAt,
            triggeredBy,
            status: actualStatus,
            errorMessage: errorMessage || findFirstError(steps) || logs.find(log => log.level === "error")?.message || null,
        };
    };

    return { ctx, finalize };
};
