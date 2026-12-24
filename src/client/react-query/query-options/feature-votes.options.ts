import {queryOptions} from "@tanstack/react-query";
import {getFeatureVotes} from "@/server/functions/feature-votes";


export const featureVotesOptions = queryOptions({
    queryKey: ["featureVotes"],
    queryFn: () => getFeatureVotes(),
});
