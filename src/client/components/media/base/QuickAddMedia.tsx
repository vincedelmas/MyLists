import React from "react";
import {CirclePlus, Plus} from "lucide-react";
import {captureEvent} from "@/client/utils/analytics";
import {MediaType, Status} from "@/shared/utils/enums";
import {useDelayedLoading} from "@/client/hooks/use-delayed-loading";
import {LoadingButton} from "@/client/components/general/LoadingButton";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {Popover, PopoverContent, PopoverTrigger} from "@/client/components/ui/popover";
import {DisabledMediaListNotice} from "@/client/components/media/base/DisabledMediaListNotice";
import {useAddMediaToListMutation} from "@/client/rpc/mutations/user-media.mutations";


interface QuickAddMediaProps {
    rounded?: boolean;
    mediaId: number;
    mediaType: MediaType;
    isMediaTypeActive: boolean;
    onAdded?: () => Promise<void>;
}


export const QuickAddMedia = ({ mediaType, mediaId, isMediaTypeActive, onAdded, rounded = false }: QuickAddMediaProps) => {
    const addToListMutation = useAddMediaToListMutation("quick_add");
    const allStatuses = getMediaDefinition(mediaType).statuses;

    const loading = useDelayedLoading(addToListMutation.isPending);
    const pending = addToListMutation.isPending || loading;

    const addMediaToUser = (status: Status) => {
        addToListMutation.mutate({ mediaType, status, mediaId }, { onSuccess: onAdded });
    };

    return (
        <Popover onOpenChange={open => {
            if (open) captureEvent("media_add_opened", {
                media_type: mediaType, source: "quick_add", is_media_type_active: isMediaTypeActive,
            });
        }}>
            <PopoverTrigger
                render={
                    <LoadingButton
                        size="bare"
                        type="button"
                        variant="ghost"
                        aria-label="Add media to list"
                        isLoading={addToListMutation.isPending}
                        className={rounded
                            ? "transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 " +
                            "[@media(hover:hover)_and_(pointer:fine)]:pointer-events-none " +
                            "group-hover:opacity-100 group-hover:pointer-events-auto " +
                            "group-focus-within:opacity-100 group-focus-within:pointer-events-auto " +
                            "data-popup-open:opacity-100 data-popup-open:pointer-events-auto motion-reduce:transition-none"
                            : "opacity-70 hover:opacity-100"}
                        icon={rounded ? <Plus data-icon="inline-start"/> : <CirclePlus data-icon="inline-start"/>}
                    />
                }
            />
            <PopoverContent
                align="end"
                data-save-feedback={pending && !loading ? "waiting" : undefined}
                className={isMediaTypeActive ? "w-40 p-2 text-sm gap-0" : "w-65 p-3"}
            >
                {isMediaTypeActive ?
                    <>
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground px-3 mb-2">
                            Add to your list
                        </div>
                        {allStatuses.map((status) =>
                            <LoadingButton
                                size="sm"
                                key={status}
                                variant="hover"
                                className="w-full justify-start font-normal"
                                onClick={() => addMediaToUser(status)}
                                disabled={pending && addToListMutation.variables?.status !== status}
                                isLoading={addToListMutation.isPending && addToListMutation.variables?.status === status}
                            >
                                {status}
                            </LoadingButton>
                        )}
                    </>
                    :
                    <DisabledMediaListNotice
                        compact={true}
                        mediaType={mediaType}
                    />
                }
            </PopoverContent>
        </Popover>
    );
};
