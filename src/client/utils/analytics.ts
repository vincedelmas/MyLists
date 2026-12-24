import {clientEnv} from "@/client/env";
import type PostHog from "posthog-js-lite";
import type {ApiProviderType, MediaType} from "@/shared/utils/enums";


let posthog: PostHog | null = null;


type AnalyticsEvents = {
    media_updated: {
        media_type: MediaType;
        source: "continue" | "list_dialog" | "details";
    };
    search_failed: {
        provider: ApiProviderType;
        page: number;
        advanced_filter_count: number;
    };
    media_add_opened: {
        media_type: MediaType;
        source: "quick_add";
        is_media_type_active: boolean;
    };
    import_opened: Record<string, never>;
    import_submitted: { source: string };
    search_result_selected: {
        result_type: ApiProviderType | MediaType,
        surface: "navbar" | "mobile" | "search_page",
    };
    media_added: {
        media_type: MediaType;
        source: "details" | "quick_add",
    };
    search_results_viewed: {
        page: number,
        result_count: number,
        provider: ApiProviderType,
        advanced_filter_count: number,
        surface: "navbar" | "mobile" | "search_page",
    };
    command_palette_opened: {
        trigger: "button" | "shortcut_k" | "double_shift";
    };
    command_palette_selected: {
        had_query: boolean;
        result_type: "continue" | "media" | "collection" | "dynamic_list" | "follow" | "page" | "external_search";
    };
};


export const isSensitiveAnalyticsPath = (pathname: string) => {
    return pathname.startsWith("/reset-password") || pathname.startsWith("/share");
};


export const loadAnalytics = async () => {
    const key = clientEnv.VITE_PUBLIC_POSTHOG_KEY;
    if (
        typeof window === "undefined"
        || isSensitiveAnalyticsPath(window.location.pathname)
        || !import.meta.env.PROD
        || !key
    ) {
        return null;
    }

    const { default: PostHogClient } = await import("posthog-js-lite");

    posthog ??= new PostHogClient(key, {
        autocapture: false,
        disableSurveys: true,
        persistence: "localStorage",
        captureHistoryEvents: false,
        disableRemoteFeatureFlags: true,
        personProfiles: "identified_only",
        host: clientEnv.VITE_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com",
    });

    return posthog;
};


export const captureEvent = <E extends keyof AnalyticsEvents>(event: E, properties: AnalyticsEvents[E]) => {
    void loadAnalytics()
        .then(client => client?.capture(event, properties))
        .catch(error => console.warn("Analytics could not be loaded", error));
};
