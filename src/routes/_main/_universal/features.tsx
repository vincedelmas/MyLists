import {JSX} from "react";
import {ApiProviderType} from "@/lib/utils/enums";
import {addSeo, addSeoLinks} from "@/lib/client/seo";
import {Button} from "@/lib/client/components/ui/button";
import {IMPORT_CONVERTER_URL} from "@/lib/utils/constants";
import {createFileRoute, Link} from "@tanstack/react-router";
import {MEDIA_OF_YEAR_MAX_ITEMS} from "@/lib/types/media-of-year.types";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {Popover, PopoverContent, PopoverTrigger} from "@/lib/client/components/ui/popover";
import {
    Activity,
    BadgePlus,
    BarChart3,
    BellRing,
    BookOpen,
    CalendarDays,
    CheckCheck,
    ChevronDown,
    Command,
    Crown,
    Edit3,
    Gamepad2,
    GraduationCap,
    Highlighter,
    ImageDown,
    ImageUp,
    Import,
    LayoutList,
    Link2,
    ListFilter,
    ListOrdered,
    LucideIcon,
    Monitor,
    Newspaper,
    Plug,
    Shield,
    SlidersHorizontal,
    Tag,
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

type ReleaseItemData = {
    name: string,
    icon: LucideIcon,
    description: JSX.Element | string,
}

type ReleaseData = {
    title: string,
    date: string,
    icon: LucideIcon,
    type: UpdateType,
    items: ReleaseItemData[],
    summary: JSX.Element | string,
}

type FeatureData = ReleaseItemData & {
    area: FeatureArea,
    details?: JSX.Element,
}


const LATEST_RELEASE: ReleaseData = {
    icon: Crown,
    type: "New",
    date: "December 2026",
    title: "Media of the Year (MOTY)",
    summary: `Pick up to ${MEDIA_OF_YEAR_MAX_ITEMS} standout favorites from any year across your active media types, crown one overall Media of the Year, ` +
        "feature your latest picks on your profile, and export a shareable showcase card.",
    items: [
        {
            icon: Crown,
            name: "Yearly Picks & Archive",
            description: <span>
                Choose up to {MEDIA_OF_YEAR_MAX_ITEMS} favorites per year from your library, add optional notes, and crown one overall MOTY.
                Current-year picks unlock alongside your Year Recap, and you can backfill past years anytime.
            </span>,
        },
        {
            icon: Highlighter,
            name: "Profile & Recap Showcase",
            description: <span>
                Feature your latest Media of the Year on your profile overview and inside each Year Recap, browse your full
                yearly timeline, and control profile visibility in{" "}
                <Link to="/settings/showcase" className="font-medium text-brand hover:text-brand/80">
                    Settings → Profile Showcase
                </Link>.
            </span>,
        },
        {
            icon: ImageDown,
            name: "Shareable Showcase Card",
            description: <span>
                Generate and download or share a ready-to-post PNG card of any year&apos;s picks straight from your
                Media of the Year archive.
            </span>,
        },
    ],
};


const FEATURES_DATA: FeatureData[] = [
    {
        icon: LayoutList,
        area: "Lists & Tracking",
        name: "All Media Types & Tracking",
        description: "Track movies, series, anime, games, books, and manga in grid or table view with inline edits, " +
            "per-season ratings, game platforms, re-watches, and Continue tracking.",
    },
    {
        icon: ListFilter,
        name: "Dynamic Lists",
        area: "Lists & Tracking",
        description: "Save reusable filter rules across media types, tags, ratings, or activity dates and let the list update automatically " +
            "as your tracking changes. Pin up to 4 dynamic lists or collections to your profile.",
    },
    {
        icon: ListOrdered,
        name: "Collections",
        area: "Lists & Tracking",
        description: "Mix any media types in one ranked or unranked collection — like a book and its movie adaptation — " +
            "add personal notes, and keep it private, profile-only, or public.",
    },
    {
        icon: Link2,
        area: "Lists & Tracking",
        name: "Secret Share Links",
        description: (
            <span>
                Share any tracking list, dynamic list, or collection via a read-only secret link without making your profile public.
                Manage or revoke active links anytime in{" "}
                <Link to="/settings/shared-links" className="font-medium text-brand hover:text-brand/80">
                    Settings → Shared Links
                </Link>.
            </span>
        ),
    },
    {
        icon: Tag,
        name: "Tracking Tags",
        area: "Lists & Tracking",
        description: "Label tracked titles with your own tags, filter your lists by them, and combine them inside dynamic list rules.",
    },
    {
        icon: Activity,
        area: "Lists & Tracking",
        name: "Activity & Monthly History",
        description: "Progress changes are logged automatically and power your stats. Backdate past updates, hide unwanted entries, " +
            "clean up imported history, and browse everything month by month.",
    },
    {
        icon: Import,
        area: "Lists & Tracking",
        name: "Imports & Backups",
        description: (
            <span>
                Convert exports from Letterboxd, IMDb, Goodreads, StoryGraph, MyAnimeList, AniList, Steam, Trakt, and more with the{" "}
                <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href={IMPORT_CONVERTER_URL}
                    className="font-medium text-brand hover:text-brand/80"
                >
                    Import Converter
                </a>
                , or import and back up all your lists as JSON/CSV in{" "}
                <Link to="/settings/imports" className="font-medium text-brand hover:text-brand/80">
                    Settings → Imports
                </Link>{" "}
                with full reports and silent matching.
            </span>
        ),
    },
    {
        icon: Plug,
        area: "Lists & Tracking",
        name: "Ask Your Assistant (MCP)",
        description: (
            <span>
                Connect a compatible AI assistant in{" "}
                <Link to="/settings/connected-apps" className="font-medium text-brand hover:text-brand/80">
                    Settings → Connected apps
                </Link>{" "}
                to query your lists, create dynamic lists, update progress, or ask for personalized stats.
            </span>
        ),
    },
    {
        icon: Command,
        area: "Lists & Tracking",
        name: "Quick Jump & Search Shortcuts",
        description: (
            <span>
                Press <b>Ctrl+K</b> / <b>⌘K</b> or <b>double-tap Shift</b> to jump to your lists, collections, follows, and pages,
                or search directly from a browser URL with custom bangs.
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
        ),
    },
    {
        icon: BarChart3,
        area: "Stats & Insights",
        name: "Personal & Global Stats",
        description: "Profile stats, global stats, activity stats, and detailed breakdowns when you want to dig a bit deeper.",
    },
    {
        icon: Trophy,
        name: "Rankings",
        area: "Stats & Insights",
        description: "The Hall of Fame is a simple leaderboard for comparing levels and time spent across media types.",
    },
    {
        icon: BookOpen,
        area: "Customization",
        name: "Books as Works & Custom Editions",
        description: (
            <span>
                Book pages represent the work itself so ratings and stats stay together across editions, while the{" "}
                <b>Custom tab</b> lets you tailor the title, page count, publisher, date, language, and cover to your own copy.
            </span>
        ),
    },
    {
        icon: ImageUp,
        area: "Customization",
        name: "Media & Profile Images",
        description: (
            <span>
                Upload custom covers, find replacements faster with <b>Search Google Images</b> inside the <b>Custom tab</b>,
                and crop your avatar and profile banner cleanly.
            </span>
        ),
    },
    {
        icon: Highlighter,
        area: "Customization",
        name: "Profile Highlights",
        description: "Choose what appears in your profile highlights, let it pick random media, or hide the block altogether.",
    },
    {
        icon: Crown,
        area: "Customization",
        name: "Media of the Year (MOTY)",
        description: (
            <span>
                Pick up to {MEDIA_OF_YEAR_MAX_ITEMS} yearly favorites across your active media types, crown one overall MOTY, backfill past years,
                export a shareable PNG card, and choose whether to show your latest year in{" "}
                <Link to="/settings/showcase" className="font-medium text-brand hover:text-brand/80">
                    Settings → Profile Showcase
                </Link>.
            </span>
        ),
    },
    {
        icon: Shield,
        area: "Customization",
        name: "Privacy Controls",
        description: "Set your profile to Public, Restricted, or Private, control per-collection visibility, and share individual lists safely via secret links.",
    },
    {
        icon: Users,
        area: "Social & Notifications",
        name: "Taste Matches",
        description: "Find users with similar ratings, see why you match through shared titles and per-media scores, " +
            "and filter or sort by media type, match strength, or overlap.",
    },
    {
        icon: Users,
        name: "Social Feed",
        area: "Social & Notifications",
        description: "Follow people and see their updates, when their privacy settings allow it.",
    },
    {
        icon: BellRing,
        name: "Release Tracking",
        area: "Social & Notifications",
        description: "Keep an eye on upcoming releases and get reminders before episodes or games are out.",
    },
    {
        icon: CheckCheck,
        name: "Feature Voting",
        area: "Social & Notifications",
        description: (
            <span>
                Have an idea? Add it and vote for what you would like built next{" "}
                <Link to="/features-vote" className="inline-flex gap-1 items-center text-brand font-medium hover:text-brand/80">
                    here
                </Link>.
            </span>
        ),
    },
    {
        icon: GraduationCap,
        name: "Walkthrough",
        area: "Social & Notifications",
        description: (
            <span>
                New here? Follow a short walkthrough to add your first media and learn the basics{" "}
                <Link to="/walkthrough/search-media" className="inline-flex gap-1 items-center text-brand font-medium hover:text-brand/80">
                    here
                </Link>.
            </span>
        ),
    },
    {
        icon: Monitor,
        area: "Gamification",
        name: "Moviedle Game",
        description: "A small Wordle-like game where you guess the movie from a pixelated poster.",
    },
    {
        icon: Trophy,
        area: "Gamification",
        name: "Achievements",
        description: "Badges you unlock naturally while filling your lists and updating your progress.",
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


const ReleaseItem = ({ item, columns }: { item: ReleaseItemData; columns: 3 | 4 }) => {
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
