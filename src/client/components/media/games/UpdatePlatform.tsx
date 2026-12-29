import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {orpc} from "@/client/rpc/client";
import {GamesPlatformsEnum, MediaType, UpdateType} from "@/shared/utils/enums";
import {MediaSaveFeedback} from "@/client/components/media/base/MediaSaveFeedback";
import {useUpdateUserMediaMutation} from "@/client/rpc/mutations/user-media.mutations";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/client/components/ui/select";


interface UpdatePlatformProps {
    mediaId: number;
    disabled?: boolean;
    platform: GamesPlatformsEnum | null;
    updatePlatform: ReturnType<typeof useUpdateUserMediaMutation>;
}


export const UpdatePlatform = ({ platform, mediaId, updatePlatform, disabled = false }: UpdatePlatformProps) => {
    const [open, setOpen] = useState(false);
    const { data, isLoading } = useQuery(orpc.media.getGamePlatforms.queryOptions({
        input: { mediaType: MediaType.GAMES, mediaId },
        enabled: open,
    }));

    const compatiblePlatforms = data?.map((p) => p.name) ?? [];
    const availablePlatforms = compatiblePlatforms.length > 0 ? compatiblePlatforms : isLoading ? [] : Object.values(GamesPlatformsEnum);

    const selectedPlatformIsMissing = platform && !availablePlatforms.includes(platform);
    const allPlatforms = [DEFAULT_DASH_FALLBACK, ...(selectedPlatformIsMissing ? [platform] : []), ...availablePlatforms];
    const platformItems = [
        ...(isLoading ? [{ label: "Loading...", value: "__loading" }] : []),
        ...allPlatforms.map((platform) => ({ label: platform, value: platform })),
    ];

    const handleSelect = (value: string | null) => {
        if (value === null || disabled) return;
        const valueToSend = value === DEFAULT_DASH_FALLBACK ? null : value as GamesPlatformsEnum;
        updatePlatform.mutate({ payload: { platform: valueToSend, type: UpdateType.PLATFORM } });
    };

    return (
        <div className="flex justify-between items-center">
            <div>Platform</div>
            <MediaSaveFeedback mutation={updatePlatform} field="platform" disabled={disabled}>
                {saveDisabled => (
                    <Select
                        open={open}
                        items={platformItems}
                        onOpenChange={setOpen}
                        disabled={saveDisabled}
                        onValueChange={handleSelect}
                        value={platform?.toString() ?? DEFAULT_DASH_FALLBACK}
                    >
                        <SelectTrigger size="sm" className="w-34">
                            <SelectValue/>
                        </SelectTrigger>
                        <SelectContent className="max-h-73 overflow-y-auto scrollbar-thin">
                            <SelectGroup>
                                {platformItems.map((item) =>
                                    <SelectItem key={item.value} value={item.value} disabled={item.value === "__loading"}>
                                        {item.label}
                                    </SelectItem>
                                )}
                            </SelectGroup>
                        </SelectContent>
                    </Select>
                )}
            </MediaSaveFeedback>
        </div>
    );
};
