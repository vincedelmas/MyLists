import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const userMediaOfYearOptions = (username: string) => queryOptions({
    queryKey: ["media-of-year", username],
    queryFn: () => rpc.stats.getMediaOfYear({ username }),
});
