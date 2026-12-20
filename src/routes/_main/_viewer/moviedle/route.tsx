import {useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {MediaType} from "@/lib/utils/enums";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {useDebounce} from "@/lib/client/hooks/use-debounce";
import {createFileRoute, Link} from "@tanstack/react-router";
import {useQuery, useSuspenseQuery} from "@tanstack/react-query";
import {displayContainerError} from "@/lib/client/error-display";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {ProfileIcon} from "@/lib/client/components/general/ProfileIcon";
import {useDelayedLoading} from "@/lib/client/hooks/use-delayed-loading";
import {formatNumber, formatPercent} from "@/lib/utils/formatting/number";
import {Leaderboard} from "@/lib/client/components/leaderboard/Leaderboard";
import {LockedContent} from "@/lib/client/components/general/LockedContent";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {CountdownTimer} from "@/lib/client/components/moviedle/CountdownTimer";
import {CompactStatsGrid} from "@/lib/client/components/media-stats/CompactStatsGrid";
import {useMoviedleGuessMutation} from "@/lib/client/react-query/query-mutations/mediadle.mutations";
import {dailyMediadleOptions, mediadleLeaderboardOptions, mediadleSuggestionsOptions} from "@/lib/client/react-query/query-options";
import {Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxStatus} from "@/lib/client/components/ui/combobox";
import {Award, ChartNoAxesColumnIncreasing, Check, Clapperboard, Clock3, Flame, Gauge, PartyPopper, SearchX, SkipForward, Target, ThumbsDown, Trophy} from "lucide-react";


// Explicit constant for skipped guesses (lol c'est sale)
const SKIP_VAL = "rtehsqqt";


export const Route = createFileRoute("/_main/_viewer/moviedle")({
    context: () => ({
        dailyMediadleQueryOptions: dailyMediadleOptions,
        mediadleLeaderboardQueryOptions: mediadleLeaderboardOptions,
    }),
    loader: ({ context }) => Promise.all([
        context.queryClient.query({ ...context.dailyMediadleQueryOptions, staleTime: "static" }),
        context.queryClient.query({ ...context.mediadleLeaderboardQueryOptions, staleTime: "static" }),
    ]),
    component: MediadlePage,
    head: () => ({ meta: [{ title: "Moviedle - MyLists" }] }),
});


function MediadlePage() {
    const { dailyMediadleQueryOptions, mediadleLeaderboardQueryOptions } = Route.useRouteContext();

    const { currentUser, isAnonymous } = useAuth();
    const [search, setSearch] = useState("");
    const makeGuessMutation = useMoviedleGuessMutation();
    const debouncedSearch = useDebounce(search, 400);
    const [searchOpen, setSearchOpen] = useState(false);
    const saving = useDelayedLoading(makeGuessMutation.isPending);

    const leaderboard = useSuspenseQuery(mediadleLeaderboardQueryOptions).data;
    const { userData, ...mediadleData } = useSuspenseQuery(dailyMediadleQueryOptions).data;
    const { data: suggestions = [], isFetching, error } = useQuery(mediadleSuggestionsOptions(debouncedSearch));

    const pending = makeGuessMutation.isPending || saving;
    const skipping = makeGuessMutation.variables?.data.query === SKIP_VAL;

    const isSearching = search.trim() !== debouncedSearch.trim() || isFetching;
    const availableSuggestions = isSearching || error ? [] : suggestions;
    const coverSrc = mediadleData.result?.nonPixelatedCover ?? `data:image/png;base64,${mediadleData.pixelatedCover}`;

    const handleMutation = (guessValue: string) => {
        if (pending) return;
        makeGuessMutation.mutate({ data: { query: guessValue } }, {
            onSuccess: () => {
                setSearch("");
                setSearchOpen(false);
            },
        });
    };

    const onGuessClick = () => {
        const guess = search.trim();
        if (!guess) return;
        handleMutation(guess);
    };

    const onSkipClick = () => {
        handleMutation(SKIP_VAL);
    };

    return (
        <div className="mb-8 flex flex-col pt-8">
            <PageHeader
                title="Moviedle"
                asideIcon={Clock3}
                eyebrowIcon={Clapperboard}
                asideLabel="Next cover in"
                eyebrowClassName="text-movies"
                asideValue={<CountdownTimer/>}
                eyebrow="Daily movie challenge"
                description={`One poster. ${mediadleData.maxAttempts} attempts. A new film every day.`}
            />

            <section className="grid grid-cols-[minmax(0,1.05fr)_minmax(24rem,0.95fr)] items-stretch gap-10 pt-8 max-lg:grid-cols-1">
                <div className="flex min-w-0 flex-col items-center">
                    <span className="mb-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                        Daily cover · No. {String(mediadleData.mediadleId).padStart(4, "0")}
                    </span>
                    <figure className="relative w-full max-w-86 px-8">
                        <div className="overflow-hidden rounded-xl shadow-2xl ring-1 ring-foreground/10">
                            <div className="aspect-2/3 overflow-hidden bg-muted">
                                {mediadleData.result ?
                                    <Link
                                        className="block size-full"
                                        to="/details/$mediaType/$mediaId"
                                        params={{ mediaType: MediaType.MOVIES, mediaId: mediadleData.result.mediaId }}
                                    >
                                        <img
                                            src={coverSrc}
                                            alt="Movie Cover"
                                            className="size-full object-cover transition-transform duration-500 hover:scale-[1.025]"
                                        />
                                    </Link>
                                    :
                                    <img
                                        src={coverSrc}
                                        alt="Movie Cover"
                                        className="size-full object-cover"
                                    />
                                }
                            </div>
                        </div>
                    </figure>

                    <div className="mt-6 flex w-full max-w-lg flex-col gap-6">
                        <div>
                            {isAnonymous ?
                                <div className="w-full">
                                    <LockedContent
                                        variant="inline"
                                        isAnonymous={isAnonymous}
                                        title="Sign in to play today's Mediadle"
                                        description="Track your daily streak, compare global stats, and show off your movie knowledge."
                                    />
                                </div>
                                :
                                (userData && userData.completed) ?
                                    <div className={cn(
                                        "animate-fade-up flex max-w-2xl items-start gap-4 rounded-xl border px-4 py-3",
                                        userData.succeeded
                                            ? "border-success/30 bg-success/5"
                                            : "border-destructive/30 bg-destructive/5",
                                    )}>
                                        <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-full",
                                            userData.succeeded ? "bg-success/15" : "bg-destructive/10")}>
                                            {userData.succeeded
                                                ? <PartyPopper className="size-5 text-success"/>
                                                : <ThumbsDown className="size-5 text-destructive"/>
                                            }
                                        </div>
                                        <div>
                                            <h3 className="font-semibold">
                                                {userData.succeeded ? "That's a wrap!" : "End credits"}
                                            </h3>
                                            <p className="text-sm text-muted-foreground">
                                                {userData.succeeded
                                                    ? `You found it in ${userData.attempts} ${userData.attempts === 1 ? "try" : "tries"}.`
                                                    : "The film got away. A new cover arrives tomorrow."
                                                }
                                            </p>
                                        </div>
                                    </div>
                                    :
                                    <div className="flex w-full flex-col gap-4">
                                        <div className="flex flex-col gap-1.5">
                                            <div className="flex justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                                <span>Attempts</span>
                                                <span>
                                                    {userData?.attempts ?? 0} / {mediadleData.maxAttempts}
                                                </span>
                                            </div>
                                            <div className="flex h-1.5 gap-1.5" aria-hidden="true">
                                                {Array.from({ length: mediadleData.maxAttempts }).map((_, idx) => {
                                                    const isUsed = idx < (userData?.attempts ?? 0);
                                                    return (
                                                        <div
                                                            key={idx}
                                                            className={cn(
                                                                "flex-1 rounded-full bg-muted transition-colors duration-300",
                                                                isUsed && "bg-destructive",
                                                            )}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        </div>
                                        <Combobox<typeof suggestions[number]>
                                            value={null}
                                            filter={null}
                                            disabled={pending}
                                            inputValue={search}
                                            autoHighlight={true}
                                            items={availableSuggestions}
                                            onOpenChange={setSearchOpen}
                                            itemToStringLabel={item => item.name}
                                            open={searchOpen && search.trim().length >= 1}
                                            onInputValueChange={(value, details) => {
                                                if (details.reason !== "input-change" && details.reason !== "item-press") {
                                                    details.cancel();
                                                    return;
                                                }
                                                setSearch(value);
                                            }}
                                        >
                                            <ComboboxInput
                                                aria-label="Search for a film"
                                                placeholder="Search for a film..."
                                                onKeyDown={ev => {
                                                    if (ev.key === "Enter" && isSearching && !ev.nativeEvent.isComposing) {
                                                        ev.preventDefault();
                                                        ev.preventBaseUIHandler();
                                                    }
                                                }}
                                            />
                                            <ComboboxContent side="top" className="max-h-60">
                                                <ComboboxStatus>
                                                    {isSearching &&
                                                        <div className="flex items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
                                                            <Spinner aria-hidden="true"/> Searching…
                                                        </div>
                                                    }
                                                    {!isSearching && error &&
                                                        <div className="p-4 text-center text-sm text-destructive">
                                                            {displayContainerError({ error })}
                                                        </div>
                                                    }
                                                </ComboboxStatus>
                                                <ComboboxEmpty>
                                                    {!isSearching && !error &&
                                                        <EmptyState
                                                            icon={SearchX}
                                                            className="py-4"
                                                            message={`No results found for '${debouncedSearch}'`}
                                                        />
                                                    }
                                                </ComboboxEmpty>
                                                <ComboboxList>
                                                    {(item: typeof suggestions[number]) =>
                                                        <ComboboxItem key={item.id} value={item}>
                                                            <span aria-hidden="true">
                                                                <ProfileIcon
                                                                    fallbackSize="text-xs"
                                                                    className="size-9"
                                                                    user={{ image: null, name: item.name }}
                                                                />
                                                            </span>
                                                            <span className="text-left text-sm font-medium">
                                                                {item.name}
                                                            </span>
                                                        </ComboboxItem>
                                                    }
                                                </ComboboxList>
                                            </ComboboxContent>
                                        </Combobox>
                                        <div className="flex gap-2">
                                            <LoadingButton
                                                onClick={onSkipClick}
                                                disabled={pending && !skipping}
                                                className="flex-1" variant="secondary"
                                                icon={<SkipForward data-icon="inline-start"/>}
                                                isLoading={makeGuessMutation.isPending && skipping}
                                            >
                                                Skip
                                            </LoadingButton>
                                            <LoadingButton
                                                className="flex-2"
                                                onClick={onGuessClick}
                                                icon={<Check data-icon="inline-start"/>}
                                                disabled={!search.trim() || (pending && skipping)}
                                                isLoading={makeGuessMutation.isPending && !skipping}
                                            >
                                                Submit guess
                                            </LoadingButton>
                                        </div>
                                    </div>
                            }
                        </div>
                    </div>
                </div>
                <UserStats
                    userData={userData}
                    isAnonymous={isAnonymous}
                />
            </section>

            <Leaderboard
                entries={leaderboard.entries}
                currentUserId={currentUser?.id}
                currentUserEntry={leaderboard.currentUserEntry}
                description="The sharpest eyes in Mediadle, ranked all time."
                footer={currentUser?.id && !leaderboard.currentUserEntry
                    ? "Complete your first Mediadle to earn a place in the ranking."
                    : "Best streak and fewer attempts break ties."
                }
                columns={[
                    { header: "Wins", cellClassName: "font-semibold", render: entry => entry.totalWon },
                    {
                        header: "Win rate",
                        className: "max-sm:hidden",
                        cellClassName: "text-muted-foreground",
                        render: entry => formatPercent(entry.winRate, { fractionDigits: 0 }),
                    },
                    { header: "Streak", className: "max-md:pr-4", render: entry => entry.currentStreak },
                    {
                        header: "Avg. tries",
                        className: "max-md:hidden",
                        cellClassName: "text-muted-foreground",
                        render: entry => formatNumber(entry.averageAttempts, { fractionDigits: 1, locale: "en" }),
                    },
                ]}
            />
        </div>
    );
}


interface UserStatsProps {
    isAnonymous: boolean;
    userData: Awaited<ReturnType<typeof dailyMediadleOptions.queryFn & {}>>["userData"];
}


function UserStats({ userData, isAnonymous }: UserStatsProps) {
    const attemptsData = userData?.stats?.attempts ?? [];
    const frequencyMap = attemptsData.reduce<Record<number, number>>((acc, curr) => {
        acc[curr.attempts] = (acc[curr.attempts] || 0) + 1;
        return acc;
    }, {});

    const frequencies = Object.values(frequencyMap);
    const maxFreq = frequencies.length > 0 ? Math.max(...frequencies) : 0;

    return (
        <section className="relative h-fit overflow-hidden rounded-xl border shadow-xs">
            <LockedContent
                showAuthButtons={true}
                title="Statistics locked"
                isAnonymous={isAnonymous}
                description="Sign in to keep your game history, streaks, and win rate."
            />

            <div className={cn("flex flex-col transition-all", isAnonymous && "pointer-events-none select-none blur-xs")}>
                <div className="p-5 pb-7 sm:p-6 sm:pb-8">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        <ChartNoAxesColumnIncreasing className="size-4" aria-hidden="true"/>
                        Your record
                    </div>
                    <div className="mt-7">
                        <CompactStatsGrid
                            columns={3}
                            items={[
                                {
                                    label: "Played all time",
                                    icon: <Clapperboard className="size-4"/>,
                                    value: formatNumber(userData?.stats?.totalPlayed ?? 0),
                                },
                                {
                                    label: "Won all time",
                                    icon: <Trophy className="size-4"/>,
                                    value: formatNumber(userData?.stats?.totalWon ?? 0),
                                },
                                {
                                    label: "Win rate",
                                    icon: <Target className="size-4"/>,
                                    value: formatPercent(userData?.stats?.winRate ?? 0),
                                },
                                {
                                    label: "Current streak",
                                    icon: <Flame className="size-4"/>,
                                    value: formatNumber(userData?.stats?.currentStreak ?? 0),
                                },
                                {
                                    label: "Best streak",
                                    icon: <Award className="size-4"/>,
                                    value: formatNumber(userData?.stats?.bestStreak ?? 0),
                                },
                                {
                                    label: "Avg. attempts",
                                    icon: <Gauge className="size-4"/>,
                                    value: formatNumber(userData?.stats?.averageAttempts ?? 0, { fractionDigits: 2, locale: "en" }),
                                },
                            ]}
                        />
                    </div>
                </div>

                <div className="flex flex-col gap-5 border-t p-5 sm:p-6">
                    <div className="flex items-end justify-between gap-3">
                        <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                            Guess distribution
                        </h3>
                        <span className="text-xs text-muted-foreground">
                            Wins by attempt
                        </span>
                    </div>

                    <div className="flex flex-col gap-4">
                        {[1, 2, 3, 4, 5].map((num) => {
                            const count = frequencyMap[num] ?? 0;
                            const percentage = maxFreq > 0 ? (count / maxFreq) * 100 * 0.92 : 0;

                            return (
                                <div key={num} className="flex items-center gap-3 text-sm">
                                    <span className="w-2 font-mono text-xs text-muted-foreground">
                                        {num}
                                    </span>
                                    <div className="relative flex h-7 flex-1 items-center overflow-hidden rounded-md bg-muted/50 ring-1 ring-foreground/5">
                                        <div
                                            style={{ width: `${Math.max(percentage, 8)}%` }}
                                            className="h-full rounded-r-md bg-primary transition-all duration-500"
                                        />
                                        <span className="absolute right-2 font-mono text-xs font-semibold tabular-nums text-foreground">
                                            {count}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}
