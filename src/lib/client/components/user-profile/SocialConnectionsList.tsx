import {UserX} from "lucide-react";
import {Link} from "@tanstack/react-router";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {toast} from "@/lib/client/components/ui/toast";
import {Button} from "@/lib/client/components/ui/button";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {PrivacyType, SocialState} from "@/lib/utils/enums";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {ProfileIcon} from "@/lib/client/components/general/ProfileIcon";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {FollowButton} from "@/lib/client/components/user-profile/FollowButton";
import {useRemoveFollowerMutation} from "@/lib/client/react-query/query-mutations/user.mutations";


interface SocialConnectionUser {
    id: number;
    username: string;
    privacy: PrivacyType;
    image: string | null;
    myFollowStatus: SocialState | null;
}

interface SocialConnectionsListProps {
    kind: "followers" | "follows";
    profileOwner: string;
    users: SocialConnectionUser[];
    pagination: { page: number; totalPages: number };
    onChangePage: (page: number) => void;
}


export const SocialConnectionsList = ({ kind, profileOwner, users, pagination, onChangePage }: SocialConnectionsListProps) => {
    const { currentUser } = useAuth();
    const isFollowers = kind === "followers";
    const isViewingOwnProfile = currentUser?.name === profileOwner;

    const subtitle = isFollowers
        ? (isViewingOwnProfile ? "People who subscribe to your updates." : `People following ${profileOwner}`)
        : (isViewingOwnProfile ? "People you subscribe to their updates." : `People followed by ${profileOwner}`);

    return (
        <div className="flex flex-col mx-auto mb-8 pt-6">
            <header>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    {isFollowers ? "Followers" : "Follows"}
                </h2>
                <p className="text-sm text-muted-foreground">
                    {subtitle}
                </p>
            </header>
            <div className="mt-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {users.map((socialUser) =>
                        <SocialUserCard
                            key={socialUser.id}
                            socialUser={socialUser}
                            profileOwner={profileOwner}
                            currentUserName={currentUser?.name}
                            isViewingOwnProfile={isViewingOwnProfile}
                            allowRemove={isFollowers && isViewingOwnProfile}
                        />
                    )}
                </div>

                <Pagination
                    currentPage={pagination.page}
                    totalPages={pagination.totalPages}
                    onChangePage={onChangePage}
                />

                {users.length === 0 &&
                    <div className="flex flex-col items-center justify-center pt-20 text-center">
                        <EmptyState icon={UserX} message={isFollowers ? "No Followers Found." : "No Follows Found."}/>
                    </div>
                }
            </div>
        </div>
    );
};


interface SocialUserCardProps {
    allowRemove: boolean;
    profileOwner: string;
    currentUserName?: string;
    isViewingOwnProfile: boolean;
    socialUser: SocialConnectionUser;
}


function SocialUserCard({ socialUser, currentUserName, profileOwner, isViewingOwnProfile, allowRemove }: SocialUserCardProps) {
    const confirm = useConfirm();
    const isMe = currentUserName === socialUser.username;
    const removeMutation = useRemoveFollowerMutation(profileOwner);

    const handleRemoveFollower = async () => {
        if (!await confirm({
            confirmLabel: "Remove",
            variant: "destructive",
            title: "Remove Follower?",
            description: <span><b>{socialUser.username}</b> will no longer follow you.</span>,
        })) return;

        removeMutation.mutate({ data: { followerId: socialUser.id } }, {
            onSuccess: () => toast.add({ title: "Follower removed!", type: "success" }),
        });
    };

    return (
        <div className="flex flex-col justify-between rounded-xl border p-4">
            <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                    <div className="relative">
                        <ProfileIcon
                            className="size-13"
                            fallbackSize="text-lg"
                            user={{ name: socialUser.username, image: socialUser.image }}
                        />
                        <div
                            title={`Privacy: ${socialUser.privacy}`}
                            className="absolute -bottom-1 -right-1 rounded-full border bg-background p-0.5"
                        >
                            <div className="rounded-full bg-background p-0.5">
                                <PrivacyIcon type={socialUser.privacy}/>
                            </div>
                        </div>
                    </div>
                    <div>
                        <Link to="/profile/$username" params={{ username: socialUser.username }}>
                            <h3 className="font-medium leading-none text-foreground hover:text-brand">
                                {socialUser.username}
                            </h3>
                        </Link>
                        <p className="mt-1 text-xs capitalize text-muted-foreground">
                            {socialUser.privacy} Profile
                        </p>
                    </div>
                </div>
            </div>

            <div className="mt-5 flex gap-2">
                {!currentUserName &&
                    <Button variant="outline" className="flex-1" disabled>
                        Log-In to Follow
                    </Button>
                }

                {currentUserName && (isMe ?
                    <Button variant="secondary" className="flex-1" disabled>
                        You
                    </Button>
                    :
                    <div className="flex w-full gap-2">
                        <FollowButton
                            targetUserId={socialUser.id}
                            profileUsername={profileOwner}
                            className="w-auto flex-1 font-medium"
                            followStatus={socialUser.myFollowStatus}
                            followLabel={isViewingOwnProfile ? "Follow Back" : "Follow"}
                        />
                        {allowRemove &&
                            <LoadingButton
                                size="icon"
                                variant="outline"
                                title="Remove Follower"
                                onClick={handleRemoveFollower}
                                icon={<UserX className="size-4"/>}
                                isLoading={removeMutation.isPending}
                                className="shrink-0 hover:border-transparent hover:bg-destructive/30 hover:text-foreground"
                            />
                        }
                    </div>
                )}
            </div>
        </div>
    );
}
