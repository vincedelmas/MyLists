import type {ReactNode} from "react";
import {MediaType} from "@/shared/utils/enums";
import {useAuth} from "@/client/hooks/use-auth";
import {Link, useLocation} from "@tanstack/react-router";
import {ActionsMenu} from "@/client/components/general/ActionsMenu";
import {supportsContinue} from "@/shared/media-definitions/definition.registry";
import {Award, CalendarDays, ChartNoAxesColumn, Crown, LibraryBig, Play, User, Zap} from "lucide-react";
import {DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator} from "@/client/components/ui/dropdown-menu";


export const QuickActions = ({ username, mediaType, children }: { username: string; mediaType?: MediaType; children?: ReactNode }) => {
    const { currentUser } = useAuth();
    const { pathname } = useLocation();
    const isCurrent = currentUser?.name === username;

    const actions = [
        {
            params: { username },
            search: { activeTab: mediaType },
            to: "/stats/$username",
            icon: ChartNoAxesColumn,
            match: `/stats/${username}`,
            label: isCurrent ? "My Stats" : "User's Stats",
        },
        ...(isCurrent ? [
            {
                icon: Play,
                label: "Continue",
                params: { username },
                to: "/lists/continue/$username",
                search: { activeTab: mediaType && supportsContinue(mediaType) ? mediaType : undefined },
                match: `/lists/continue/${username}`,
            },
            {
                icon: CalendarDays,
                to: "/release-calendar",
                label: "Release Calendar",
                match: "/release-calendar",
            },
        ] : []),
        {
            icon: User,
            params: { username },
            to: "/profile/$username",
            match: `/profile/${username}`,
            label: isCurrent ? "My Profile" : "User's Profile",
        },
        {
            icon: Zap,
            params: { username },
            to: "/activity/$username",
            match: `/activity/${username}`,
            search: { activeTab: mediaType },
            label: isCurrent ? "My Activity" : "User's Activity",
        },
        {
            icon: LibraryBig,
            params: { username },
            to: "/lists/$username",
            match: `/lists/${username}`,
            label: "Lists & collections",
        },
        {
            icon: Crown,
            params: { username },
            to: "/media-of-the-year/$username",
            match: `/media-of-the-year/${username}`,
            label: "Media of the Year",
        },
        {
            icon: Award,
            params: { username },
            to: "/achievements/$username",
            match: `/achievements/${username}`,
            label: isCurrent ? "My Achievements" : "User's Achievements",
        },
    ];

    return (
        <ActionsMenu label="Quick actions">
            {children &&
                <>
                    {children}
                    <DropdownMenuSeparator/>
                </>
            }
            <DropdownMenuGroup>
                {actions
                    .filter((action) => pathname !== action.match)
                    .map((action) =>
                        <DropdownMenuItem
                            key={action.to}
                            render={
                                <Link
                                    to={action.to}
                                    params={"params" in action ? action.params : undefined}
                                    search={"search" in action ? action.search : undefined}
                                />
                            }
                        >
                            <action.icon/>
                            <span>{action.label}</span>
                        </DropdownMenuItem>
                    )}
            </DropdownMenuGroup>
        </ActionsMenu>
    );
};
