import type {ReactNode} from "react";
import type {MediaType} from "@/lib/utils/enums";
import {capitalize} from "@/lib/utils/formatting/text";
import {Badge} from "@/lib/client/components/ui/badge";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";


export const createMediaTypeBadges = (
    mediaTypes: readonly MediaType[],
    isAll = mediaTypes.length === ALL_MEDIA_TYPES.length,
): { key: string; title?: string; content: ReactNode }[] => {
    if (mediaTypes.length === 0 && !isAll) return [];

    if (mediaTypes.length === 1 && !isAll) {
        const [mediaType] = mediaTypes;
        return [{
            key: mediaType,
            content: (
                <>
                    <MainThemeIcon type={mediaType}/>
                    <span className="capitalize">{mediaType}</span>
                </>
            ),
        }];
    }

    const label = isAll ? "All media" : "Media";

    return [{
        key: isAll ? "all-media" : `media-${mediaTypes.join("-")}`,
        title: mediaTypes.length > 0 ? mediaTypes.map(capitalize).join(", ") : undefined,
        content: (
            <>
                {mediaTypes.map(mediaType => <MainThemeIcon key={mediaType} type={mediaType}/>)}
                <span>{label}</span>
            </>
        ),
    }];
};


interface MediaTypeBadgesProps {
    isAll?: boolean;
    mediaTypes: readonly MediaType[];
}


export const MediaTypeBadges = ({ mediaTypes, isAll }: MediaTypeBadgesProps) => {
    return createMediaTypeBadges(mediaTypes, isAll).map(badge =>
        <Badge key={badge.key} variant="outline" title={badge.title}>
            {badge.content}
        </Badge>
    );
};
