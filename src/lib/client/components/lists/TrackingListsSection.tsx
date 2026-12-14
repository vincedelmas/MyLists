import {cn} from "@/lib/utils/classnames";
import {Link} from "@tanstack/react-router";
import {MediaType} from "@/lib/utils/enums";
import {LibraryBig, Play} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import {capitalize} from "@/lib/utils/formatting/text";
import {formatNumber} from "@/lib/utils/formatting/number";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {SharedLinkIcon} from "@/lib/client/components/lists/ShareListDialog";
import {ownSharedLinksOptions} from "@/lib/client/react-query/query-options/shared-links.options";
import {NavigationArrow, navigationCardClassName} from "@/lib/client/components/general/NavigationArrow";
import {Card, CardAction, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";


interface TrackingListsSectionProps {
    isOwner?: boolean;
    username: string;
    mediaType?: MediaType;
    showContinue: boolean;
    presets: { mediaType: MediaType; totalEntries: number }[];
}


export const TrackingListsSection = ({ isOwner = false, username, mediaType, presets, showContinue }: TrackingListsSectionProps) => {
    const ownSharedLinks = useQuery({ ...ownSharedLinksOptions, enabled: isOwner }).data;
    const sharedMediaTypes = new Set(ownSharedLinks?.flatMap(link => (link.targetKind === "tracking" && link.mediaType ? [link.mediaType] : [])));

    return (
        <section aria-labelledby="tracking-lists-title" className="flex flex-col gap-4">
            <h2 id="tracking-lists-title" className="flex items-center gap-2 text-lg font-semibold">
                <LibraryBig className="size-5 text-brand"/> Tracking lists
            </h2>

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                {presets.map(preset =>
                    <Card key={preset.mediaType} size="sm" className={cn(navigationCardClassName, "relative")}>
                        <Link
                            to="/lists/tracking/$mediaType/$username"
                            params={{ username, mediaType: preset.mediaType }}
                            aria-label={`${capitalize(preset.mediaType)} list`}
                            className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />

                        <CardHeader className="pointer-events-none">
                            <CardTitle className="flex items-center gap-2">
                                <MainThemeIcon type={preset.mediaType}/>
                                {capitalize(preset.mediaType)}
                                {sharedMediaTypes.has(preset.mediaType) && <SharedLinkIcon/>}
                            </CardTitle>
                            <CardDescription>
                                {formatNumber(preset.totalEntries)} media
                            </CardDescription>
                            <CardAction>
                                <NavigationArrow className="size-4"/>
                            </CardAction>
                        </CardHeader>
                    </Card>
                )}

                {showContinue &&
                    <Card size="sm" className={cn(navigationCardClassName, "relative")}>
                        <Link
                            aria-label="Continue list"
                            to="/lists/continue/$username" params={{ username }}
                            search={{ activeTab: mediaType === MediaType.MOVIES ? undefined : mediaType }}
                            className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        <CardHeader className="pointer-events-none">
                            <CardTitle className="flex items-center gap-2">
                                <Play className="size-4 text-brand"/>Continue
                            </CardTitle>
                            <CardDescription>
                                Media on going
                            </CardDescription>
                            <CardAction>
                                <NavigationArrow className="size-4"/>
                            </CardAction>
                        </CardHeader>
                    </Card>
                }
            </div>
        </section>
    );
};
