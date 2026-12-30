import {useState} from "react";
import {toItemKey} from "@/shared/utils/media/item-key";
import {formatDate} from "@/shared/utils/formatting/date";
import {Badge} from "@/client/components/ui/badge";
import {Button} from "@/client/components/ui/button";
import {EmptyState} from "@/client/components/general/EmptyState";
import {PageHeader} from "@/client/components/general/PageHeader";
import {QuickActions} from "@/client/components/general/QuickActions";
import {useDismissedNotice} from "@/client/hooks/use-dismissed-notice";
import {CalendarRange, Crown, ImageDown, Pencil, Plus, X} from "lucide-react";
import {MediaListGrid} from "@/client/components/media/base/MediaListGrid";
import {MediaOfYearCard} from "@/client/components/media-of-year/MediaOfYearCard";
import {EditMediaOfYearDialog} from "@/client/components/media-of-year/EditMediaOfYearDialog";
import {ShareMediaOfYearDialog} from "@/client/components/media-of-year/ShareMediaOfYearDialog";
import {useGenerateMediaOfYearImageMutation} from "@/client/rpc/mutations/media-of-year.mutations";
import type {RouterOutputs} from "@/client/rpc/types";
import {isMediaOfYearEditable, MEDIA_OF_YEAR_MAX_ITEMS, type MediaOfYearGroup} from "@/shared/types/media-of-year.types";


type UserMediaOfYearData = RouterOutputs["stats"]["getMediaOfYear"];


interface MediaOfYearTimelineProps {
    isCurrent: boolean;
    initialEditYear?: number;
    data: UserMediaOfYearData;
}


export const MediaOfYearTimeline = ({ data, isCurrent, initialEditYear }: MediaOfYearTimelineProps) => {
    const { user, years, currentYear, isCurrentYearUnlocked, currentYearAutomaticReleaseAt, activeMediaTypes } = data;

    const shareImageMutation = useGenerateMediaOfYearImageMutation();
    const [shareYear, setShareYear] = useState<number | null>(null);

    const showPickCurrent = isCurrentYearUnlocked && !years.some(group => group.year === currentYear);
    const unlockNotice = useDismissedNotice(
        isCurrent && !isCurrentYearUnlocked ? `moty-unlock-notice:${user.id}:${currentYear}` : "",
    );

    const validInitialEditYear = initialEditYear !== undefined && isMediaOfYearEditable(initialEditYear, currentYear, isCurrentYearUnlocked)
        ? initialEditYear
        : null;

    const [editDialogState, setEditDialogState] = useState<{ open: boolean; year: number | null; session: number }>(() => ({
        session: 0,
        year: validInitialEditYear,
        open: Boolean(isCurrent && validInitialEditYear !== null),
    }));

    const openEdit = (year: number | null) => {
        return setEditDialogState(prev => ({ open: true, year, session: prev.session + 1 }));
    };

    const openShare = (year: number) => {
        setShareYear(year);
        shareImageMutation.reset();
        shareImageMutation.mutate({ year });
    };

    const ownerCreateButtons = isCurrent && (
        <>
            {showPickCurrent &&
                <Button size="sm" onClick={() => openEdit(currentYear)}>
                    <Crown data-icon="inline-start" aria-hidden="true"/>
                    Pick {currentYear} MOTY
                </Button>
            }
            <Button size="sm" variant={showPickCurrent ? "outline" : "default"} onClick={() => openEdit(null)}>
                <Plus data-icon="inline-start" aria-hidden="true"/>
                Add past year
            </Button>
        </>
    );

    return (
        <div className="mb-12 flex flex-col pt-8">
            <PageHeader
                eyebrowIcon={Crown}
                eyebrowClassName="text-gold"
                eyebrow="MOTY · Media of the Year"
                title={`${user.name}'s Media of the Year`}
                description={`Up to ${MEDIA_OF_YEAR_MAX_ITEMS} personal favorites each year, with one crowned MOTY.`}
                action={
                    <div className="flex items-center gap-2">
                        {ownerCreateButtons}
                        <QuickActions username={user.name}/>
                    </div>
                }
            />

            {unlockNotice.isVisible &&
                <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-gold/25 bg-gold/8 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2.5">
                        <CalendarRange className="size-4 shrink-0 text-gold" aria-hidden="true"/>
                        <span>
                            <strong className="font-semibold text-foreground">
                                {currentYear} MOTY
                            </strong>{" "}
                            unlocks on {formatDate(currentYearAutomaticReleaseAt)} alongside your Year Recap.{" "}
                            You can still backfill past years anytime.
                        </span>
                    </div>
                    <Button
                        size="icon-xs"
                        variant="ghost"
                        onClick={unlockNotice.dismiss}
                        className="shrink-0 text-muted-foreground"
                        aria-label={`Dismiss ${currentYear} MOTY unlock notice`}
                    >
                        <X aria-hidden="true"/>
                    </Button>
                </div>
            }

            {years.length > 1 &&
                <nav aria-label="Jump to year" className="flex flex-wrap items-center gap-2 pt-4">
                    <span className="text-xs font-medium text-muted-foreground">
                        Years:
                    </span>
                    {years.map(group =>
                        <Badge
                            key={group.year}
                            variant="outline"
                            className="h-6 px-2.5 tabular-nums"
                            render={<a href={`#year-${group.year}`}/>}
                        >
                            {group.year}
                        </Badge>,
                    )}
                </nav>
            }

            {years.length === 0 ?
                <div className="mt-8 rounded-xl border border-dashed p-10 text-center">
                    <EmptyState
                        icon={Crown}
                        message={isCurrent
                            ? "You haven't picked any Media of the Year yet."
                            : `${user.name} hasn't picked any Media of the Year yet.`
                        }
                    />
                    {isCurrent &&
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                            {ownerCreateButtons}
                        </div>
                    }
                </div>
                :
                <div className="divide-y">
                    {years.map((group) => (
                        <YearTimelineSection
                            group={group}
                            key={group.year}
                            isCurrent={isCurrent}
                            ratingSystem={user.ratingSystem}
                            onEdit={() => openEdit(group.year)}
                            onShare={() => openShare(group.year)}
                            canEdit={isCurrent && isMediaOfYearEditable(group.year, currentYear, isCurrentYearUnlocked)}
                        />
                    ))}
                </div>
            }

            {isCurrent &&
                <>
                    <EditMediaOfYearDialog
                        existingYears={years}
                        currentYear={currentYear}
                        open={editDialogState.open}
                        key={editDialogState.session}
                        initialYear={editDialogState.year}
                        activeMediaTypes={activeMediaTypes}
                        isCurrentYearUnlocked={isCurrentYearUnlocked}
                        onOpenChange={(open) => setEditDialogState(prev => ({ ...prev, open }))}
                    />
                    <ShareMediaOfYearDialog
                        year={shareYear}
                        error={shareImageMutation.error}
                        image={shareImageMutation.data ?? null}
                        isPending={shareImageMutation.isPending}
                        onRetry={() => {
                            if (shareYear !== null) shareImageMutation.mutate({ year: shareYear });
                        }}
                        onOpenChange={(open) => {
                            if (!open) {
                                setShareYear(null);
                                shareImageMutation.reset();
                            }
                        }}
                    />
                </>
            }
        </div>
    );
};


