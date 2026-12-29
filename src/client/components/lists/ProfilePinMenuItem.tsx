import {Pin} from "lucide-react";
import {useIsMutating, useQuery} from "@tanstack/react-query";
import {Spinner} from "@/client/components/ui/spinner";
import {useDelayedLoading} from "@/client/hooks/use-delayed-loading";
import {DropdownMenuItem} from "@/client/components/ui/dropdown-menu";
import {MAX_PROFILE_PINS, type ProfilePinItem} from "@/shared/schemas/media-lists.schema";
import {orpc} from "@/client/rpc/client";
import {useSetProfilePinMutation} from "@/client/rpc/mutations/profile-pins.mutations";


interface ProfilePinMenuItemProps {
    item: ProfilePinItem & { title: string };
}


export const ProfilePinMenuItem = ({ item }: ProfilePinMenuItemProps) => {
    const mutation = useSetProfilePinMutation();
    const pins = useQuery(orpc.profile.getOwnPins.queryOptions());
    const loading = useDelayedLoading(pins.isFetching || mutation.isPending);
    const pending = useIsMutating({ mutationKey: orpc.profile.setPin.mutationKey() }) > 0;
    const pinned = pins.data?.some(pin => pin.kind === item.kind && pin.id === item.id) ?? false;

    const label = pinned ? "Unpin from profile" : "Pin to profile";
    const full = !pinned && (pins.data?.length ?? 0) >= MAX_PROFILE_PINS;

    return (
        <DropdownMenuItem
            closeOnClick={false}
            aria-busy={pins.isFetching || mutation.isPending || loading}
            disabled={!pins.data || pins.isFetching || pending || loading || full}
            onClick={() => mutation.mutate({ kind: item.kind, id: item.id, pinned: !pinned })}
            title={full
                ? `All ${MAX_PROFILE_PINS} profile pins are used. Unpin a list or collection to make room.`
                : label
            }
        >
            {loading
                ? <Spinner aria-label="Loading profile pins"/>
                : <Pin className={pinned ? "fill-current" : undefined}/>
            }
            <span>{label}</span>
        </DropdownMenuItem>
    );
};
