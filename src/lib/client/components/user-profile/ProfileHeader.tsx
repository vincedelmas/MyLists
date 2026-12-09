import {Link} from "@tanstack/react-router";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {formatDate} from "@/lib/utils/formatting/date";
import {capitalize} from "@/lib/utils/formatting/text";
import {Button} from "@/lib/client/components/ui/button";
import {calculateMediaLevel} from "@/lib/utils/media/level";
import {useBreakpoint} from "@/lib/client/hooks/use-breakpoint";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {ArrowRight, CalendarDays, InfoIcon, Users, X} from "lucide-react";
import {ProfileIcon} from "@/lib/client/components/general/ProfileIcon";
import {FollowButton} from "@/lib/client/components/user-profile/FollowButton";
import {ProfileHeaderOptionsType, UserDataType} from "@/lib/types/query.options.types";
import {Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger} from "@/lib/client/components/ui/popover";


interface ProfileHeaderProps {
    profileUser: UserDataType;
    showUsernameNotice: boolean;
    onDismissUsernameNotice: () => void;
    social: ProfileHeaderOptionsType["social"];
}


export const ProfileHeader = ({ profileUser, social, showUsernameNotice, onDismissUsernameNotice }: ProfileHeaderProps) => {
    const { currentUser } = useAuth();
    const isConnected = (!!currentUser);
    const isBelowSm = useBreakpoint("sm");
    const isCurrent = (currentUser?.id === profileUser.id);
    const profileLevel = Math.floor(calculateMediaLevel(profileUser.userMediaSettings
        .reduce((acc, cur) => cur.active ? acc + cur.timeSpent : acc, 0)
    ));

    return (
        <div className="relative mb-20 w-screen left-1/2 right-1/2 ml-[-50vw] mr-[-50vw] max-sm:mb-2">
            <div className="relative h-64 w-full overflow-hidden bg-muted max-sm:h-42">
                <div className="absolute inset-0 z-10 bg-linear-to-t from-black to-transparent opacity-20"/>
                <img
                    alt="Cover"
                    src={profileUser.backgroundImage}
                    className="w-full h-full object-cover opacity-80"
                />
            </div>

            {isBelowSm ?
                <div className="relative z-20 flex flex-col justify-center items-center gap-3 -mt-15">
                    <div className="relative">
                        <ProfileIcon
                            fallbackSize="text-4xl"
                            className="size-26 border-4 border-background shadow-2xl"
                            user={{ name: profileUser.name, image: profileUser.image }}
                        />
                        <div className="absolute -bottom-2 left-12 w-18 h-7 z-20 flex items-center justify-center
                        rounded-full border-4 border-background bg-primary/70 text-xs font-bold text-primary-foreground shadow-lg">
                            Lvl. {profileLevel}
                        </div>
                    </div>
                    <div className="flex flex-col mb-1 px-4">
                        <div className="flex items-center gap-3">
                            <Link to="/profile/$username" params={{ username: profileUser.name }}>
                                <h1 className="text-3xl font-bold mb-1 max-sm:text-2xl max-sm:wrap-break-word">
                                    {profileUser.name}
                                </h1>
                            </Link>
                            <p title={`${capitalize(profileUser.privacy)} account`}>
                                <PrivacyIcon type={profileUser.privacy} className="size-3.5"/>
                            </p>
                            {(isCurrent && showUsernameNotice) &&
                                <UsernameNotice
                                    username={profileUser.name}
                                    onDismiss={onDismissUsernameNotice}
                                />
                            }
                        </div>
                        <div className="flex flex-wrap items-center justify-start text-sm gap-x-4 gap-y-1 text-muted-foreground">
                            <span className="flex items-center gap-1">
                                <CalendarDays className="size-4"/>{" "}
                                Joined {formatDate(profileUser.createdAt)}
                            </span>
                            <Link to="/profile/$username/follows" params={{ username: profileUser.name }}>
                                <span className="flex items-center gap-1">
                                    <Users className="size-4"/>{" "}
                                    {social.followsCount} Follows
                                </span>
                            </Link>
                            <Link to="/profile/$username/followers" params={{ username: profileUser.name }}>
                                <span className="flex items-center gap-1">
                                    <Users className="size-4"/>{" "}
                                    {social.followersCount} Followers
                                </span>
                            </Link>
                        </div>
                    </div>
                    {(!isCurrent && isConnected) &&
                        <FollowButton
                            targetUserId={social.followId}
                            profileUsername={profileUser.name}
                            followStatus={social.followStatus?.status}
                        />
                    }
                </div>
                :
                <div className="absolute -bottom-16 left-0 right-0 z-20 max-sm:px-8">
                    <div className="max-w-7xl mx-auto flex flex-row items-end gap-6 pl-8 max-sm:flex-col">
                        <div className="relative group">
                            <ProfileIcon
                                fallbackSize="text-4xl"
                                className="size-32 border-4 border-background shadow-2xl"
                                user={{ name: profileUser.name, image: profileUser.image }}
                            />
                            <div className="absolute -bottom-2 -right-2 w-18 h-7 z-20 flex items-center justify-center
                            rounded-full font-bold text-xs bg-primary text-primary-foreground border-4 border-background shadow-lg">
                                Lvl. {profileLevel}
                            </div>
                        </div>

                        <div className="flex-1 mb-1">
                            <div className="flex items-center gap-3">
                                <Link to="/profile/$username" params={{ username: profileUser.name }}>
                                    <h1 className="text-3xl font-bold mb-1">
                                        {profileUser.name}
                                    </h1>
                                </Link>
                                <p title={`${capitalize(profileUser.privacy)} account`}>
                                    <PrivacyIcon type={profileUser.privacy} className="size-4"/>
                                </p>
                                {(isCurrent && showUsernameNotice) &&
                                    <UsernameNotice
                                        username={profileUser.name}
                                        onDismiss={onDismissUsernameNotice}
                                    />
                                }
                            </div>
                            <div className="text-sm flex flex-wrap items-center justify-start gap-4 text-muted-foreground">
                                <span className="flex items-center gap-1">
                                    <CalendarDays className="size-4"/>{" "}
                                    Joined {formatDate(profileUser.createdAt)}
                                </span>
                                <Link to="/profile/$username/follows" params={{ username: profileUser.name }}>
                                    <span className="flex items-center gap-1">
                                        <Users className="size-4"/>{" "}
                                        {social.followsCount} Follows
                                    </span>
                                </Link>
                                <Link to="/profile/$username/followers" params={{ username: profileUser.name }}>
                                    <span className="flex items-center gap-1">
                                        <Users className="size-4"/>{" "}
                                        {social.followersCount} Followers
                                    </span>
                                </Link>
                            </div>
                        </div>
                        <div className="mb-5 px-8">
                            {(!isCurrent && isConnected) &&
                                <FollowButton
                                    targetUserId={social.followId}
                                    profileUsername={profileUser.name}
                                    followStatus={social.followStatus?.status}
                                />
                            }
                        </div>
                    </div>
                </div>
            }
        </div>
    );
};


