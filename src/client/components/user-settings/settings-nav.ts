import {
    CircleUserRound,
    Download,
    LayoutGrid,
    Link2,
    Plug,
    ShieldCheck,
    SlidersHorizontal,
    Upload,
    type LucideIcon,
} from "lucide-react";


type SettingsRoutePath =
    | "/settings/profile"
    | "/settings/showcase"
    | "/settings/lists"
    | "/settings/shared-links"
    | "/settings/imports"
    | "/settings/data"
    | "/settings/security"
    | "/settings/connected-apps";


interface SettingsNavItem {
    id: string;
    label: string;
    icon: LucideIcon;
    keywords: string;
    to: SettingsRoutePath;
    paletteLabel?: string;
}


interface SettingsNavGroup {
    title: string;
    items: readonly SettingsNavItem[];
}


export const SETTINGS_NAV_GROUPS: readonly SettingsNavGroup[] = [
    {
        title: "Profile",
        items: [
            {
                id: "profile",
                icon: CircleUserRound,
                to: "/settings/profile",
                label: "Profile & Privacy",
                keywords: "settings general preferences identity username avatar banner cover images privacy",
            },
            {
                id: "showcase",
                icon: LayoutGrid,
                to: "/settings/showcase",
                label: "Profile Showcase",
                keywords: "settings customization current media profile highlights continue layout",
            },
        ],
    },
    {
        title: "Lists & Data",
        items: [
            {
                id: "lists",
                to: "/settings/lists",
                label: "Lists & Display",
                icon: SlidersHorizontal,
                keywords: "settings content lists media types activate ratings score feeling notifications view search",
            },
            {
                id: "shared-links",
                icon: Link2,
                to: "/settings/shared-links",
                label: "Shared Links",
                keywords: "settings share links secret url revoke public read-only collections dynamic tracking lists",
            },
            {
                icon: Upload,
                id: "imports",
                label: "Imports",
                to: "/settings/imports",
                keywords: "settings import json letterboxd imdb goodreads myanimelist steam mylists",
            },
            {
                id: "data",
                icon: Download,
                to: "/settings/data",
                label: "Export & Cleanup",
                keywords: "settings export json csv backup activity cleanup bulk hide history",
            },
        ],
    },
    {
        title: "Account",
        items: [
            {
                id: "security",
                icon: ShieldCheck,
                to: "/settings/security",
                label: "Security & Account",
                keywords: "settings email password security sign-in login credentials danger zone delete account permanent remove",
            },
            {
                icon: Plug,
                id: "connected-apps",
                label: "Connected Apps",
                to: "/settings/connected-apps",
                paletteLabel: "Connected Apps (MCP)",
                keywords: "settings assistant oauth chatgpt claude api permissions",
            },
        ],
    },
];


export const SETTINGS_NAV_ITEMS: readonly SettingsNavItem[] = SETTINGS_NAV_GROUPS.flatMap((group) => group.items);
