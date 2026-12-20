import {mediaTypeApiIdSchema, parseRouteParams} from "@/lib/schemas/common.schema";
import {createFileRoute, redirect} from "@tanstack/react-router";
import {mediaExternalOptions} from "@/lib/client/react-query/query-options";


export const Route = createFileRoute("/_main/_viewer/details/$mediaType/external/$apiId")({
    params: parseRouteParams(mediaTypeApiIdSchema),
    loader: async ({ context: { queryClient }, params: { mediaType, apiId } }) => {
        const { mediaId } = await queryClient.query(mediaExternalOptions(mediaType, apiId));

        throw redirect({
            params: { mediaType, mediaId },
            to: "/details/$mediaType/$mediaId",
        });
    },
});
