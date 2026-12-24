import React from "react";
import {Navbar} from "@/client/components/navbar/Navbar";
import {Footer} from "@/client/components/general/Footer";
import {createFileRoute, Outlet} from "@tanstack/react-router";
import {PwaNavControls} from "@/client/components/general/PwaNavControls";
import {AuthSessionSync} from "@/client/components/general/AuthSessionSync";
import {PostHogAuthSync} from "@/client/components/general/PostHogAuthSync";
import {MobileNavigation} from "@/client/components/navbar/MobileNavigation";
import {AppShellSkeleton} from "@/client/components/general/AppShellSkeleton";
import {FeatureVoteLink} from "@/client/components/feature-votes/FeatureVoteLink";
import {AchievementToastHost} from "@/client/components/achievements/AchievementToastHost";
import {YearRecapReleaseRibbon} from "@/client/components/year-recap/YearRecapReleaseRibbon";


export const Route = createFileRoute("/_main")({
    beforeLoad: async ({ context }) => {
        await Promise.all([
            context.queryClient.query({ ...context.authQueryOptions, staleTime: "static" }),
            context.queryClient.query({ ...context.authMethodsQueryOptions, staleTime: "static" }),
        ]);
    },
    component: MainLayout,
    pendingComponent: AppShellSkeleton,
});


function MainLayout() {
    return (
        <>
            <PostHogAuthSync/>
            <AuthSessionSync/>
            <AchievementToastHost/>
            <YearRecapReleaseRibbon/>
            <Navbar/>
            <main className="min-h-screen w-full max-w-7xl mx-auto px-8 max-sm:px-2">
                <Outlet/>
            </main>
            <Footer/>
            <FeatureVoteLink/>
            <PwaNavControls/>
            <MobileNavigation/>
        </>
    );
}