const UsernameNotice = ({ username, onDismiss }: { username: string; onDismiss: () => void }) => (
    <Popover open={true} onOpenChange={(_, evDetails) => evDetails.cancel()}>
        <PopoverTrigger
            render={
                <Button
                    type="button"
                    size="icon-sm"
                    variant="secondary"
                    aria-label="About your assigned username"
                />
            }
        >
            <InfoIcon aria-hidden="true"/>
        </PopoverTrigger>
        <PopoverContent align="start" className="relative w-80 max-w-[calc(100vw-2rem)] p-4 shadow-xl">
            <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                onClick={onDismiss}
                className="absolute top-2 right-2"
                aria-label="Dismiss username notice"
            >
                <X aria-hidden="true"/>
            </Button>
            <PopoverHeader className="pr-7">
                <PopoverTitle>
                    Your username is @{username}
                </PopoverTitle>
                <PopoverDescription>
                    We used your provider name to create it.
                    It may have been modified to fit MyLists or stay unique, and you can change it anytime.
                </PopoverDescription>
            </PopoverHeader>
            <Button size="sm" nativeButton={false} render={<Link to="/settings/profile"/>}>
                Change in settings
                <ArrowRight data-icon="inline-end" aria-hidden="true"/>
            </Button>
        </PopoverContent>
    </Popover>
);
