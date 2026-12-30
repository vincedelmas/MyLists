import {Link} from "@tanstack/react-router";
import {Calendar, Clock} from "lucide-react";
import {orpc, rpc} from "@/client/rpc/client";
import {useQuery} from "@tanstack/react-query";
import {MediaType} from "@/shared/utils/enums";
import {useAuth} from "@/client/hooks/use-auth";
import {Badge} from "@/client/components/ui/badge";
import {Spinner} from "@/client/components/ui/spinner";
import {shouldCheckGameHltb} from "@/shared/utils/media/hltb";
import {formatMinutes} from "@/shared/utils/formatting/number";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {extractYear, formatDate} from "@/shared/utils/formatting/date";
import {gamesDefinition} from "@/shared/media-definitions/games.definition";
import type {MediaDetailsProps} from "@/client/components/media/media-config.types";
import {MediaUnderItem, MediaUnderRating, MediaInfoGridItem, UpComingAlert} from "@/client/components/media/base/MediaDetailsComps";


type GamesDetailsProps = MediaDetailsProps<typeof MediaType.GAMES>;


const gamesProgressTiming = gamesDefinition.progress.timing;


export const GamesOverTitle = ({ mediaType, media }: GamesDetailsProps) => {
    const developers = media.companies ? media.companies.filter((c) => c.developer) : [];

    return (
        <>
            {developers.slice(0, 3).map((dev) =>
                <Badge key={dev.id} variant="overlay">
                    <Link to="/details/$mediaType/$category/$name" params={{ mediaType, category: "creator", name: dev.name }}>
                        {dev.name}
                    </Link>
                </Badge>
            )}
        </>
    );
};


export const GamesUnderTitle = ({ media }: GamesDetailsProps) => {
    return (
        <>
            <MediaUnderRating
                divisor={10}
                voteCount={media.voteCount}
                voteAverage={media.voteAverage}
            />
            <MediaUnderItem icon={Calendar}>
                {extractYear(media.releaseDate)}
            </MediaUnderItem>
            <MediaUnderItem icon={Clock}>
                {formatMinutes(media.hltbMainTime ? (media.hltbMainTime * gamesProgressTiming.minutesPerInputUnit) : null, { onlyHours: true })}
            </MediaUnderItem>
        </>
    );
};


export const GamesInfoGrid = ({ mediaType, media }: GamesDetailsProps) => {
    const { isAnonymous } = useAuth();
    
    const { isFetching } = useQuery(orpc.media.checkGameHltb.queryOptions({
        input: { mediaType: MediaType.GAMES, mediaId: media.id },
        enabled: !isAnonymous && shouldCheckGameHltb(media),
        queryKey: [
            ...orpc.media.checkGameHltb.queryKey({ input: { mediaType: MediaType.GAMES, mediaId: media.id } }),
            media.hltbLastCheckedAt,
        ],
        queryFn: async ({ client, signal }) => {
            const data = await rpc.media.checkGameHltb({ mediaType: MediaType.GAMES, mediaId: media.id }, { signal });
            client.setQueryData(
                orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.GAMES, mediaId: media.id } }),
                (oldData) => (oldData?.mediaType === MediaType.GAMES ? { ...oldData, media: { ...oldData.media, ...data } } : oldData),
            );
            return data;
        },
    }));

    const publishers = media.companies ? media.companies.filter((c) => c.publisher) : [];
    const developers = media.companies ? media.companies.filter((c) => c.developer) : [];

    return (
        <>
            <MediaInfoGridItem label="Developed By">
                {developers.length > 0 ?
                    developers.slice(0, 3).map((dev) =>
                        <Link key={dev.name} to="/details/$mediaType/$category/$name" params={{ mediaType, category: "creator", name: dev.name }}>
                            <div>{dev.name}</div>
                        </Link>
                    )
                    : DEFAULT_DASH_FALLBACK
                }
            </MediaInfoGridItem>
            <MediaInfoGridItem label="Published By">
                {publishers.length > 0 ?
                    publishers.slice(0, 3).map((pub) =>
                        <Link key={pub.name} to="/details/$mediaType/$category/$name" params={{ mediaType, category: "publisher", name: pub.name }}>
                            <div>{pub.name}</div>
                        </Link>
                    )
                    : DEFAULT_DASH_FALLBACK
                }
            </MediaInfoGridItem>
            <MediaInfoGridItem label="Release Date">
                {formatDate(media.releaseDate)}
            </MediaInfoGridItem>
            <MediaInfoGridItem label="Perspective">
                {media.playerPerspective ?
                    <Link to="/details/$mediaType/$category/$name" params={{ mediaType, category: "perspective", name: media.playerPerspective }}>
                        {media.playerPerspective}
                    </Link>
                    : DEFAULT_DASH_FALLBACK
                }
            </MediaInfoGridItem>
            <MediaInfoGridItem label="Engine">
                {media.gameEngine ?
                    <Link to="/details/$mediaType/$category/$name" params={{ mediaType, category: "engine", name: media.gameEngine }}>
                        {media.gameEngine}
                    </Link>
                    : DEFAULT_DASH_FALLBACK
                }
            </MediaInfoGridItem>
            <MediaInfoGridItem label="HLTB Main">
                {isFetching
                    ? <Spinner aria-label="Loading HLTB times"/>
                    : formatMinutes(media.hltbMainTime ? media.hltbMainTime * gamesProgressTiming.minutesPerInputUnit : null, { onlyHours: true })
                }
            </MediaInfoGridItem>
            <MediaInfoGridItem label="HLTB Main & Extra">
                {isFetching
                    ? <Spinner aria-label="Loading HLTB times"/>
                    : formatMinutes(media.hltbMainAndExtraTime ? media.hltbMainAndExtraTime * gamesProgressTiming.minutesPerInputUnit : null, { onlyHours: true })
                }
            </MediaInfoGridItem>
            <MediaInfoGridItem label="HLTB 100%">
                {isFetching
                    ? <Spinner aria-label="Loading HLTB times"/>
                    : formatMinutes(media.hltbTotalCompleteTime ? media.hltbTotalCompleteTime * gamesProgressTiming.minutesPerInputUnit : null, { onlyHours: true })
                }
            </MediaInfoGridItem>
        </>
    );
};


export const GamesUpComingAlert = ({ media }: GamesDetailsProps) => {
    return (
        <UpComingAlert
            title="Game Release"
            dateString={media.releaseDate}
        />
    );
};
