import {JSX} from "react";
import {ApiProviderType} from "@/lib/utils/enums";
import {addSeo, addSeoLinks} from "@/lib/client/seo";
import {Button} from "@/lib/client/components/ui/button";
import {IMPORT_CONVERTER_URL} from "@/lib/utils/constants";
import {createFileRoute, Link} from "@tanstack/react-router";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {Popover, PopoverContent, PopoverTrigger} from "@/lib/client/components/ui/popover";
import {
    Activity,
    ArrowRightLeft,
    BadgePlus,
    BarChart3,
    BellRing,
    BookOpen,
    CalendarDays,
    CheckCheck,
    ChevronDown,
    ClockCheck,
    Command,
    Edit3,
    Gamepad2,
    GraduationCap,
    Highlighter,
    ImageUp,
    Import,
    LayoutList,
    LibraryBig,
    Link2,
    ListChecks,
    ListFilter,
    ListOrdered,
    LucideIcon,
    Monitor,
    Newspaper,
    Plug,
    Repeat,
    Search,
    Shield,
    SlidersHorizontal,
    Star,
    Trophy,
    Users,
    Wrench,
} from "lucide-react";


export const Route = createFileRoute("/_main/_universal/features")({
    head: () => ({
        links: addSeoLinks({ canonical: "/features" }),
        meta: addSeo({
            image: "/logo512.png",
            canonical: "/features",
            title: "MyLists Features - Lists, stats, follows, achievements and collections",
            description: "See what changed recently in MyLists, and the main features already available.",
        }),
    }),
    component: FeaturesPage,
});


function FeaturesPage() {
    const activeAreas = FEATURE_AREAS
        .map((area) => ({ ...area, features: FEATURES_DATA.filter((f) => f.area === area.name) }))
        .filter((area) => area.features.length > 0);

    return (
        <div className="mb-16 flex flex-col pt-8">
            <PageHeader
                eyebrow="What’s new"
                title="News & features"
                eyebrowIcon={Newspaper}
                asideIcon={CalendarDays}
                asideLabel="Latest update"
                asideValue={LATEST_RELEASE.date}
                description="See what changed recently and what you can do with MyLists today."
            />

            <ReleaseCard
                release={LATEST_RELEASE}
            />

            <section className="pt-8">
                <div className="flex items-end justify-between gap-8 pb-4 max-sm:flex-col max-sm:items-start max-sm:gap-3">
                    <div>
                        <h2 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
                            Explore MyLists
                        </h2>
                        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                            The tools available across tracking, statistics, community, customization, and play.
                        </p>
                    </div>
                    <div className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {FEATURES_DATA.length} features · {activeAreas.length} areas
                    </div>
                </div>

                {activeAreas.map((area, idx) => {
                    const CategoryIcon = area.icon;

                    return (
                        <section
                            key={area.name}
                            className="grid grid-cols-[minmax(13rem,0.34fr)_minmax(0,1fr)] gap-10 py-6 max-lg:grid-cols-1 max-lg:gap-6"
                        >
                            <div>
                                <div className="flex items-center gap-2 text-brand">
                                    <CategoryIcon className="size-4" aria-hidden="true"/>
                                    <span className="text-xs font-semibold tabular-nums">
                                        {String(idx + 1).padStart(2, "0")}
                                    </span>
                                </div>
                                <h3 className="mt-3 text-lg font-semibold tracking-tight text-foreground">
                                    {area.name}
                                </h3>
                                <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                                    {area.description}
                                </p>
                            </div>

                            <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
                                {area.features.map((feature) =>
                                    <FeatureCard
                                        feature={feature}
                                        key={feature.name}
                                    />
                                )}
                            </div>
                        </section>
                    );
                })}
            </section>
        </div>
    );
}


type UpdateType = "New" | "Revamped" | "Improved";

