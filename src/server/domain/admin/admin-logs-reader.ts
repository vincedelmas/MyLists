import path from "node:path";
import {readdir, readFile, stat} from "node:fs/promises";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {loggingConfig as config} from "@/server/core/logger";


const parseLogLine = (rawLine: string, lineNumber: number) => {
    try {
        return { lineNumber, kind: "json", record: JSON.parse(rawLine) };
    }
    catch {
        // Incomplete final line can be plain text
    }
    return { lineNumber, kind: "text", text: rawLine };
};


export const listAdminLogFiles = async () => {
    let entries;

    try {
        entries = await readdir(config.directory, { withFileTypes: true });
    }
    catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            return [];
        }
        throw error;
    }

    const candidates = entries.filter((entry) => {
        return (entry.isFile() && entry.name.startsWith(config.filePrefix));
    });

    const files = await Promise.all(candidates.map(async (entry) => {
        const filePath = path.join(config.directory, entry.name);

        try {
            const metadata = await stat(filePath);
            return {
                fileName: entry.name,
                sizeBytes: metadata.size,
                modifiedAt: metadata.mtime.toISOString(),
                canRead: metadata.size <= config.maxFileBytes,
            };
        }
        catch (error) {
            // File may have been rotated between readdir() and stat()
            if (error instanceof Error && "code" in error && error.code === "ENOENT") {
                return null;
            }

            throw error;
        }
    }));

    return files
        .filter((file) => file !== null)
        .sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
};


export const readAdminLogFile = async (fileName: string) => {
    const availableFiles = await listAdminLogFiles();

    const selectedFile = availableFiles.find((file) => file.fileName === fileName);
    if (!selectedFile) {
        throw rpcErrors.NOT_FOUND({ message: "Log file not found" });
    }

    const maxMb = Math.ceil(config.maxFileBytes / (1024 * 1024));
    if (!selectedFile.canRead) {
        throw rpcErrors.BAD_REQUEST({ message: `Log file exceeds the ${maxMb}MB dashboard limit` });
    }

    const filePath = path.join(config.directory, selectedFile.fileName);
    const buffer = await readFile(filePath);

    if (buffer.byteLength > config.maxFileBytes) {
        // Active file may have grown since stat() called
        throw rpcErrors.BAD_REQUEST({ message: `Log file exceeds the ${maxMb}MB dashboard limit` });
    }

    const text = buffer.toString("utf8");

    const lines = text
        .split(/\r?\n/)
        .flatMap((rawLine, index) => {
            if (rawLine.length === 0) return [];
            return [parseLogLine(rawLine, index + 1)];
        });

    return {
        lines,
        file: {
            ...selectedFile,
            sizeBytes: buffer.byteLength,
        },
    };
};
