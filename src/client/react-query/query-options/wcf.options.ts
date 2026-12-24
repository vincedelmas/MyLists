import {queryOptions} from "@tanstack/react-query";
import {getWhichCameFirstGame} from "@/server/functions/which-came-first";


export const whichCameFirstOptions = queryOptions({
    queryKey: ["which-came-first"],
    queryFn: () => getWhichCameFirstGame(),
});
