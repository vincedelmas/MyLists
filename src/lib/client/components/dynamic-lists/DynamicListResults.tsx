import {useQueryClient} from "@tanstack/react-query";
import {MediaListResults} from "@/lib/client/components/media/base/MediaListResults";
import type {dynamicListOptions} from "@/lib/client/react-query/query-options/dynamic-lists.options";


type DynamicListItem = Awaited<ReturnType<NonNullable<ReturnType<typeof dynamicListOptions>["queryFn"]>>>["results"]["items"][number];


interface DynamicListResultsProps {
    isOwner: boolean;
    items: DynamicListItem[];
    display: "grid" | "table";
}


export const DynamicListResults = ({ items, display, isOwner }: DynamicListResultsProps) => {
    const queryClient = useQueryClient();

    const handleEdited = async () => {
        await queryClient.invalidateQueries({ queryKey: ["dynamic-lists"] });
    };

    return (
        <MediaListResults
            items={items}
            display={display}
            isCurrent={isOwner}
            isConnected={isOwner}
            onEdited={handleEdited}
        />
    );
};
