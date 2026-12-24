import React from "react";
import {cn} from "@/client/utils/classnames";
import {Link} from "@tanstack/react-router";
import type {MediaType} from "@/shared/utils/enums";
import {formatNumber} from "@/shared/utils/formatting/number";
import {Calendar, Clock, LucideIcon, Star} from "lucide-react";
import {AggregateRating} from "@/client/components/media/base/AggregateRating";
import {extractDate, formatCalendarRelativeDate, formatMonth} from "@/shared/utils/formatting/date";


interface MediaInfoGridItemProps {
    label: React.ReactNode;
    children: React.ReactNode;
}


export const MediaInfoGridItem = ({ label, children }: MediaInfoGridItemProps) => (
    <div className="space-y-1">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">
            {label}
        </span>
        <div className="wrap-break-word text-sm font-medium">
            {children}
        </div>
    </div>
);


interface MediaSectionTitleProps {
    title: string;
    className?: string;
    children?: React.ReactNode;
}


export const MediaSectionTitle = ({ children, title, className }: MediaSectionTitleProps) => {
    return (
        <div className={cn("flex justify-between items-end mb-3", className)}>
            <h2 className="text-xl font-semibold text-foreground">
                {title}
            </h2>
            <span className="text-sm text-muted-foreground">
                {children}
            </span>
        </div>
    );
};


interface MediaExtraGridProps {
    name: string;
    subname: string;
    initials: string;
    clickable?: boolean;
}


export const MediaExtraGrid = ({ initials, name, subname, clickable = false }: MediaExtraGridProps) => {
    return (
        <div className="group flex items-center gap-3 p-2 rounded-lg bg-popover/30 border hover:bg-popover">
            <div className="size-10 rounded bg-brand/20 text-brand flex items-center justify-center
            text-sm font-bold tracking-wider shrink-0">
                {initials}
            </div>
            <div className="min-w-0">
                <p className={cn("text-sm font-medium text-foreground truncate", clickable && "group-hover:text-brand")}>
                    {name}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                    {subname}
                </p>
            </div>
        </div>
    );
};


export const MediaActorsSection = ({ mediaType, actors }: { mediaType: MediaType; actors?: { name: string }[] | null }) => {
    if (!actors?.length) return null;

    return (
        <section>
            <MediaSectionTitle title="Main Actors"/>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {actors.map((actor) =>
                    <Link
                        key={actor.name}
                        to="/details/$mediaType/$category/$name"
                        params={{ mediaType, category: "actor", name: actor.name }}
                    >
                        <MediaExtraGrid
                            subname="Actor"
                            clickable={true}
                            name={actor.name}
                            initials={actor.name.slice(0, 2)}
                        />
                    </Link>
                )}
            </div>
        </section>
    );
};


interface MediaUnderItemProps {
    icon: LucideIcon;
    children: React.ReactNode;
}


export const MediaUnderItem = ({ icon: Icon, children }: MediaUnderItemProps) => (
    <div className="flex items-center gap-1.5">
        <Icon className="size-4 text-muted-foreground"/>
        <span>{children}</span>
    </div>
);


interface MediaUnderRatingProps {
    divisor?: number;
    voteCount?: number | null;
    voteAverage?: number | null;
}


export const MediaUnderRating = ({ voteAverage, voteCount, divisor = 1 }: MediaUnderRatingProps) => {
    if (!voteAverage) return null;

    return (
        <div className="flex items-center gap-1.5">
            <Star className="size-4 fill-rating text-rating"/>
            <AggregateRating label="external rating and vote count">
                <span className="inline-flex items-center gap-1.5">
                    <span className="text-lg text-foreground">
                        {formatNumber(voteAverage / divisor, { fractionDigits: 1, locale: "en" })}
                    </span>
                    {!!voteCount &&
                        <span className="text-xs text-muted-foreground">
                            ({formatNumber(voteCount)})
                        </span>
                    }
                </span>
            </AggregateRating>
        </div>
    );
};


interface UpComingAlertProps {
    title: string;
    dateString: string | null;
    children?: React.ReactNode;
}


export const UpComingAlert = ({ children, title, dateString }: UpComingAlertProps) => {
    const extractedDate = extractDate(dateString);
    const { diffDays, relativeTime } = formatCalendarRelativeDate(dateString, { style: "long" });

    if (diffDays === null || diffDays < 0 || diffDays > 50) {
        return null;
    }

    return (
        <div className="relative overflow-hidden rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
            <div className="flex items-center gap-4">
                <div className="flex size-12 max-sm:size-8 items-center justify-center rounded-full bg-brand/10 text-brand">
                    <Clock className="size-6 max-sm:size-4"/>
                </div>

                <div className="flex-1 space-y-1">
                    <h3 className="font-semibold leading-none tracking-tight">
                        {title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 gap-y-1 text-sm text-muted-foreground">
                        {children && <div>{children}</div>}
                        {children && <span>•</span>}
                        <div className="flex items-center gap-1.5">
                            <Calendar className="size-3.5"/>
                            {relativeTime}
                        </div>
                    </div>
                </div>

                <div className="flex min-w-10 flex-col items-center justify-center rounded-md bg-brand/20 px-3 py-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider">
                        {formatMonth(Number(extractedDate.month), { month: "short" })}
                    </span>
                    <span className="text-xl font-bold leading-none tabular-nums">
                        {extractedDate.day}
                    </span>
                </div>
            </div>
        </div>
    );
};