const FEATURE_AREAS = [
    {
        name: "Lists & Tracking",
        icon: LayoutList,
        description: "The main tools to keep your media lists clean, update your progress, and organize everything.",
    },
    {
        name: "Stats & Insights",
        icon: BarChart3,
        description: "Stats for your own profile, the global site, and the little patterns hidden in your lists.",
    },
    {
        name: "Social & Notifications",
        icon: Users,
        description: "Follow people, see updates, vote for ideas, and keep an eye on upcoming releases.",
    },
    {
        name: "Customization",
        icon: Edit3,
        description: "Small settings to make your profile and media pages feel a bit more like yours.",
    },
    {
        name: "Gamification",
        icon: Gamepad2,
        description: "Optional fun things around achievements, rankings, and mini-games.",
    },
] as const;

type FeatureArea = (typeof FEATURE_AREAS)[number]["name"];

type ReleaseData = {
    title: string,
    date: string,
    icon: LucideIcon,
    type: UpdateType,
    items: FeatureData[],
    summary: JSX.Element | string,
}

type FeatureData = {
    name: string,
    icon: LucideIcon,
    area: FeatureArea;
    details?: JSX.Element,
    description: JSX.Element | string,
}


const LATEST_RELEASE: ReleaseData = {
    icon: Link2,
    type: "New",
    date: "December 2026",
    title: "Share lists & collections via secret link",
    summary: "Share any tracking list, dynamic list, or collection in read-only mode without making your account public. " +
        "Visitors can browse, search, filter, and sort without a MyLists account, and you can revoke links anytime.",
    items: [
        {
            icon: Link2,
            area: "Lists & Tracking",
            name: "Shareable Lists & Collections",
            description: <span>
                Open the actions menu on any tracking list, dynamic list, or collection to turn on a secret share link.
                Visitors get a live, read-only view with search, filters, and sorting — no MyLists account required.
            </span>,
        },
        {
            icon: Shield,
            area: "Customization",
            name: "Scoped Privacy by Design",
            description: <span>
                Keep your profile private or restricted while sharing just the one list you want.
                Links stay hidden from search engines, respect deactivated media lists, and never expose your profile or other lists.
            </span>,
        },
        {
            icon: SlidersHorizontal,
            area: "Lists & Tracking",
            name: "Manage & Revoke Anytime",
            description: <span>
                See every active share link in one place under{" "}
                <Link to="/settings/shared-links" className="font-medium text-brand hover:text-brand/80">
                    Settings → Shared Links
                </Link>,
                copy or open them, and revoke access instantly whenever you want.
            </span>,
        },
    ],
};


