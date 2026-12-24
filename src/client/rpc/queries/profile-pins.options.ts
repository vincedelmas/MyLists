import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export type ProfilePinsData = Awaited<ReturnType<typeof rpc.profile.getPins>>;


export const ownProfilePinsOptions = queryOptions({
    queryKey: ["profile-pins", "own"],
    queryFn: () => rpc.profile.getOwnPins(),
});


export const profilePinsOptions = (username: string) => queryOptions({
    queryKey: ["profile-pins", "profile", username],
    queryFn: () => rpc.profile.getPins({ username }),
});
