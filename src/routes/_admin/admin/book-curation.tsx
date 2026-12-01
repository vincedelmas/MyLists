import {BookCheck} from "lucide-react";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/lib/utils/formatting/number";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {adminBookCurationSearchSchema} from "@/lib/schemas/admin.schema";
import {DashboardShell} from "@/lib/client/components/admin/DashboardShell";
import {adminBookCurationOptions} from "@/lib/client/react-query/query-options/admin.options";
import {BookCurationDirectory} from "@/lib/client/components/admin/book-curation/BookCurationDirectory";


export const Route = createFileRoute("/_admin/admin/book-curation")({
    validateSearch: adminBookCurationSearchSchema,
    loaderDeps: ({ search }) => ({ search }),
    context: ({ deps: { search } }) => ({
        bookCurationQueryOptions: adminBookCurationOptions(search),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.bookCurationQueryOptions, staleTime: "static" });
    },
    component: BookCurationPage,
});


function BookCurationPage() {
    const filters = Route.useSearch();
    const { bookCurationQueryOptions } = Route.useRouteContext();
    const curationQuery = useSuspenseQuery(bookCurationQueryOptions);

    const { data } = curationQuery;

    const asideLabels = {
        covers: "Pending covers",
        "book-merges": "Pending book merges",
        "author-merges": "Pending author merges",
        catalog: filters.search ? "Matching books" : "Catalog books",
    };

    return (
        <DashboardShell>
            <PageHeader
                title="Book curation"
                eyebrowIcon={BookCheck}
                eyebrow="Administration"
                asideLabel={asideLabels[data.kind]}
                asideValue={formatNumber(data.total)}
                description="Review AI-staged book merges, author merges, and missing covers."
            />
            <BookCurationDirectory
                data={data}
                filters={filters}
                onRefresh={curationQuery.refetch}
                isRefreshError={curationQuery.isError}
                isRefreshing={curationQuery.isFetching}
            />
        </DashboardShell>
    );
}
