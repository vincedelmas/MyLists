import {Link} from "@tanstack/react-router";
import type {MediaType} from "@/shared/utils/enums";
import {Badge} from "@/client/components/ui/badge";
import {MediaDetails} from "@/client/react-query/query.options.types";
import {MediaSectionTitle} from "@/client/components/media/base/MediaDetailsComps";


interface MediaSynopsisProps {
    media: MediaDetails;
    mediaType: MediaType;
}


export const MediaSynopsis = ({ media, mediaType }: MediaSynopsisProps) => {
    return (
        <div className="space-y-4">
            <section>
                <MediaSectionTitle title="Synopsis"/>
                <p className="text-foreground leading-relaxed text-base">
                    {media.synopsis}
                </p>
                {("tagline" in media && media.tagline) &&
                    <blockquote className="text-muted-foreground mt-2 italic">
                        — {media.tagline}
                    </blockquote>
                }
            </section>

            <section className="flex flex-wrap gap-2">
                {media.genres.map((genre) =>
                    <Badge key={genre.id} variant="overlay">
                        <Link to="/details/$mediaType/$category/$name" params={{ mediaType, category: "genre", name: genre.name }}>
                            {genre.name}
                        </Link>
                    </Badge>
                )}
            </section>
        </div>
    );
};
