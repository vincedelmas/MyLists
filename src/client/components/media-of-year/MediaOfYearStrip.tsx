import {Link} from "@tanstack/react-router";
import {ArrowUpRight, Crown} from "lucide-react";
import {RatingSystemType} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";
import {buttonVariants} from "@/client/components/ui/button";
import {MediaListGrid} from "@/client/components/media/base/MediaListGrid";
import {MEDIA_OF_YEAR_MAX_ITEMS} from "@/shared/types/media-of-year.types";
import {StatsSectionHeader} from "@/client/components/media-stats/StatsSectionHeader";
import {MediaOfYearCard, type MediaOfYearCardItem} from "@/client/components/media-of-year/MediaOfYearCard";


interface MediaOfYearStripProps {
    year: number;
    username: string;
    isCurrent?: boolean;
    accentColor?: string;
    sectionIndex?: string;
    items: MediaOfYearCardItem[];
    variant?: "profile" | "recap";
    ratingSystem: RatingSystemType;
}


export const MediaOfYearStrip = (props: MediaOfYearStripProps) => {
    const {
        year, items, username, ratingSystem, isCurrent = false,
        variant = "profile", sectionIndex = "04", accentColor = "var(--brand)",
    } = props;

    const isRecap = variant === "recap";

    const allYearsLink = (
        <Link to="/media-of-the-year/$username" params={{ username }} className={buttonVariants({ variant: "hover", size: "sm" })}>
            All years
            <ArrowUpRight data-icon="inline-end" aria-hidden="true"/>
        </Link>
    );

    if (items.length === 0) {
        if (!isRecap || !isCurrent) return null;

        return (
            <section className="pt-12 sm:pt-16">
                <StatsSectionHeader
                    color={accentColor}
                    index={sectionIndex}
                    aside={allYearsLink}
                    title={`Media of ${year}`}
                    description={`Pick up to ${MEDIA_OF_YEAR_MAX_ITEMS} standout favorites from ${year} and crown your MOTY.`}
                />
                <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed p-6 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-3">
                        <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-gold/15 text-gold">
                            <Crown className="size-5" aria-hidden="true"/>
                        </div>
                        <div>
                            <div className="font-semibold">
                                You haven&apos;t picked your {year} MOTY yet
                            </div>
                            <p className="text-sm text-muted-foreground">
                                Choose up to {MEDIA_OF_YEAR_MAX_ITEMS} favorites from your active media types and feature them on your profile.
                            </p>
                        </div>
                    </div>
                    <Link
                        params={{ username }}
                        search={{ editYear: year }}
                        to="/media-of-the-year/$username"
                        className={buttonVariants({ size: "sm" })}
                    >
                        Pick {year} MOTY
                        <ArrowUpRight data-icon="inline-end" aria-hidden="true"/>
                    </Link>
                </div>
            </section>
        );
    }

    const cards = items.map((item) => (
        <MediaOfYearCard
            item={item}
            key={toItemKey(item)}
            ratingSystem={ratingSystem}
        />
    ));

    if (isRecap) {
        return (
            <section className="pt-12 sm:pt-16">
                <StatsSectionHeader
                    color={accentColor}
                    index={sectionIndex}
                    aside={allYearsLink}
                    title={`Media of ${year}`}
                    description={`Personal favorites and MOTY pick from ${year}.`}
                />
                <MediaListGrid>
                    {cards}
                </MediaListGrid>
            </section>
        );
    }

    return (
        <section aria-label={`Media of ${year}`} className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                    <h2 className="flex items-center gap-2 text-sm font-semibold">
                        <Crown className="size-4 text-gold" aria-hidden="true"/>
                        Media of {year}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Personal favorites from {year}
                    </p>
                </div>
                {allYearsLink}
            </div>
            <div className="grid grid-cols-5 xl:grid-cols-6 gap-x-3 gap-y-6 max-lg:grid-cols-3 max-sm:grid-flow-col max-sm:grid-cols-none
                max-sm:auto-cols-[calc((100%-1.5rem)*0.375)] max-sm:overflow-x-auto max-sm:pb-2 scrollbar-thin">
                {cards}
            </div>
        </section>
    );
};
