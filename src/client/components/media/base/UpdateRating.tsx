import {UpdateType} from "@/shared/utils/enums";
import {RatingSelect} from "@/client/components/media/base/RatingSelect";
import {MediaSaveFeedback} from "@/client/components/media/base/MediaSaveFeedback";
import {useUpdateUserMediaMutation} from "@/client/rpc/mutations/user-media.mutations";

interface RatingComponentProps {
    disabled?: boolean;
    rating: number | null;
    onUpdateMutation: ReturnType<typeof useUpdateUserMediaMutation>;
}

export const UpdateRating = ({ rating, onUpdateMutation, disabled = false }: RatingComponentProps) => (
    <div className="flex items-center justify-between">
        <div>Rating</div>
        <MediaSaveFeedback mutation={onUpdateMutation} field="rating" disabled={disabled}>
            {saveDisabled => (
                <RatingSelect
                    rating={rating}
                    disabled={saveDisabled}
                    className="w-34 rounded-r-md!"
                    onChange={rating => onUpdateMutation.mutate({ payload: { rating, type: UpdateType.RATING } })}
                />
            )}
        </MediaSaveFeedback>
    </div>
);
