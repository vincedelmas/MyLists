import {useState} from "react";
import {Button} from "@/client/components/ui/button";
import {formatBytes} from "@/shared/utils/formatting/number";
import {Spinner} from "@/client/components/ui/spinner";
import {formatDateTime} from "@/shared/utils/formatting/date";
import {orpc} from "@/client/rpc/client";
import type {AdminLogFilesData} from "@/client/rpc/types";
import {skipToken, useQuery, useQueryClient} from "@tanstack/react-query";
import {FileIcon, FileX, RefreshCw, ServerCrash} from "lucide-react";
import {EmptyState} from "@/client/components/general/EmptyState";
import {FilterSelect} from "@/client/components/general/FilterSelect";
import {LoadingButton} from "@/client/components/general/LoadingButton";
import {ToggleGroup, ToggleGroupItem} from "@/client/components/ui/toggle-group";
import {InlineErrorContainer} from "@/client/components/general/InlineErrorContainer";
import {VirtualLogViewer} from "@/client/components/admin/runtime-logs/VirtualLogViewer";
import {formatLogLines, logLevels, type LogLevel} from "@/client/components/admin/runtime-logs/log-formatting";


interface RuntimeLogBrowserProps {
    files: AdminLogFilesData;
    isRefreshingFiles: boolean;
    isFilesRefreshError: boolean;
    onRefreshFiles: () => Promise<unknown>;
}


const defaultLogLevels: LogLevel[] = ["fatal", "error", "warn"];


export function RuntimeLogBrowser({ files, onRefreshFiles, isRefreshingFiles, isFilesRefreshError }: RuntimeLogBrowserProps) {
    const queryClient = useQueryClient();
    const [enabledLevels, setEnabledLevels] = useState<LogLevel[]>(defaultLogLevels);
    const [requestedFileName, setRequestedFileName] = useState<string | undefined>(() => files[0]?.fileName);

    const selectedFile = files.find(file => file.fileName === requestedFileName) ?? files[0];
    const selectedFileName = selectedFile?.fileName;
    const fileQuery = useQuery(orpc.admin.readLogFile.queryOptions({
        input: selectedFile?.canRead && selectedFileName ? { fileName: selectedFileName } : skipToken,
        select: (data) => {
            const entries = formatLogLines(data.lines);
            const levelCounts = new Map<LogLevel, number>();
            for (const entry of entries) {
                levelCounts.set(entry.level, (levelCounts.get(entry.level) ?? 0) + 1);
            }
            return { file: data.file, entries, levelCounts };
        },
    }));

    const entries = fileQuery.data?.entries ?? [];
    const levelCounts = fileQuery.data?.levelCounts;

    const visibleEntries = entries.filter(entry => enabledLevels.includes(entry.level));
    const fileInfo = fileQuery.data?.file ?? selectedFile;

    const refreshLogs = async () => {
        await onRefreshFiles();
        await queryClient.invalidateQueries({ queryKey: orpc.admin.readLogFile.key() });
    };

    return (
        <section className="mt-4 mb-6 flex min-w-0 flex-col gap-4" aria-label="Runtime log browser">
            <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1 sm:max-w-sm">
                    <FilterSelect
                        label="Log file"
                        placeholder="No log files"
                        className="w-full min-w-0"
                        disabled={files.length === 0}
                        value={selectedFileName ?? null}
                        onChange={setRequestedFileName}
                        options={files.map(file => ({ label: file.fileName, value: file.fileName }))}
                    />
                </div>
                <LoadingButton
                    variant="outline"
                    onClick={refreshLogs}
                    icon={<RefreshCw data-icon="inline-start"/>}
                    isLoading={isRefreshingFiles || fileQuery.isFetching}
                >
                    Refresh
                </LoadingButton>
            </div>

            {isFilesRefreshError &&
                <InlineErrorContainer>
                    The log file list could not be refreshed. Showing the last loaded files.
                </InlineErrorContainer>
            }

            <div className="flex flex-wrap items-center justify-between gap-3">
                <ToggleGroup
                    multiple
                    size="sm"
                    variant="brand"
                    value={enabledLevels}
                    className="flex-wrap"
                    aria-label="Log levels"
                    onValueChange={levels => setEnabledLevels(levels as LogLevel[])}
                >
                    {logLevels.map(level =>
                        <ToggleGroupItem
                            key={level}
                            value={level}
                            aria-label={`${level} logs`}
                            className="gap-2 capitalize"
                        >
                            {level}
                            <span className="text-xs tabular-nums text-muted-foreground">
                                {levelCounts?.get(level) ?? 0}
                            </span>
                        </ToggleGroupItem>
                    )}
                </ToggleGroup>

                <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" disabled={enabledLevels.length === 0} onClick={() => setEnabledLevels([])}>
                        Hide all levels
                    </Button>
                    {enabledLevels.length !== logLevels.length &&
                        <Button variant="ghost" size="sm" onClick={() => setEnabledLevels(logLevels)}>
                            Show all levels
                        </Button>
                    }
                </div>
            </div>

            {fileInfo &&
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <p>
                        {formatBytes(fileInfo.sizeBytes)}
                        {" · Updated "}
                        {formatDateTime(fileInfo.modifiedAt, { seconds: true })}
                    </p>
                    {fileQuery.data &&
                        <p className="tabular-nums">
                            {visibleEntries.length} of {entries.length} entries
                        </p>
                    }
                </div>
            }

            {!selectedFileName ?
                <EmptyState
                    className="py-14"
                    icon={ServerCrash}
                    message="No runtime log files found. Refresh to check for new files."
                />
                :
                !selectedFile.canRead ?
                    <InlineErrorContainer>
                        This file exceeds the dashboard size limit. Choose a smaller log file.
                    </InlineErrorContainer>
                    :
                    fileQuery.isLoading ?
                        <div className="flex min-h-80 items-center justify-center gap-2 text-sm text-muted-foreground">
                            <Spinner aria-label="Loading log entries"/>
                            Loading log entries…
                        </div>
                        :
                        fileQuery.isError ?
                            <InlineErrorContainer>
                                {fileQuery.error.message}
                            </InlineErrorContainer>
                            :
                            entries.length === 0 ?
                                <EmptyState
                                    icon={FileIcon}
                                    className="py-14"
                                    message="This log file is empty."
                                />
                                : visibleEntries.length === 0 ?
                                    <EmptyState
                                        icon={FileX}
                                        className="py-14"
                                        message="No log entries match the selected levels. Choose a level or show all levels."
                                    />
                                    :
                                    <VirtualLogViewer
                                        entries={visibleEntries}
                                        scrollKey={`${selectedFileName}:${enabledLevels.join(",")}:${visibleEntries.length}`}
                                    />
            }
        </section>
    );
}
