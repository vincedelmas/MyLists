import {authRouter} from "@/server/rpc/routers/auth.router";
import {adminRouter} from "@/server/rpc/routers/admin.router";
import {listsRouter} from "@/server/rpc/routers/lists.router";
import {mediaRouter} from "@/server/rpc/routers/media.router";
import {statsRouter} from "@/server/rpc/routers/stats.router";
import {searchRouter} from "@/server/rpc/routers/search.router";
import {socialRouter} from "@/server/rpc/routers/social.router";
import {importsRouter} from "@/server/rpc/routers/imports.router";
import {profileRouter} from "@/server/rpc/routers/profile.router";
import {activityRouter} from "@/server/rpc/routers/activity.router";
import {settingsRouter} from "@/server/rpc/routers/settings.router";
import {miniGamesRouter} from "@/server/rpc/routers/mini-games.router";
import {userMediaRouter} from "@/server/rpc/routers/user-media.router";
import {collectionsRouter} from "@/server/rpc/routers/collections.router";
import {sharedLinksRouter} from "@/server/rpc/routers/shared-links.router";
import {achievementsRouter} from "@/server/rpc/routers/achievements.router";
import {dynamicListsRouter} from "@/server/rpc/routers/dynamic-lists.router";
import {featureVotesRouter} from "@/server/rpc/routers/feature-votes.router";


export const appRouter = {
    auth: authRouter,
    admin: adminRouter,
    lists: listsRouter,
    media: mediaRouter,
    stats: statsRouter,
    search: searchRouter,
    social: socialRouter,
    imports: importsRouter,
    profile: profileRouter,
    activity: activityRouter,
    settings: settingsRouter,
    miniGames: miniGamesRouter,
    userMedia: userMediaRouter,
    collections: collectionsRouter,
    sharedLinks: sharedLinksRouter,
    achievements: achievementsRouter,
    dynamicLists: dynamicListsRouter,
    featureVotes: featureVotesRouter,
};


export type AppRouter = typeof appRouter;
