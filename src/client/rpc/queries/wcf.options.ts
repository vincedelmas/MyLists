import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const whichCameFirstOptions = queryOptions({
    queryKey: ["which-came-first"],
    queryFn: () => rpc.miniGames.whichCameFirst.getGame(),
});
