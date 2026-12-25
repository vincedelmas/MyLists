import {Suspense} from "react";
import {ExternalLink, Plus} from "lucide-react";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {capitalize} from "@/lib/utils/formatting/text";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {Card, CardContent} from "@/lib/client/components/ui/card";
import {MediaHero} from "@/lib/client/components/media/base/MediaHero";
import {mediaTypeMediaIdSchema, parseRouteParams} from "@/lib/schemas";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {LockedContent} from "@/lib/client/components/general/LockedContent";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {MediaSynopsis} from "@/lib/client/components/media/base/MediaSynopsis";
import {MediaCardShelf} from "@/lib/client/components/media/base/MediaCardShelf";
import {MediaComponent} from "@/lib/client/components/media/base/MediaComponent";
import {RefreshAndEdit} from "@/lib/client/components/media/base/RefreshAndEdit";
import {UserMediaDetails} from "@/lib/client/components/media/base/UserMediaDetails";
import {CollectionsLists} from "@/lib/client/components/media/base/CollectionsLists";
import {MediaFollowsSection} from "@/lib/client/components/media/base/MediaFollowsSection";
import {MediaCommunityActivity} from "@/lib/client/components/media/base/MediaCommunityActivity";
import {DisabledMediaListNotice} from "@/lib/client/components/media/base/DisabledMediaListNotice";
import {MediaCommunityCollections} from "@/lib/client/components/media/base/MediaCommunityCollections";
import {useAddMediaToListMutation} from "@/lib/client/react-query/query-mutations/user-media.mutations";
import {mediaCommunityActivityOptions, mediaCommunityCollectionsOptions, mediaDetailsOptions} from "@/lib/client/react-query/query-options";


export const Route = createFileRoute("/_main/_viewer/details/$mediaType/$mediaId/")({
    params: parseRouteParams(mediaTypeMediaIdSchema),
    context: ({ params: { mediaType, mediaId } }) => ({
        mediaDetailsQueryOptions: mediaDetailsOptions(mediaType, mediaId),
        communityCollectionsQueryOptions: mediaCommunityCollectionsOptions(mediaId, mediaType),
        communityActivityQueryOptions: mediaCommunityActivityOptions(mediaId, mediaType, { page: 1, perPage: 8 }),
    }),
    loader: async ({ context }) => {
        void context.queryClient.query(context.communityActivityQueryOptions).catch(() => {
        });
        void context.queryClient.query(context.communityCollectionsQueryOptions).catch(() => {
        });
        const { media } = await context.queryClient.query({ ...context.mediaDetailsQueryOptions, staleTime: "static" });
        return { title: media.name };
    },
    component: MediaDetailsPage,
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `${loaderData.title} - MyLists` }] : [],
    }),
});