const FEATURES_DATA: FeatureData[] = [
    ...LATEST_RELEASE.items,
    {
        icon: ArrowRightLeft,
        name: "Import Converter",
        area: "Lists & Tracking",
        description: <span>
            Convert exports from Letterboxd, IMDb, TMDB, Trakt, Goodreads, StoryGraph, MyAnimeList, AniList, Steam, and more right in your browser using the{" "}
            <a
                target="_blank"
                rel="noopener noreferrer"
                href={IMPORT_CONVERTER_URL}
                className="font-medium text-brand hover:text-brand/80"
            >
                Import Converter
            </a>
            , then send the file straight into MyLists.
        </span>,
    },
    {
        icon: Import,
        area: "Lists & Tracking",
        name: "All-in-One JSON Imports & Backups",
        description: <span>
            Export all your lists as a single MyLists JSON backup or upload any converted file in{" "}
            <Link to="/settings/imports" className="font-medium text-brand hover:text-brand/80">
                Settings → Imports
            </Link>.
            Existing entries stay untouched, and imports run silently without flooding your activity feed.
        </span>,
    },
    {
        icon: ListChecks,
        area: "Lists & Tracking",
        name: "Import Reports & Silent Find & Add",
        description: <span>
            Each import gets its own report showing what was added, already in your list, or unmatched (kept for 30 days).
            Use <b>Find &amp; Add</b> on any unmatched item to match it manually with your imported rating and progress — still without logging activity.
        </span>,
    },
    {
        icon: BookOpen,
        name: "Books as Works",
        area: "Lists & Tracking",
        description: <span>
            Each book details page represents the book itself rather than an edition.
            Everyone reading the same 'book' shares one page, so follows, ratings, and stats stay together
            as editions get merged (I do that manually so please be nice :D).
        </span>,
    },
    {
        icon: Edit3,
        area: "Customization",
        name: "Edit your own book edition",
        description: <span>
            When you add a book, MyLists saves your edition details in your list.
            Open the <b>Custom tab</b> on any book to change its title, total pages, publisher, publication date, language, or cover
            to match your copy, without changing anything for other users.
        </span>,
    },
    {
        icon: ImageUp,
        area: "Customization",
        name: "Google Images cover search",
        description: <span>
            Looking for a better cover for any media type? You can use the <b>Search Google Images</b> button right inside
            the <b>Custom tab</b> to find one and paste or upload it faster.
        </span>,
    },
    {
        icon: Command,
        area: "Lists & Tracking",
        name: "Quick jump (Command Palette)",
        description: <span>
            Press <b>Ctrl+K</b> / <b>⌘K</b>, <b>double-tap Shift</b>, or click the command icon in the navbar to quickly
            jump to your lists, collections, dynamic lists, follows, and pages, or hand off to external search when needed.
        </span>,
    },
    {
        icon: LibraryBig,
        area: "Lists & Tracking",
        name: "Lists & collections",
        description: "Your tracking lists, Continue, dynamic lists and collections now share a page in MyMedia. " +
            "You can also pin up to 4 dynamic lists or collections to your profile as a shortcut or to display to others.",
    },
    {
        icon: ListFilter,
        name: "Dynamic lists",
        area: "Lists & Tracking",
        description: "You can now pick filters and save these as a dynamic list. " +
            "You can mix the media types, tags, ratings, etc. and let the list update itself as your tracking changes. " +
            "For example: a dynamic list of all your media you didn't rate yet.",
    },
    {
        icon: ListOrdered,
        area: "Lists & Tracking",
        name: "Mix types in collections",
        description: "A book and its movie adaptation can finally be in the same collection. " +
            "Mix any media you like, rank it, add a few notes, and keep it private or share it.",
    },
    {
        icon: Plug,
        area: "Lists & Tracking",
        name: "Ask your assistant (MCP)",
        description: (
            <span>
                You can now ask a compatible AI assistant about your lists, have it create a dynamic list,
                update your progress or ask for personalized stats about your lists. You can access it here{" "}
                <Link to="/settings/connected-apps" className="font-medium text-brand hover:text-brand/80">
                    Settings → Connected apps
                </Link>.
            </span>
        ),
    },
    {
        icon: Star,
        area: "Lists & Tracking",
        name: "Ratings per Season",
        description: (
            <span>
                Give each season of a series or anime its own rating.
                Your overall rating is the average of the current seasons you have rated.
            </span>
        ),
    },
    {
        icon: Activity,
        area: "Lists & Tracking",
        name: "Activity Tracking & Cleanup",
        description: (
            <span>
                MyLists logs progress changes automatically and uses them in stats.
                You can also add entries yourself, hide unwanted activity, or clean imported history in bulk.
            </span>
        )
    },
    {
        icon: ClockCheck,
        area: "Lists & Tracking",
        name: "Backlog and Monthly Progress",
        description: (
            <span>
                Forgot to update something yesterday? You can pick an old date, then check what you watched,
                read, or played during the month.
            </span>
        )
    },
    {
        icon: LayoutList,
        area: "Lists & Tracking",
        name: "Your Lists, Without the Pain",
        description: (
            <span>
                Edit entries directly from your lists, use grid or table view,
                filter things properly, and remove updates when you made a mistake.
            </span>
        )
    },
    {
        icon: Repeat,
        name: "Progress Details",
        area: "Lists & Tracking",
        description: (
            <span>
                Track the details that matter, like the platform for a game or re-watches by season for a series.
            </span>
        ),
    },
    {
        icon: BookOpen,
        area: "Lists & Tracking",
        name: "All Media Types",
        description: (
            <span>
                Movies, series, anime, games, books, and manga are all supported.
                You can also export your lists as CSV if you want your data outside the site.
            </span>
        )
    },
    {
        icon: ListOrdered,
        name: "Tracking tags",
        area: "Lists & Tracking",
        description: (
            <span>
                Put your own labels on the things you track, then use them to filter your lists.
                You can find and edit your tags in the filters panel, and use them in dynamic lists too.
            </span>
        ),
    },
    {
        icon: Search,
        name: "Search Shortcuts",
        area: "Lists & Tracking",
        description: (
            <span>
                If you like shortcuts, you can search media and users directly from an URL with custom bangs.
            </span>
        ),
        details: (
            <div className="space-y-4 text-sm mt-2">
                <div className="p-3 bg-popover rounded border">
                    <div className="font-semibold mb-1">
                        URL Pattern
                    </div>
                    <div className="font-mono text-xs text-muted-foreground break-all">
                        https://mylists.info/search?q=<span className="text-success">term</span>&apiProvider=<span className="text-warning">provider</span>
                    </div>
                </div>

                <div>
                    <div className="font-semibold mb-2">
                        Providers
                    </div>
                    <ul className="space-y-1 text-xs text-muted-foreground font-mono">
                        <li><span className="text-info">{ApiProviderType.TMDB}</span> - Series, Anime, Movies</li>
                        <li><span className="text-info">{ApiProviderType.IGDB}</span> - Games</li>
                        <li><span className="text-info">{ApiProviderType.BOOKS}</span> - Books</li>
                        <li><span className="text-info">{ApiProviderType.MANGA}</span> - Manga</li>
                        <li><span className="text-info">{ApiProviderType.USERS}</span> - Users</li>
                    </ul>
                </div>
            </div>
        )
    },
    {
        icon: BarChart3,
        area: "Stats & Insights",
        name: "Personal & Global Stats",
        description: "Profile stats, global stats, activity stats, and more detailed pages when you want to dig a bit.",
    },
    {
        icon: Trophy,
        name: "Rankings",
        area: "Stats & Insights",
        description: "The Hall of Fame is a simple ranking page for people who like comparing progress."
    },
    {
        icon: Highlighter,
        area: "Customization",
        name: "Profile Highlights",
        description: "Choose what appears in your profile highlights, let it pick random media, or just hide the block."
    },
    {
        icon: ImageUp,
        area: "Customization",
        name: "Media & Profile Images",
        description: "Use your own covers, crop profile images, and avoid ugly stretched pictures.",
    },
    {
        icon: Shield,
        area: "Customization",
        name: "Privacy Controls",
        description: "Choose what people can see on your profile, lists, stats, and updates."
    },
    {
        icon: Users,
        area: "Social & Notifications",
        name: "Taste Matches",
        description: (
            <span>
                Find users with similar ratings, see why you match through shared titles and per-media scores,
                and filter or sort matches by media type, match strength, or overlap.
            </span>
        ),
    },
    {
        icon: Users,
        name: "Social Feed",
        area: "Social & Notifications",
        description: "Follow people and see their updates, when their privacy settings allow it."
    },
    {
        icon: BellRing,
        name: "Release Tracking",
        area: "Social & Notifications",
        description: "Keep an eye on upcoming releases and get reminders before episodes or games are out."
    },
    {
        icon: CheckCheck,
        name: "Feature Voting",
        area: "Social & Notifications",
        description: (
            <span>
                Have an idea? Add it and vote for what you would like me to build next{" "}
                <Link to="/features-vote" className="inline-flex gap-1 items-center text-brand font-medium hover:text-brand/80">
                    here
                </Link>.
            </span>
        )
    },
    {
        icon: GraduationCap,
        name: "Walkthrough",
        area: "Social & Notifications",
        description: (
            <span>
                New here? There is a small walkthrough to help you add your first media and understand the basics{" "}
                <Link to="/walkthrough/search-media" className="inline-flex gap-1 items-center text-brand font-medium hover:text-brand/80">
                    here
                </Link>.
            </span>
        )
    },
    {
        icon: Monitor,
        area: "Gamification",
        name: "Moviedle Game",
        description: "A small Wordle-like game where you guess the movie from a pixelated poster."
    },
    {
        icon: Trophy,
        area: "Gamification",
        name: "Achievements",
        description: "Badges you unlock naturally while filling your lists and updating your progress."
    },
];


