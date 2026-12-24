import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const featureVotesOptions = queryOptions({
    queryKey: ["featureVotes"],
    queryFn: () => rpc.featureVotes.getAll(),
});
