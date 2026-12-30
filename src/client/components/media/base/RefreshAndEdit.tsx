import {MediaType} from "@/shared/utils/enums";
import {Pencil, RefreshCw} from "lucide-react";
import {useAuth} from "@/client/hooks/use-auth";
import {useNow} from "@/client/hooks/use-dates";
import {Link, useRouter} from "@tanstack/react-router";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";
import {buttonVariants} from "@/client/components/ui/button";
import {RelativeTime} from "@/client/components/general/RelativeTime";
import {LoadingButton} from "@/client/components/general/LoadingButton";
import {useRefreshMediaMutation} from "@/client/rpc/mutations/media.mutations";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";


interface RefreshAndEditProps {
    mediaId: number;
    isManual?: boolean;
    mediaType: MediaType;
    lastUpdate: string | null;
}


export const RefreshAndEdit = ({ mediaType, mediaId, lastUpdate, isManual = false }: RefreshAndEditProps) => {
    const router = useRouter();
    const { currentUser } = useAuth();
    const refreshMutation = useRefreshMediaMutation();

    const managerOnlyRefresh = getMediaDefinition(mediaType).refresh?.managerOnly ?? false;
    const lastUpdateDate = lastUpdate ? dateFromUTCInput(lastUpdate) : null;

    const isManagerOrAbove = currentUser?.capabilities.editCatalog ?? false;
    const nextRefreshAt = lastUpdateDate && !isNaN(lastUpdateDate.getTime())
        ? lastUpdateDate.getTime() + 24 * 60 * 60 * 1000
        : null;

    const canRefreshThisType = !isManual && (isManagerOrAbove || !managerOnlyRefresh);
    const now = useNow(10_000, canRefreshThisType && !isManagerOrAbove ? nextRefreshAt : null);

    if (!isManagerOrAbove && managerOnlyRefresh) return null;

    // Cooldown only applies to users below MANAGER
    const isRefreshCooldown = !isManagerOrAbove && !!nextRefreshAt && now < nextRefreshAt;

    // Check availability of refresh
    const refreshDisabled = !currentUser || isRefreshCooldown;

    const handleRefresh = () => {
        refreshMutation.mutate({ mediaId, mediaType }, {
            onSuccess: () => void router.invalidate(),
        });
    };

    return (
        <div className="flex items-center justify-center gap-4 rounded-lg border p-1 shadow-sm max-sm:gap-2">
            {canRefreshThisType &&
                <LoadingButton
                    size="sm"
                    variant="hover"
                    onClick={handleRefresh}
                    disabled={refreshDisabled}
                    isLoading={refreshMutation.isPending}
                    icon={<RefreshCw data-icon="inline-start"/>}
                >
                    Refresh
                </LoadingButton>
            }

            {canRefreshThisType && isManagerOrAbove &&
                <div className="h-6 border-l border border-muted-foreground/50"/>
            }

            {isManagerOrAbove &&
                <Link
                    params={{ mediaType, mediaId }}
                    to="/details/edit/$mediaType/$mediaId"
                    className={buttonVariants({ size: "sm", variant: "hover" })}
                >
                    <Pencil className="size-3.5"/> Edit
                </Link>
            }

            {(canRefreshThisType || isManagerOrAbove) &&
                <div className="h-6 border-l border border-muted-foreground/50"/>
            }

            <RelativeTime
                prefix="Updated "
                date={lastUpdate}
                className="px-3 text-xs text-muted-foreground"
            />
        </div>
    );
};
