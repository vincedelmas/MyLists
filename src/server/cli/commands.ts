import {Command} from "commander";
import {serverEnv} from "@/server/env";
import {logger} from "@/server/core/logger";
import {runTask} from "@/server/tasks/task-runner";
import {runMigrateCommand} from "@/server/cli/migrate-command";
import type {TaskInputProperty} from "@/shared/types/tasks.types";
import {runImportDrainCommand} from "@/server/cli/import-drain-command";
import {getAllTasksMetadata, getTask} from "@/server/tasks/registry";
import {installProcessErrorHandlers} from "@/server/core/process-errors";


installProcessErrorHandlers();


const program = new Command()
    .name("mylists-cli")
    .description("CLI for MyLists")
    .version("1.0.0");


for (const meta of getAllTasksMetadata()) {
    const cmd = program.command(meta.name).description(meta.description);
    const required = new Set(meta.inputSchema.required ?? []);
    const takenShortFlags = new Set(["j", "h", "v"]);

    for (const [key, prop] of Object.entries(meta.inputSchema.properties)) {
        const flag = buildOptionFlag(key, prop, takenShortFlags);
        const description = buildOptionDescription(key, prop);

        if (required.has(key)) cmd.requiredOption(flag, description);
        else cmd.option(flag, description);
    }

    cmd.action(async (options: Record<string, unknown>) => {
        try {
            const task = getTask(meta.name)!;
            const rawInput = coerceCliOptions(options, meta.inputSchema.properties);
            const input = task.inputSchema.parse(rawInput);

            logger.info({ taskName: task.name, input }, "Running CLI task");

            await runTask({
                input: input as any,
                taskName: task.name,
                triggeredBy: "cron/cli",
            });

            process.exit(0);
        }
        catch (error) {
            logger.error({ err: error }, "Failed to run CLI task");
            process.exit(1);
        }
    });
}


program.command("migrate")
    .description("Apply pending SQLite database migrations")
    .action(() => {
        try {
            runMigrateCommand(serverEnv.DATABASE_URL);
            console.log("Database migrations applied.");
            process.exit(0);
        }
        catch (error) {
            logger.error({ err: error }, "Failed to run database migrations");
            process.exit(1);
        }
    });


program.command("import-drain")
    .description("Drain queued import jobs sequentially")
    .action(async () => {
        try {
            await runImportDrainCommand(serverEnv.DATABASE_URL);
            process.exit(0);
        }
        catch (error) {
            logger.error({ err: error }, "Failed to drain imports");
            process.exit(1);
        }
    });


if (process.argv.slice(2).length) {
    await program.parseAsync(process.argv);
}
else {
    program.outputHelp();
}


function buildOptionFlag(key: string, prop: TaskInputProperty, takenShortFlags: Set<string>) {
    const kebab = key.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
    const first = key[0].toLowerCase();
    const base = takenShortFlags.has(first) ? `--${kebab}` : (takenShortFlags.add(first), `-${first}, --${kebab}`);

    if (prop.type === "boolean") return base;
    return prop.type === "array" ? `${base} <values...>` : `${base} <value>`;
}


function buildOptionDescription(key: string, prop: TaskInputProperty) {
    const itemProp = prop.type === "array" && !Array.isArray(prop.items) ? prop.items : undefined;
    const choices = prop.enum ?? itemProp?.enum;

    let desc = prop.description ?? `The ${key} parameter`;
    if (choices?.length) desc += ` (choices: ${choices.join(", ")})`;
    if (prop.default !== undefined) {
        const formatted = Array.isArray(prop.default) ? prop.default.join(", ") : String(prop.default);
        desc += ` (default: ${formatted})`;
    }

    return desc;
}


function coerceCliOptions(options: Record<string, unknown>, properties: Record<string, TaskInputProperty>) {
    const result: Record<string, unknown> = {};

    for (const [key, prop] of Object.entries(properties)) {
        const value = options[key];
        if (value === undefined) continue;

        if (prop.type === "number" || prop.type === "integer") {
            result[key] = Number(value);
        }
        else if (prop.type === "array") {
            const arr = Array.isArray(value) ? value : [value];
            const itemType = !Array.isArray(prop.items) ? prop.items?.type : undefined;
            result[key] = itemType === "number" || itemType === "integer" ? arr.map(Number) : arr;
        }
        else {
            result[key] = value;
        }
    }

    return result;
}
