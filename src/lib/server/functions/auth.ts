import {serverEnv} from "@/env/server";
import {auth} from "@/lib/server/core/auth";
import {createServerFn} from "@tanstack/react-start";
import {getRequest} from "@tanstack/react-start/server";
import {getContainer} from "@/lib/server/core/container";
import {getGlobalCapabilities, toActor} from "@/lib/server/authorization";
import {ApiProviderType, MediaType, PrivacyType, RatingSystemType} from "@/lib/utils/enums";


interface CurrentUser {
    id: number;
    name: string;
    email: string;
    createdAt: Date;
    privacy: PrivacyType;
    image?: string | null;
    gridListView: boolean;
    emailVerified: boolean;
    showOnboarding: boolean;
    backgroundImage: string;
    showUpdateModal: boolean;
    hideAggregateRatings: boolean;
    ratingSystem: RatingSystemType;
    searchSelector: ApiProviderType;
    autoMoveCompletedTvToOnHold: boolean;
    settings: {
        active: boolean;
        mediaType: MediaType;
        releaseNotificationsEnabled: boolean;
    }[];
    capabilities: {
        editCatalog: boolean;
        enterAdminDashboard: boolean;
        manageFeatureRequests: boolean;
    };
}


export const getAuthMethods = createServerFn({ method: "GET" })
    .handler(() => ({
        email: !!(serverEnv.ADMIN_MAIL_USERNAME && serverEnv.ADMIN_MAIL_PASSWORD),
        github: !!(serverEnv.GITHUB_CLIENT_ID && serverEnv.GITHUB_CLIENT_SECRET),
        google: !!(serverEnv.GOOGLE_CLIENT_ID && serverEnv.GOOGLE_CLIENT_SECRET),
    }));


export const getCurrentUser = createServerFn({ method: "GET" })
    .handler(async (): Promise<CurrentUser | null> => {
        const { headers } = getRequest();
        const session = await auth.api.getSession({ headers, query: { disableCookieCache: true } });

        if (!session?.user) {
            return null;
        }

        const accountService = await getContainer().then((c) => c.services.account);

        const userId = Number(session.user.id);
        const actor = toActor({ id: userId, role: session.user.role });
        const settings = await accountService.getMinimalUserSettings(userId);

        return {
            settings,
            id: userId,
            name: session.user.name,
            email: session.user.email,
            image: session.user.image,
            createdAt: session.user.createdAt,
            gridListView: session.user.gridListView,
            emailVerified: session.user.emailVerified,
            capabilities: getGlobalCapabilities(actor),
            showOnboarding: session.user.showOnboarding,
            privacy: session.user.privacy as PrivacyType,
            backgroundImage: session.user.backgroundImage,
            showUpdateModal: session.user.showUpdateModal,
            hideAggregateRatings: session.user.hideAggregateRatings,
            ratingSystem: session.user.ratingSystem as RatingSystemType,
            searchSelector: session.user.searchSelector as ApiProviderType,
            autoMoveCompletedTvToOnHold: session.user.autoMoveCompletedTvToOnHold,
        };
    });
