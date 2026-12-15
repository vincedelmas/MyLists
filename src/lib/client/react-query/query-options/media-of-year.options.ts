import {queryOptions} from "@tanstack/react-query";
import {getUserMediaOfYear} from "@/lib/server/functions/media-of-year";


export const userMediaOfYearOptions = (username: string) => queryOptions({
    queryKey: ["media-of-year", username],
    queryFn: () => getUserMediaOfYear({ data: { username } }),
});