const FeatureCard = ({ feature }: { feature: FeatureData }) => {
    const Icon = feature.icon;

    return (
        <article className="group flex min-w-0 gap-3 rounded-xl border p-4 shadow-xs transition-colors hover:border-brand/35">
            <div className="flex size-8 shrink-0 items-start justify-center pt-0.5 text-brand">
                <Icon className="size-4.5" aria-hidden="true"/>
            </div>
            <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-foreground">
                    {feature.name}
                </h4>
                <div className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                </div>

                {feature.details &&
                    <Popover>
                        <PopoverTrigger render={<Button size="bare" variant="ghost"/>} className="mt-3 gap-1.5 text-xs font-semibold text-brand">
                            Learn more
                            <ChevronDown className="size-3.5"/>
                        </PopoverTrigger>
                        <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] p-4 text-sm shadow-xl">
                            <div className="space-y-2">
                                <h4 className="flex items-center gap-2 font-bold">
                                    <Icon className="size-4 text-brand"/>
                                    {feature.name}
                                </h4>
                                <div className="border-t pt-2 leading-relaxed text-muted-foreground">
                                    {feature.details}
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>
                }
            </div>
        </article>
    );
};


const ReleaseCard = ({ release }: { release: ReleaseData }) => {
    const Icon = release.icon;

    return (
        <div className="mt-8 overflow-hidden rounded-xl border shadow-xs">
            <div className="p-6 pt-4">
                <div>
                    <div className="flex items-center gap-3">
                        <Icon className="size-5 text-brand" aria-hidden="true"/>
                        <h2 className="text-2xl font-bold tracking-tight text-foreground">
                            {release.title}
                        </h2>
                        <UpdateTypeBadge type={release.type}/>
                    </div>
                    <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                        {release.summary}
                    </p>
                </div>
            </div>

            <div className={`grid grid-cols-1 border-t ${release.items.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2 xl:grid-cols-4"}`}>
                {release.items.map((item, idx) =>
                    <ReleaseItem
                        item={item}
                        key={`${item.name}-${idx}`}
                        columns={release.items.length === 3 ? 3 : 4}
                    />
                )}
            </div>
        </div>
    );
};


