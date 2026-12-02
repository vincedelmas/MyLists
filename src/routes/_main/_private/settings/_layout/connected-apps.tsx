import {clientEnv} from "@/env/client";
import {Copy, Plug, Unplug} from "lucide-react";
import {Badge} from "@/lib/client/components/ui/badge";
import {toast} from "@/lib/client/components/ui/toast";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {Button} from "@/lib/client/components/ui/button";
import {Separator} from "@/lib/client/components/ui/separator";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {connectedAppsOptions} from "@/lib/client/react-query/query-options/auth.options";
import {useDisconnectAppMutation} from "@/lib/client/react-query/query-mutations/auth.mutations";


const endpoint = new URL("/api/mcp", clientEnv.VITE_BASE_URL).href;


export const Route = createFileRoute("/_main/_private/settings/_layout/connected-apps")({
    loader: ({ context }) => {
        return context.queryClient.query({ ...connectedAppsOptions, staleTime: "static" });
    },
    component: ConnectedAppsPage,
});


function ConnectedAppsPage() {
    const mutation = useDisconnectAppMutation();
    const connections = useSuspenseQuery(connectedAppsOptions).data;

    const copyEndpoint = async () => {
        try {
            await navigator.clipboard.writeText(endpoint);
            toast.add({ title: "Connection address copied.", type: "success" });
        }
        catch {
            toast.add({ title: "Select and copy the connection address below.", type: "warning" });
        }
    };

    return (
        <div className="flex w-full max-w-3xl flex-col gap-7">
            <section className="space-y-4">
                <SectionHeader
                    title="Assistant Connection (MCP)"
                    description="Add this connection address in an assistant that supports custom MCP connections, then sign in to MyLists and approve its access."
                />

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3.5 py-2.5">
                    <code className="min-w-0 flex-1 select-all break-all font-mono text-sm text-foreground">
                        {endpoint}
                    </code>
                    <Button size="sm" variant="outline" onClick={copyEndpoint}>
                        <Copy data-icon="inline-start"/>
                        Copy address
                    </Button>
                </div>
            </section>

            <Separator/>

            <section className="space-y-4">
                <SectionHeader
                    title="Authorized Apps"
                    description="Apps you authorize appear here. You can disconnect them at any time."
                    action={
                        <Badge variant="secondary">
                            {connections.length} connected
                        </Badge>
                    }
                />

                {connections.length === 0 ?
                    <div className="rounded-xl border border-dashed py-8">
                        <EmptyState
                            icon={Plug}
                            iconSize={26}
                            message="No apps connected"
                        />
                    </div>
                    :
                    <div className="divide-y rounded-xl border bg-card">
                        {connections.map((connection) => {
                            const canWrite = connection.scopes.includes("mylists:write");

                            return (
                                <div
                                    key={connection.clientId}
                                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-4"
                                >
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-medium text-foreground">
                                                {connection.name || "Unnamed assistant"}
                                            </span>
                                            <Badge variant={canWrite ? "success" : "secondary"}>
                                                {canWrite ? "Read & Write" : "Read only"}
                                            </Badge>
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            {canWrite
                                                ? "Can read and update your lists, and save dynamic lists"
                                                : "Can read your lists"
                                            }
                                        </p>
                                        <p className="break-all font-mono text-[11px] text-muted-foreground/80">
                                            {connection.clientId}
                                        </p>
                                    </div>
                                    <LoadingButton
                                        size="sm"
                                        variant="outline"
                                        disabled={mutation.isPending}
                                        icon={<Unplug data-icon="inline-start"/>}
                                        onClick={() => mutation.mutate(connection.clientId)}
                                        isLoading={mutation.isPending && mutation.variables === connection.clientId}
                                    >
                                        Disconnect
                                    </LoadingButton>
                                </div>
                            );
                        })}
                    </div>
                }
            </section>
        </div>
    );
}
