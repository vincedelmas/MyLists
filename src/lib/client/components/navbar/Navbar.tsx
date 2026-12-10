import {useRef, useState} from "react";
import {cva} from "class-variance-authority";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {toast} from "@/lib/client/components/ui/toast";
import {Badge} from "@/lib/client/components/ui/badge";
import {capitalize} from "@/lib/utils/formatting/text";
import {Link, useLocation} from "@tanstack/react-router";
import {SearchBar} from "@/lib/client/components/navbar/SearchBar";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {MyMediaMenu} from "@/lib/client/components/navbar/MyMediaMenu";
import {ProfileIcon} from "@/lib/client/components/general/ProfileIcon";
import {useOnClickOutside} from "@/lib/client/hooks/use-clicked-outside";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {Notifications} from "@/lib/client/components/navbar/Notifications";
import {CommandPalette} from "@/lib/client/components/navbar/CommandPalette";
import {useFeatureFlagMutation} from "@/lib/client/react-query/query-mutations/user.mutations";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from "@/lib/client/components/ui/dropdown-menu";
import {
    Activity,
    BarChart2,
    ChevronDown,
    Clapperboard,
    GitCompareArrows,
    Lightbulb,
    ListOrdered,
    LogOut,
    Menu,
    Settings,
    ShieldCheck,
    TrendingUp,
    Trophy,
    User,
    UsersRound,
    X,
} from "lucide-react";


const navStyle = cva("inline-flex items-center justify-center rounded-md px-4 text-sm " +
    "font-medium hover:text-brand outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none " +
    "disabled:opacity-50"
)


const mobileNavStyle = "flex min-h-24 flex-col justify-center items-center gap-2 rounded-xl p-3 text-muted-foreground outline-none " +
    "hover:text-brand focus-visible:ring-3 focus-visible:ring-ring/50";


const mobileMoreLinks = [
    { to: "/moviedle", label: "Moviedle", icon: Clapperboard },
    { to: "/which-came-first", label: "Which Came First?", icon: GitCompareArrows },
    { to: "/collections/discover", label: "Collections", icon: ListOrdered },
    { to: "/hall-of-fame", label: "Hall of Fame", icon: Trophy },
    { to: "/platform-stats", label: "Stats", icon: BarChart2 },
    { to: "/trends", label: "Trends", icon: TrendingUp },
    { to: "/features-vote", label: "Feature voting", icon: Lightbulb },
    { to: "/taste-matches", label: "Matches", icon: UsersRound, authOnly: true },
] as const;


const brandLogo = (
    <div className="flex shrink-0 items-center gap-2">
        <img alt="MyLists logo" className="size-5" src="/logo192.png"/>
        <span className="text-xl font-bold text-foreground block tracking-tight max-sm:hidden">
            MyLists
        </span>
    </div>
);


