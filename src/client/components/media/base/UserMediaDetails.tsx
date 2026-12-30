import {Activity, type ComponentType, useId, useState} from "react";
import {MediaType} from "@/shared/utils/enums";
import {useAuth} from "@/client/hooks/use-auth";
import {Ellipsis, Image, Trash} from "lucide-react";
import {Card} from "@/client/components/ui/card";
import {Badge} from "@/client/components/ui/badge";
import {Button} from "@/client/components/ui/button";
import {Switch} from "@/client/components/ui/switch";
import {requestConfirm} from "@/client/hooks/use-confirm";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";
import {Separator} from "@/client/components/ui/separator";
import type {UserMedia} from "@/client/rpc/types";
import {orpc} from "@/client/rpc/client";
import {useQuery, useQueryClient} from "@tanstack/react-query";
import {mediaConfig} from "@/client/components/media/media-config";
import {TagsLists} from "@/client/components/media/base/TagsLists";
import {UpdateStatus} from "@/client/components/media/base/UpdateStatus";
import {UpdateComment} from "@/client/components/media/base/UpdateComment";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {HistoryDetails} from "@/client/components/media/base/HistoryDetails";
import {UpdateFavorite} from "@/client/components/media/base/UpdateFavorite";
import {AutoSaveFeedback} from "@/client/components/general/AutoSaveFeedback";
import {Field, FieldLabel, FieldDescription} from "@/client/components/ui/field";
import {BacklogModeSystem} from "@/client/components/media/base/BacklogModeSystem";
import {CustomCoverTabContent} from "@/client/components/media/base/CustomCoverTab";
import {Tabs, TabsContent, TabsList, TabsTrigger} from "@/client/components/ui/tabs";
import type {MediaCustomTabExtraProps, MediaUserDetailsProps} from "@/client/components/media/media-config.types";
import {DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger} from "@/client/components/ui/dropdown-menu";
import {
    useRemoveMediaFromListMutation,
    useUpdateCustomCoverMutation,
    useUpdateUserMediaMutation,
    useUpdateUserMediaNotificationsMutation
} from "@/client/rpc/mutations/user-media.mutations";


const addedDateFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });


interface UserMediaDetailsProps {
    preview?: boolean;
    mediaType: MediaType;
    userMedia: UserMedia;
    source?: "list_dialog" | "details";
    media: MediaUserDetailsProps<MediaType>["media"] & {
        name?: string;
        authors?: { name: string }[];
    };
}