const ReleaseItem = ({ item, columns }: { item: FeatureData; columns: 3 | 4 }) => {
    const Icon = item.icon;
    const borderClass = columns === 3
        ? "border-b p-5 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0"
        : "border-b p-5 last:border-b-0 md:odd:border-r md:[&:nth-last-child(-n+2)]:border-b-0 xl:border-b-0 xl:border-r xl:last:border-r-0";

    return (
        <article className={borderClass}>
            <h3 className="flex items-center gap-2 font-semibold text-foreground">
                <Icon className="size-4 text-brand"/>
                {item.name}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {item.description}
            </p>
        </article>
    );
};


const UpdateTypeBadge = ({ type }: { type: UpdateType }) => {
    const config = {
        New: {
            icon: BadgePlus,
            className: "border-brand/40 bg-brand/15 text-brand",
        },
        Revamped: {
            icon: Wrench,
            className: "border-info/40 bg-info/10 text-info",
        },
        Improved: {
            icon: SlidersHorizontal,
            className: "border-success/40 bg-success/10 text-success",
        },
    } satisfies Record<UpdateType, { icon: LucideIcon, className: string }>;

    const Icon = config[type].icon;

    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold 
        uppercase tracking-wide ${config[type].className}`}>
            <Icon className="size-3"/>
            {type}
        </span>
    );
};
