import {History} from "lucide-react";
import {MediaType} from "@/shared/utils/enums";
import {HistoryOptionsType} from "@/client/rpc/types";
import {UserUpdate} from "@/client/components/general/UserUpdate";
import {EmptyState} from "@/client/components/general/EmptyState";
import {useDeleteHistoryUpdatesMutation} from "@/client/rpc/mutations/user-media.mutations";


interface HistoryDetailsProps {
    mediaId: number;
    mediaType: MediaType;
    history: HistoryOptionsType;
}


export const HistoryDetails = ({ history, mediaId, mediaType }: HistoryDetailsProps) => {
    const deleteHistoryMutation = useDeleteHistoryUpdatesMutation(mediaType, mediaId);
    const deletingUpdateId = deleteHistoryMutation.isPending
        ? deleteHistoryMutation.variables.updateIds[0]
        : undefined;

    const handleDelete = (updateId: number) => {
        deleteHistoryMutation.mutate({ updateIds: [updateId] });
    };

    return (
        <>
            {history.length === 0 ?
                <EmptyState
                    icon={History}
                    className="pt-5"
                    message="No history to display."
                />
                :
                history.map(update =>
                    <UserUpdate
                        key={update.id}
                        update={update}
                        canDelete={true}
                        onDelete={handleDelete}
                        mediaIdBeingDeleted={deletingUpdateId}
                        isPending={deleteHistoryMutation.isPending}
                    />
                )}
        </>
    );
};
