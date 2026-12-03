import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {adminBookCurationSearchSchema} from "@/lib/schemas/admin.schema";
import {formatNumber, formatPercent} from "@/lib/utils/formatting/number";
import {DashboardShell} from "@/lib/client/components/admin/DashboardShell";
import {BookCheck, CheckCircle2, FileText, Image, Tag} from "lucide-react";
import {CompactStatsGrid} from "@/lib/client/components/media-stats/CompactStatsGrid";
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
    const { totalBooks, booksWithCovers, booksWithGenres, booksWithSynopsis, reviewedBooks } = data.catalogHealth;
    const coverage = (value: number) => (totalBooks > 0 ? formatPercent((value / totalBooks) * 100) : "0%");

    return (
        <DashboardShell>
            <PageHeader
                title="Book curation"
                eyebrowIcon={BookCheck}
                eyebrow="Administration"
                asideLabel="Catalog books"
                asideValue={formatNumber(totalBooks)}
                description="Review AI-staged book merges, author merges, missing covers, and direct metadata edits."
            />
            <section className="my-5 rounded-xl border p-5 shadow-xs sm:p-6" aria-label="Book catalog health">
                <CompactStatsGrid
                    columns={4}
                    items={[
                        {
                            label: "Covers",
                            icon: <Image className="size-4"/>,
                            value: formatNumber(booksWithCovers),
                            note: `${coverage(booksWithCovers)} · ${formatNumber(totalBooks - booksWithCovers)} missing`,
                        },
                        {
                            label: "Genres",
                            icon: <Tag className="size-4"/>,
                            value: formatNumber(booksWithGenres),
                            note: `${coverage(booksWithGenres)} · ${formatNumber(totalBooks - booksWithGenres)} missing`,
                        },
                        {
                            label: "Synopses",
                            icon: <FileText className="size-4"/>,
                            value: formatNumber(booksWithSynopsis),
                            note: `${coverage(booksWithSynopsis)} · ${formatNumber(totalBooks - booksWithSynopsis)} missing`,
                        },
                        {
                            label: "Metadata reviewed",
                            icon: <CheckCircle2 className="size-4"/>,
                            value: formatNumber(reviewedBooks),
                            note: `${coverage(reviewedBooks)} · genres & synopsis pass`,
                        },
                    ]}
                />
            </section>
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