export const Navbar = () => {
    const location = useLocation();
    const featureFlagMutation = useFeatureFlagMutation();
    const { currentUser, isAnonymous, signOut } = useAuth();
    const mobileMenuRef = useRef<HTMLDivElement>(null);
    const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    useOnClickOutside(mobileMenuRef, (ev) => {
        if (!mobileMenuTriggerRef.current?.contains(ev.target as Node)) {
            setIsMobileMenuOpen(false);
        }
    });

    const logoutUser = async () => {
        try {
            await signOut();
        }
        catch {
            toast.add({ type: "error", title: "We couldn’t sign you out. Please try again." });
        }
    };

    const onFeaturesClick = async () => {
        if (!currentUser?.showUpdateModal) return;
        featureFlagMutation.mutate(undefined);
    }

    return (
        <nav className="sticky top-0 z-50 w-full bg-background border-b">
            <div className="max-w-7xl mx-auto px-4 md:px-8">
                <div className="flex items-center justify-between h-16 gap-4">
                    {isAnonymous
                        ? <Link to="/">{brandLogo}</Link>
                        : <Link to="/profile/$username" params={{ username: currentUser.name }}>{brandLogo}</Link>
                    }

                    <div className="flex-1 max-w-md z-50 block max-lg:hidden">
                        <SearchBar/>
                    </div>

                    <div className="flex items-center gap-1 max-lg:hidden">
                        <DropdownMenu>
                            <DropdownMenuTrigger className={navStyle()}>
                                Community
                                <ChevronDown className="ml-2 size-3 opacity-70"/>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent className="w-fit" align="end">
                                <DropdownMenuGroup>
                                    <DropdownMenuItem render={<Link to="/moviedle"/>}>
                                        <Clapperboard className="size-3.5"/> Moviedle
                                    </DropdownMenuItem>
                                    <DropdownMenuItem render={<Link to="/which-came-first"/>}>
                                        <GitCompareArrows className="size-3.5"/> Which Came First?
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator className="mx-1"/>
                                    <DropdownMenuItem render={<Link to="/collections/discover"/>}>
                                        <ListOrdered className="size-3.5"/> Collections
                                    </DropdownMenuItem>
                                    <DropdownMenuItem render={<Link to="/hall-of-fame"/>}>
                                        <Trophy className="size-3.5"/> Hall of Fame
                                    </DropdownMenuItem>
                                    {!isAnonymous &&
                                        <DropdownMenuItem render={<Link to="/taste-matches"/>}>
                                            <UsersRound className="size-3.5"/> Taste Matches
                                        </DropdownMenuItem>
                                    }
                                </DropdownMenuGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <Link to="/platform-stats" className={navStyle()} activeProps={{ className: "text-brand" }}>
                            Stats
                        </Link>

                        <Link to="/trends" className={navStyle()} activeProps={{ className: "text-brand" }}>
                            Trends
                        </Link>
                    </div>

                    <div className="flex items-center gap-1 max-sm:gap-2">
                        {isAnonymous ?
                            <div className="flex items-center gap-2">
                                <CommandPalette/>
                                <Link to="/login" search={{ redirect: location.href }} className={buttonVariants({ variant: "ghost" })}>
                                    Login
                                </Link>
                                <Link to="/register" search={{ redirect: location.href }} className={buttonVariants()}>
                                    Register
                                </Link>
                            </div>
                            :
                            <>
                                <MyMediaMenu
                                    username={currentUser.name}
                                    triggerClassName={navStyle()}
                                    settings={currentUser.settings}
                                />

                                <CommandPalette/>

                                <Notifications/>

                                <DropdownMenu>
                                    <div className="relative">
                                        <DropdownMenuTrigger
                                            render={
                                                <Button
                                                    variant="ghost"
                                                    className="flex items-center gap-2 text-lg font-semibold px-1"
                                                />
                                            }
                                        >
                                            <ProfileIcon
                                                fallbackSize="text-base"
                                                user={{ name: currentUser.name, image: currentUser.image! }}
                                                className="size-10 hover:ring-2 hover:ring-brand"
                                            />
                                        </DropdownMenuTrigger>
                                        {currentUser.showUpdateModal &&
                                            <div className="absolute right-0 top-0">
                                                <div className="relative">
                                                    <div className="absolute rounded-full h-2 w-2 bg-brand opacity-75"/>
                                                    <div className="rounded-full h-2 w-2 bg-linear-to-r from-brand to-brand/50 animate-ping"/>
                                                </div>
                                            </div>
                                        }
                                    </div>
                                    <DropdownMenuContent align="end" className="w-56">
                                        <DropdownMenuGroup>
                                            <DropdownMenuLabel>
                                                <div className="flex items-center justify-between">
                                                    <p className="text-sm font-medium text-foreground">
                                                        {currentUser.name}
                                                    </p>
                                                    <p title={`${capitalize(currentUser.privacy)} account`}>
                                                        <PrivacyIcon type={currentUser.privacy}/>
                                                    </p>
                                                </div>
                                                <p className="text-xs text-muted-foreground truncate">
                                                    {currentUser.email}
                                                </p>
                                            </DropdownMenuLabel>
                                        </DropdownMenuGroup>
                                        <DropdownMenuSeparator/>
                                        <DropdownMenuGroup>
                                            <DropdownMenuItem render={<Link to="/profile/$username" params={{ username: currentUser.name }}/>}>
                                                <User/> Profile
                                            </DropdownMenuItem>
                                            {currentUser.capabilities.enterAdminDashboard &&
                                                <DropdownMenuItem className="hover:text-warning" render={<Link to="/admin"/>}>
                                                    <ShieldCheck className="text-warning"/>
                                                    <span className="text-warning">
                                                        Admin Panel
                                                    </span>
                                                </DropdownMenuItem>
                                            }
                                            <DropdownMenuItem render={<Link to="/features" onClick={onFeaturesClick}/>}>
                                                <div className="flex w-full items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        <Activity className="text-brand"/>
                                                        <span>News & Features</span>
                                                    </div>
                                                    {currentUser.showUpdateModal &&
                                                        <Badge className="animate-pulse text-[10px] font-bold text-primary-foreground">
                                                            NEW
                                                        </Badge>
                                                    }
                                                </div>
                                            </DropdownMenuItem>
                                        </DropdownMenuGroup>
                                        <DropdownMenuSeparator/>
                                        <DropdownMenuGroup>
                                            <DropdownMenuItem render={<Link to="/settings"/>}>
                                                <Settings/> Settings
                                            </DropdownMenuItem>
                                            <DropdownMenuItem variant="destructive" onClick={logoutUser}>
                                                <LogOut/> Logout
                                            </DropdownMenuItem>
                                        </DropdownMenuGroup>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </>
                        }

                        <button
                            ref={mobileMenuTriggerRef}
                            aria-expanded={isMobileMenuOpen}
                            aria-controls="mobile-more-menu"
                            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                            aria-label={isMobileMenuOpen ? "Close more menu" : "More"}
                            className="rounded-md p-2 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3
                            focus-visible:ring-ring/50 lg:hidden"
                        >
                            {isMobileMenuOpen
                                ? <X className="size-6"/>
                                : <Menu className="size-6"/>
                            }
                        </button>
                    </div>
                </div>

                {isMobileMenuOpen &&
                    <div
                        ref={mobileMenuRef}
                        id="mobile-more-menu"
                        className="lg:hidden absolute left-0 right-0 z-50 border-b bg-background p-4 animate-in slide-in-from-top-5"
                    >
                        <p className="px-3 text-sm font-semibold">More</p>
                        <div className="p-2 max-h-[70vh] overflow-y-auto scrollbar-thin mt-3">
                            <div className="grid grid-cols-3 gap-2">
                                {mobileMoreLinks
                                    .filter((item) => !("authOnly" in item && item.authOnly && isAnonymous))
                                    .map(({ to, label, icon: Icon }) =>
                                        <Link key={to} to={to} className={mobileNavStyle} onClick={() => setIsMobileMenuOpen(false)}>
                                            <Icon className="size-7"/>
                                            <span className="text-xs">
                                                {label}
                                            </span>
                                        </Link>
                                    )
                                }
                            </div>
                        </div>
                    </div>
                }
            </div>
        </nav>
    );
};