export const UserMediaDetails = ({ userMedia, mediaType, media, preview = false, source = "details" }: UserMediaDetailsProps) => {
    const notificationId = useId();
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();
    const [backlogDate, setBacklogDate] = useState("");
    const [backlogMode, setBacklogMode] = useState(false);
    const [activeTab, setActiveTab] = useState("progress");
    const config = mediaConfig[mediaType];
    const SpecificDetailsComponent = config.mediaUserDetails as ComponentType<MediaUserDetailsProps<MediaType>>;
    const CustomTabExtra = config.customTabExtra as ComponentType<MediaCustomTabExtraProps<MediaType>> | undefined;
    const displayTitle = (config.getDisplayTitle as ((m: { name?: string }, um: UserMedia) => string | undefined) | undefined)?.(media, userMedia) ?? media.name;

    const removeMediaFromListMutation = useRemoveMediaFromListMutation(mediaType, userMedia.mediaId);
    const notificationsMutation = useUpdateUserMediaNotificationsMutation(mediaType, userMedia.mediaId);
    const history = useQuery(orpc.userMedia.getHistory.queryOptions({
        input: { mediaType, mediaId: userMedia.mediaId },
        enabled: !preview,
    })).data;
    const updateCustomCoverMutation = useUpdateCustomCoverMutation(mediaType, userMedia.mediaId, { noErrorToast: true });

    const updateUserMediaMutation = useUpdateUserMediaMutation(mediaType, userMedia.mediaId, {
        source,
        backlogMode,
        loggedAt: backlogMode ? backlogDate : undefined,
    });

    const handleRemoveMediaFromList = async () => {
        if (!await requestConfirm({
            variant: "destructive",
            confirmLabel: "Remove",
            title: `Remove this ${mediaType}?`,
            description: `This ${mediaType} will be removed from your list.`,
        })) return;

        removeMediaFromListMutation.mutate({ mediaType, mediaId: userMedia.mediaId }, {
            onSuccess: () => {
                queryClient.removeQueries({ queryKey: orpc.userMedia.getHistory.queryKey({ input: { mediaType, mediaId: userMedia.mediaId } }) });
            },
        });
    };

    return (
        <Tabs value={activeTab} onValueChange={setActiveTab} render={<Card className="w-full bg-popover p-3"/>}>
            <header className="flex items-center justify-between gap-3 px-2 pt-1">
                <div className="min-w-0">
                    <h3 className="text-base leading-snug font-semibold">
                        Your Activity
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                        In your list since{" "}
                        {userMedia.addedAt ? addedDateFormatter.format(dateFromUTCInput(userMedia.addedAt)) : DEFAULT_DASH_FALLBACK}.
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                    <UpdateFavorite
                        disabled={backlogMode}
                        isFavorite={userMedia.favorite}
                        updateFavorite={updateUserMediaMutation}
                    />
                    <DropdownMenu>
                        <DropdownMenuTrigger render={<Button size="icon-sm" variant="hover"/>}>
                            <Ellipsis/>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuGroup>
                                <DropdownMenuItem onClick={() => setActiveTab("custom")}>
                                    <Image data-icon="inline-start"/> Customize
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    variant="destructive"
                                    disabled={removeMediaFromListMutation.isPending} onClick={handleRemoveMediaFromList}
                                >
                                    <Trash data-icon="inline-start"/> Remove from your list
                                </DropdownMenuItem>
                            </DropdownMenuGroup>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </header>

            <TabsList className="-mt-2">
                <TabsTrigger value="progress" className="px-2.5">
                    Progress
                </TabsTrigger>
                <TabsTrigger value="history" className="px-2.5">
                    History{" "}
                    <Badge variant="secondary" className="h-4 rounded px-1.5 text-[10px]">
                        {history?.length ?? 0}
                    </Badge>
                </TabsTrigger>
                <TabsTrigger value="custom" className="px-2.5">
                    Custom
                </TabsTrigger>
            </TabsList>

            <TabsContent value="progress" keepMounted className="space-y-2 px-2 mt-1">
                <Activity mode={activeTab === "progress" ? "visible" : "hidden"}>
                    <BacklogModeSystem
                        date={backlogDate}
                        enabled={backlogMode}
                        onDateChange={setBacklogDate}
                        onEnabledChange={setBacklogMode}
                        disabled={updateUserMediaMutation.isPending}
                    />

                    <div className={(backlogMode && !backlogDate) ? "pointer-events-none opacity-40 space-y-2" : "space-y-2"}>
                        <UpdateStatus
                            mediaType={mediaType}
                            status={userMedia.status}
                            updateStatus={updateUserMediaMutation}
                        />
                        <SpecificDetailsComponent
                            media={media}
                            mediaType={mediaType}
                            userMedia={userMedia}
                            backlogMode={backlogMode}
                            updateUserMediaMutation={updateUserMediaMutation}
                        />
                    </div>

                    <UpdateComment
                        disabled={backlogMode}
                        content={userMedia.comment}
                        updateComment={updateUserMediaMutation}
                    />

                    <div className={backlogMode ? "pointer-events-none opacity-40" : ""}>
                        <TagsLists
                            mediaType={mediaType}
                            mediaId={userMedia.mediaId}
                            tags={userMedia.tags}
                        />
                    </div>
                </Activity>
            </TabsContent>

            <TabsContent value="custom" keepMounted className="flex flex-col gap-4 overflow-y-auto scrollbar-thin max-h-120 py-1">
                <Activity mode={activeTab === "custom" ? "visible" : "hidden"}>
                    {getMediaDefinition(mediaType).releaseNotifications &&
                        <Field orientation="horizontal" data-disabled={preview}>
                            <div className="flex flex-col gap-1">
                                <FieldLabel htmlFor={notificationId}>
                                    Release notifications
                                </FieldLabel>
                                <FieldDescription>
                                    {currentUser?.settings.find(s => s.mediaType === mediaType)?.releaseNotificationsEnabled === false
                                        ? "Release notifications for this media type are paused in your Settings. " +
                                        "This preference will apply when you enable them."
                                        : "Notify me about upcoming releases for this title."}
                                </FieldDescription>
                            </div>
                            <AutoSaveFeedback mutation={notificationsMutation} acknowledged={true} disabled={preview}>
                                {saveDisabled => (
                                    <Switch
                                        id={notificationId}
                                        disabled={saveDisabled}
                                        checked={userMedia.releaseNotificationsEnabled}
                                        onCheckedChange={(releaseNotificationsEnabled) => notificationsMutation.mutate({
                                            mediaType,
                                            mediaId: userMedia.mediaId,
                                            releaseNotificationsEnabled,
                                        })}
                                    />
                                )}
                            </AutoSaveFeedback>
                        </Field>
                    }

                    {CustomTabExtra &&
                        <>
                            <CustomTabExtra
                                disabled={preview}
                                userMedia={userMedia}
                            />
                            <Separator className="mx-4 w-auto"/>
                        </>
                    }

                    <CustomCoverTabContent
                        disabled={preview}
                        mediaType={mediaType}
                        userMedia={userMedia}
                        mediaName={displayTitle}
                        onUpdateMutation={updateCustomCoverMutation}
                        authors={media.authors?.map(author => author.name).join(", ")}
                    />
                </Activity>
            </TabsContent>

            <TabsContent value="history" className="overflow-y-auto scrollbar-thin max-h-92 px-2">
                <HistoryDetails
                    mediaType={mediaType}
                    history={history ?? []}
                    mediaId={userMedia.mediaId}
                />
            </TabsContent>

            <footer className="mx-2 flex items-center justify-end gap-3 border-t mt-1 pt-2 text-[10px] text-muted-foreground">
                {activeTab === "custom"
                    ? "Custom changes need saving"
                    : "Changes save automatically"
                }
            </footer>
        </Tabs>
    );
};
