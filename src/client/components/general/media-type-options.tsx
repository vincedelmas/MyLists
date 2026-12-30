import {ReactNode} from "react";
import {MediaType} from "@/shared/utils/enums";
import {capitalize} from "@/shared/utils/formatting/text";
import {TabItem} from "@/client/components/general/TabNav";
import {MainThemeIcon} from "@/client/components/general/MainIcons";


type MediaAgg = "all" | "overview";


interface MediaItemOptions<TLeading extends MediaAgg> {
    size?: number;
    leading: TLeading;
}


export const createMediaTabItems = <T extends MediaType, L extends MediaAgg>(mediaTypes: readonly T[], options: MediaItemOptions<L>): TabItem<T | L>[] => {
    const { leading, size } = options;

    return [
        {
            id: leading,
            isAccent: true,
            label: capitalize(leading),
            icon: <MainThemeIcon type={leading} size={size}/>,
        },
        ...mediaTypes.map((mediaType) => ({
            id: mediaType,
            label: capitalize(mediaType),
            icon: <MainThemeIcon type={mediaType} size={size}/>,
        })),
    ];
};


interface MediaSelectItem<T extends string> {
    value: T;
    label: ReactNode;
}


export function createMediaSelectItems<T extends MediaType>(
    mediaTypes: readonly T[],
): MediaSelectItem<T>[];
export function createMediaSelectItems<T extends MediaType, L extends MediaAgg>(
    mediaTypes: readonly T[],
    opts: { leading: L; leadingLabel?: ReactNode },
): MediaSelectItem<T | L>[];
export function createMediaSelectItems<T extends MediaType, L extends MediaAgg>(
    mediaTypes: readonly T[],
    opts: { leading?: L; leadingLabel?: ReactNode } = {},
): MediaSelectItem<T | L>[] {
    const { leading, leadingLabel } = opts;

    const mediaItems: MediaSelectItem<T>[] = mediaTypes.map((mediaType) => ({
        value: mediaType,
        label: (
            <span className="flex items-center gap-2 capitalize">
                <MainThemeIcon type={mediaType}/>
                <span>{mediaType}</span>
            </span>
        ),
    }));

    if (!leading) {
        return mediaItems;
    }

    return [
        {
            value: leading,
            label: (
                <span className="flex items-center gap-2 capitalize">
                    <MainThemeIcon type={leading}/>
                    <span>{leadingLabel}</span>
                </span>
            )
        },
        ...mediaItems,
    ];
}