function MediaDetailsPage() {
    const { currentUser, isAnonymous } = useAuth();
    const { mediaType, mediaId } = Route.useParams();
    const addMediaToListMutation = useAddMediaToListMutation();
    const { mediaDetailsQueryOptions, communityCollectionsQueryOptions, communityActivityQueryOptions } = Route.useRouteContext();

    const isMediaTypeActive = resolveMediaTypeActive(currentUser?.settings, mediaType);
    const { media, userMedia, followsData, similarMedia } = useSuspenseQuery(mediaDetailsQueryOptions).data;

    const mediaKey = `${mediaType}-${media.id}`;

    const handleAddMediaToUser = () => {
        addMediaToListMutation.mutate({ data: { mediaType, mediaId: media.id } });
    };

    return (
        <>
            <MediaHero
                media={media}
                mediaType={mediaType}
            />
            <div className="grid grid-cols-12 gap-8 mx-auto px-4 py-2 max-sm:py-0 max-lg:grid-cols-1">
                <div className="col-span-8 space-y-8 max-lg:col-span-1 max-lg:order-2">
                    <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-6 border-y border-brand/30">
                        <MediaComponent
                            media={media}
                            name="infoGrid"
                            mediaType={mediaType}
                        />
                    </section>

                    <MediaSynopsis
                        media={media}
                        mediaType={mediaType}
                    />

                    <MediaComponent
                        media={media}
                        key={`extraSections-${mediaKey}`}
                        name="extraSections"
                        mediaType={mediaType}
                    />

                    <MediaCardShelf
                        step={5}
                        key={`similarMedia-${mediaKey}`}
                        items={similarMedia}
                        mediaType={mediaType}
                        title={`Similar ${capitalize(mediaType)}`}
                    />

                    <Suspense>
                        <MediaCommunityActivity
                            mediaId={mediaId}
                            mediaType={mediaType}
                            queryOptions={communityActivityQueryOptions}
                        />
                    </Suspense>

                    <Suspense>
                        <MediaCommunityCollections
                            queryOptions={communityCollectionsQueryOptions}
                        />
                    </Suspense>
                </div>
                <div className="col-span-4 space-y-6 max-lg:col-span-1 max-lg:order-1">
                    <div className="space-y-6 max-lg:grid max-lg:grid-cols-2 max-md:grid-cols-1 max-lg:gap-6">
                        <div className="space-y-6 max-lg:mb-0">
                            {!isAnonymous &&
                                <RefreshAndEdit
                                    key={`refreshAndEdit-${mediaKey}`}
                                    mediaId={media.id}
                                    mediaType={mediaType}
                                    isManual={!media.providerData}
                                    lastUpdate={media.lastApiUpdate}
                                />
                            }

                            <MediaComponent
                                media={media}
                                name="upComingAlert"
                                mediaType={mediaType}
                            />

                            {media.providerData ?
                                <a
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    href={media.providerData.url}
                                    className={buttonVariants({ size: "lg", variant: "tame", className: "w-full" })}
                                >
                                    View on {media.providerData.name} <ExternalLink/>
                                </a>
                                :
                                <Button size="lg" variant="tame" className="w-full" disabled={true}>
                                    Book Added Manually
                                </Button>
                            }

                            {userMedia && isMediaTypeActive ?
                                <UserMediaDetails
                                    media={media}
                                    key={`userMedia-${mediaKey}`}
                                    mediaType={mediaType}
                                    userMedia={userMedia}
                                />
                                :
                                isAnonymous ?
                                    <LockedContent
                                        variant="inline"
                                        showAuthButtons={true}
                                        isAnonymous={isAnonymous}
                                        title="Want to track your progress?"
                                        description="Log-in or register to add this media to your list, track your
                                        progress, add ratings, comments, tags and more."
                                    />
                                    :
                                    !isMediaTypeActive ?
                                        <DisabledMediaListNotice
                                            mediaType={mediaType}
                                        />
                                        :
                                        <Card>
                                            <CardContent className="text-center space-y-4">
                                                <div className="space-y-3">
                                                    <h3 className="text-lg font-semibold text-foreground">
                                                        Are you interested in this?
                                                    </h3>
                                                    <p className="text-sm text-muted-foreground">
                                                        Add this {mediaType} to your list to track your progress.
                                                    </p>
                                                </div>
                                                <LoadingButton
                                                    className="w-full"
                                                    onClick={handleAddMediaToUser}
                                                    icon={<Plus data-icon="inline-start"/>}
                                                    isLoading={addMediaToListMutation.isPending}
                                                >
                                                    Add to List
                                                </LoadingButton>
                                            </CardContent>
                                        </Card>
                            }
                            <CollectionsLists
                                mediaId={media.id}
                                mediaType={mediaType}
                                isAnonymous={isAnonymous}
                            />
                        </div>

                        <MediaFollowsSection
                            mediaType={mediaType}
                            isAnonymous={isAnonymous}
                            followsData={followsData}
                        />
                    </div>
                </div>
            </div>
        </>
    );
}
