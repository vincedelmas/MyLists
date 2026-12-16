import {Link} from "@tanstack/react-router";
import type {MediaType} from "@/lib/utils/enums";
import {MediaCardShelf} from "@/lib/client/components/media/base/MediaCardShelf";
import {MediaDetailsProps} from "@/lib/client/components/media/media-config.types";
import {MediaExtraGrid, MediaSectionTitle} from "@/lib/client/components/media/base/MediaDetailsComps";


export const GamesExtraSections = ({ mediaType, media }: MediaDetailsProps<typeof MediaType.GAMES>) => {
    const sortedPlatforms = [...(media.platforms ?? [])].sort((a, b) => a.name.localeCompare(b.name));

    return (
        <>
            {sortedPlatforms.length > 0 &&
                <section>
                    <MediaSectionTitle title="Game Platforms"/>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 overflow-y-auto max-h-50 scrollbar-thin">
                        {sortedPlatforms.map((plat) =>
                            <Link
                                key={plat.name}
                                to="/details/$mediaType/$category/$name"
                                params={{ mediaType, category: "platform", name: plat.name }}
                            >
                                <MediaExtraGrid
                                    clickable
                                    name={plat.name}
                                    subname="Platform"
                                    initials={plat.name.slice(0, 2)}
                                />
                            </Link>
                        )}
                    </div>
                </section>
            }
            <MediaCardShelf
                title="In The Same Series"
                mediaType={mediaType}
                items={media.collection ?? []}
            />
        </>
    );
};
