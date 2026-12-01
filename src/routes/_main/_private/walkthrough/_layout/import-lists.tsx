import {Badge} from "@/lib/client/components/ui/badge";
import {Button} from "@/lib/client/components/ui/button";
import {IMPORT_CONVERTER_URL} from "@/lib/utils/constants";
import {createFileRoute, Link} from "@tanstack/react-router";
import {ArrowRight, ArrowRightLeft, ExternalLink, FileJson, Import, Search, TriangleAlert, Upload} from "lucide-react";
import {OnboardingContainer, OnboardingDemoBox, OnboardingNote, OnboardingSection, OnboardingSubSection} from "@/lib/client/components/onboarding/OnBoardingShared";


const SUPPORTED_SOURCES = [
    "Letterboxd",
    "IMDb",
    "TMDB",
    "Trakt",
    "Goodreads",
    "StoryGraph",
    "MyAnimeList",
    "AniList",
    "Steam",
    "+ more",
] as const;


export const Route = createFileRoute("/_main/_private/walkthrough/_layout/import-lists")({
    component: ImportListsOnboarding,
});


function ImportListsOnboarding() {
    return (
        <OnboardingContainer>
            <OnboardingSection
                icon={Import}
                title="Import Your Existing Lists"
                description={
                    <span>
                        Already tracking your movies, shows, games, books, or manga somewhere else?
                        You don&apos;t have to re-add everything one by one — bring your library into MyLists in one go.
                    </span>
                }
            />

            <OnboardingSubSection
                icon={ArrowRightLeft}
                title="1. Convert your export to MyLists JSON"
                description={
                    "Export your list from another service and convert it in your browser with the Import Converter. " +
                    "It builds a single MyLists JSON file and can send it straight to your MyLists upload box."
                }
            >
                <OnboardingDemoBox>
                    <div className="flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm">
                        <div className="flex items-center gap-2 rounded-lg border bg-background px-3.5 py-2 shadow-xs">
                            <FileJson className="size-4 text-muted-foreground"/>
                            Export file
                        </div>
                        <ArrowRight className="size-4 shrink-0 text-muted-foreground"/>
                        <div className="flex items-center gap-2 rounded-lg border bg-background px-3.5 py-2 shadow-xs">
                            <ArrowRightLeft className="size-4 text-brand"/>
                            Import Converter
                        </div>
                        <ArrowRight className="size-4 shrink-0 text-muted-foreground"/>
                        <div className="flex items-center gap-2 rounded-lg border border-brand/50 bg-brand/20 px-3.5 py-2 font-semibold shadow-xs">
                            <Upload className="size-4"/>
                            Settings → Imports
                        </div>
                    </div>
                </OnboardingDemoBox>

                <ul className="flex flex-wrap gap-2" aria-label="Supported import sources">
                    {SUPPORTED_SOURCES.map((source) =>
                        <li key={source}>
                            <Badge variant="outline">
                                {source}
                            </Badge>
                        </li>
                    )}
                </ul>

                <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                        size="sm"
                        variant="outline"
                        nativeButton={false}
                        render={<a href={IMPORT_CONVERTER_URL} target="_blank" rel="noopener noreferrer"/>}
                    >
                        Open Import Converter
                        <ExternalLink data-icon="inline-end"/>
                    </Button>
                    <Button
                        size="sm"
                        variant="ghost"
                        nativeButton={false}
                        render={<Link to="/settings/imports"/>}
                    >
                        Go to Settings → Imports
                        <ArrowRight data-icon="inline-end"/>
                    </Button>
                </div>
            </OnboardingSubSection>

            <OnboardingSubSection
                icon={Search}
                title="2. Review the report & fix unmatched titles"
                description={
                    "Imports run silently in the background without flooding your activity feed, and existing entries in your lists stay untouched. " +
                    "When an import finishes, open its report to see what was added, already in your list, or unmatched."
                }
            >
                <OnboardingNote title="Silent Find & Add">
                    If a title couldn&apos;t be matched automatically, click <b>Find &amp; Add</b> in the import report to pick the right entry.
                    MyLists applies your imported status, rating, and progress — still without creating activity entries.
                </OnboardingNote>

                <OnboardingNote title="Disabled lists" icon={TriangleAlert} variant="warning">
                    Importing <b>Anime</b>, <b>Games</b>, <b>Books</b>, or <b>Manga</b>? Those items are still imported,
                    and you can enable their lists in the next step (<b>Activate lists</b>) so they show up on your profile.
                </OnboardingNote>
            </OnboardingSubSection>
        </OnboardingContainer>
    );
}
