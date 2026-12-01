import {capitalize} from "@/lib/utils/formatting/text";
import {useSuspenseQuery} from "@tanstack/react-query";
import {Badge} from "@/lib/client/components/ui/badge";
import {formatNumber} from "@/lib/utils/formatting/number";
import {createFileRoute, Link} from "@tanstack/react-router";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {RecentUsers} from "@/lib/client/components/admin/RecentUsers";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {ProfileIcon} from "@/lib/client/components/general/ProfileIcon";
import {ChartCard} from "@/lib/client/components/media-stats/ChartCard";
import {DataBarChart} from "@/lib/client/components/charts/DataBarChart";
import {DashboardShell} from "@/lib/client/components/admin/DashboardShell";
import {CompactStatsGrid} from "@/lib/client/components/media-stats/CompactStatsGrid";
import {Tabs, TabsContent, TabsList, TabsTrigger} from "@/lib/client/components/ui/tabs";
import {CalendarRange, Plug, Smile, Star, UserCheck, UserPlus, Users} from "lucide-react";
import {YearRecapReleaseCard} from "@/lib/client/components/admin/year-recaps/YearRecapReleaseCard";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {adminOverviewOptions, adminYearRecapReleasesOptions} from "@/lib/client/react-query/query-options/admin.options";


export const Route = createFileRoute("/_admin/admin/overview")({
    context: () => ({
        overviewQueryOptions: adminOverviewOptions,
        yearRecapReleasesQueryOptions: adminYearRecapReleasesOptions,
    }),
    loader: async ({ context }) => {
        await Promise.all([
            context.queryClient.query({ ...context.overviewQueryOptions, staleTime: "static" }),
            context.queryClient.query({ ...context.yearRecapReleasesQueryOptions, staleTime: "static" }),
        ]);
    },
    component: OverviewPage,
});


function OverviewPage() {
    const { overviewQueryOptions, yearRecapReleasesQueryOptions } = Route.useRouteContext();

    const apiData = useSuspenseQuery(overviewQueryOptions).data;
    const releases = useSuspenseQuery(yearRecapReleasesQueryOptions).data;
    const availableRecapsCount = releases.filter(release => release.isAvailable).length;

    return (
        <DashboardShell>
            <PageHeader
                eyebrowIcon={Users}
                title="Users overview"
                eyebrow="Administration"
                description="Registration, activity, MCP connections, and annual recap releases across MyLists."
            />

            <Tabs defaultValue="overview" className="mt-6">
                <TabsList>
                    <TabsTrigger value="overview">
                        <Users/>
                        Overview
                    </TabsTrigger>
                    <TabsTrigger value="mcp">
                        <Plug/>
                        MCP connected{" "}
                        <Badge variant="secondary" className="h-4 rounded px-1.5 text-[10px]">
                            {formatNumber(apiData.mcpConnectedUsers.count)}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="year-recaps">
                        <CalendarRange/>
                        Year recaps{" "}
                        <Badge variant="secondary" className="h-4 rounded px-1.5 text-[10px]">
                            {formatNumber(availableRecapsCount)}/{formatNumber(releases.length)}
                        </Badge>
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="mt-6">
                    <section className="mb-6 rounded-xl border p-5 shadow-xs sm:p-6" aria-label="User statistics">
                        <CompactStatsGrid
                            columns={4}
                            items={[
                                {
                                    label: "Total users",
                                    icon: <Users className="size-4"/>,
                                    value: formatNumber(apiData.totalUsers.count),
                                },
                                {
                                    label: "New users this month",
                                    icon: <UserPlus className="size-4"/>,
                                    value: formatNumber(apiData.newUsers.count),
                                    note: `${formatNumber(apiData.newUsers.comparedToLastMonth, { signDisplay: "exceptZero" })} compared to last month`,
                                },
                                {
                                    label: "Active users this month",
                                    icon: <UserCheck className="size-4"/>,
                                    value: formatNumber(apiData.usersSeenThisMonth.count),
                                },
                                {
                                    label: "Score ratings",
                                    icon: <Star className="size-4"/>,
                                    value: formatNumber(apiData.scoreRatingUsers.count),
                                },
                                {
                                    label: "Feeling ratings",
                                    icon: <Smile className="size-4"/>,
                                    value: formatNumber(apiData.feelingRatingUsers.count),
                                },
                                ...apiData.usersPerPrivacy.map(({ privacy, count }) => ({
                                    value: formatNumber(count),
                                    label: `${capitalize(privacy)} profiles`,
                                    icon: <PrivacyIcon type={privacy} className="size-4"/>,
                                })),
                                {
                                    label: "MCP connected users",
                                    icon: <Plug className="size-4"/>,
                                    value: formatNumber(apiData.mcpConnectedUsers.count),
                                },
                            ]}
                        />
                    </section>
                    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
                        <ChartCard
                            height={350}
                            title="User growth"
                            emptyMessage="No registrations to display yet."
                            description="Cumulative registered users by month"
                            hasData={apiData.cumulativeUsersPerMonth.length > 0}
                        >
                            <DataBarChart
                                x="month"
                                y="count"
                                height={350}
                                integerYTicks
                                fill="var(--brand)"
                                tooltipValueFormatter={formatNumber}
                                ariaLabel="Cumulative users per month"
                                data={apiData.cumulativeUsersPerMonth}
                            />
                        </ChartCard>
                        <Card className="min-w-0">
                            <CardHeader>
                                <CardTitle>
                                    Recently active users
                                </CardTitle>
                                <CardDescription>
                                    Accounts ordered by their latest activity
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <RecentUsers
                                    users={apiData.recentUsers}
                                />
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>

                <TabsContent value="mcp" className="mt-6">
                    <Card className="min-w-0">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                MCP connected users
                                <Badge variant="secondary">
                                    {formatNumber(apiData.mcpConnectedUsers.count)}
                                </Badge>
                            </CardTitle>
                            <CardDescription>
                                Accounts that have authorized at least one enabled MCP client
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {apiData.mcpConnectedUsers.items.length === 0 ?
                                <EmptyState
                                    icon={Plug}
                                    className="py-8"
                                    message="No users have an MCP connection yet."
                                />
                                :
                                <ul className="grid max-h-120 gap-3 overflow-y-auto pr-1 scrollbar-thin sm:grid-cols-2 xl:grid-cols-3">
                                    {apiData.mcpConnectedUsers.items.map(user =>
                                        <li key={user.id} className="min-w-0">
                                            <Link
                                                to="/profile/$username"
                                                params={{ username: user.name }}
                                                className="flex min-w-0 items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted
                                                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                <ProfileIcon
                                                    user={user}
                                                    fallbackSize="text-sm"
                                                    className="size-9 shrink-0 border-2"
                                                />
                                                <span className="truncate text-sm font-medium">
                                                    {user.name}
                                                </span>
                                            </Link>
                                        </li>
                                    )}
                                </ul>
                            }
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="year-recaps" className="mt-6">
                    <section className="flex min-w-0 flex-col gap-4" aria-label="Recap releases">
                        <p className="text-sm text-muted-foreground">
                            Manage annual recap availability. Each year opens automatically on December 20 at 00:00 UTC.
                        </p>
                        {releases.length > 0 ?
                            releases.map(release =>
                                <YearRecapReleaseCard
                                    release={release}
                                    key={release.year}
                                />
                            )
                            :
                            <EmptyState
                                className="py-8"
                                icon={CalendarRange}
                                message="No year recaps to configure yet."
                            />
                        }
                    </section>
                </TabsContent>
            </Tabs>
        </DashboardShell>
    );
}
