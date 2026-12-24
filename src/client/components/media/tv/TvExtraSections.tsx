import {TvMediaType} from "@/shared/utils/enums";
import {zeroPad} from "@/shared/utils/formatting/number";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {MediaDetailsProps} from "@/client/components/media/media-config.types";
import {MediaActorsSection, MediaExtraGrid, MediaSectionTitle} from "@/client/components/media/base/MediaDetailsComps";


export const TvExtraSections = ({ mediaType, media }: MediaDetailsProps<TvMediaType>) => {
    const episodeUnit = getMediaDefinition(mediaType).progress.unit!;

    return (
        <>
            <MediaActorsSection
                mediaType={mediaType}
                actors={media.actors}
            />
            {(media.epsPerSeason && media.epsPerSeason.length > 0) &&
                <section>
                    <MediaSectionTitle title="Season Breakdown">
                        {media.totalEpisodes} {episodeUnit.long}
                    </MediaSectionTitle>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 overflow-y-auto scrollbar-thin max-h-68">
                        {media.epsPerSeason.map((s) =>
                            <MediaExtraGrid
                                key={`season-${s.season}`}
                                name={`Season ${s.season}`}
                                initials={`S${zeroPad(s.season)}`}
                                subname={`${s.episodes} ${episodeUnit.long}`}
                            />
                        )}
                    </div>
                </section>
            }
        </>
    );
};