interface YearTimelineSectionProps {
    canEdit: boolean;
    isCurrent: boolean;
    onEdit: () => void;
    onShare: () => void;
    group: MediaOfYearGroup;
    ratingSystem: UserMediaOfYearData["user"]["ratingSystem"];
}


const YearTimelineSection = ({ group, isCurrent, canEdit, ratingSystem, onEdit, onShare }: YearTimelineSectionProps) => {
    const overall = group.items.find((item) => item.isOverall);

    return (
        <section id={`year-${group.year}`} className="scroll-mt-24 py-8 first:pt-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-3">
                    <h2 className="text-2xl font-black tracking-tight tabular-nums">
                        {group.year}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>
                            {group.items.length} {group.items.length === 1 ? "pick" : "picks"}
                        </span>
                        {overall &&
                            <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-gold">
                                    <Crown className="size-3.5" aria-hidden="true"/>
                                    MOTY: {overall.mediaName}
                                </span>
                            </>
                        }
                    </div>
                </div>

                {isCurrent &&
                    <div className="flex items-center gap-2">
                        <Button size="sm" variant="outline" onClick={onShare}>
                            <ImageDown data-icon="inline-start" aria-hidden="true"/>
                            Share image
                        </Button>
                        {canEdit &&
                            <Button size="sm" variant="outline" onClick={onEdit}>
                                <Pencil data-icon="inline-start" aria-hidden="true"/>
                                Edit
                            </Button>
                        }
                    </div>
                }
            </div>

            <MediaListGrid>
                {group.items.map((item) => (
                    <MediaOfYearCard
                        item={item}
                        showBlurb={true}
                        key={toItemKey(item)}
                        ratingSystem={ratingSystem}
                    />
                ))}
            </MediaListGrid>
        </section>
    );
};
