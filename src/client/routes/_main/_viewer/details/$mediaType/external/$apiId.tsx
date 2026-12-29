import {orpc} from "@/client/rpc/client";
import {mediaTypeApiIdSchema, parseRouteParams} from "@/shared/schemas/common.schema";
import {createFileRoute, redirect} from "@tanstack/react-router";


export const Route = createFileRoute("/_main/_viewer/details/$mediaType/external/$apiId")({
    params: parseRouteParams(mediaTypeApiIdSchema),
    loader: async ({ context: { queryClient }, params: { mediaType, apiId } }) => {
        const { mediaId } = await queryClient.query(orpc.media.resolveExternal.queryOptions({ input: { mediaType, apiId } }));

        throw redirect({
            params: { mediaType, mediaId },
            to: "/details/$mediaType/$mediaId",
        });
    },
});
