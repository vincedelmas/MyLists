import {logger} from "@/server/core/logger";


const toErrorPayload = (err: unknown) => {
    if (err instanceof Error) return { err };
    return { err: { message: String(err), value: err } };
};


export const installProcessErrorHandlers = () => {
    process.on("unhandledRejection", (reason) => {
        logger.fatal(toErrorPayload(reason), "Unhandled promise rejection");
    });

    process.on("uncaughtException", (err) => {
        logger.fatal({ err }, "Uncaught exception");
        process.exitCode = 1;

        setTimeout(() => {
            process.exit(1);
        }, 250);
    });

    process.on("warning", (warning) => {
        logger.warn({ err: warning }, "Process warning");
    });
};
