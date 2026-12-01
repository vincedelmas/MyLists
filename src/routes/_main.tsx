import React from "react";
import {Navbar} from "@/lib/client/components/navbar/Navbar";
import {Footer} from "@/lib/client/components/general/Footer";
import {createFileRoute, Outlet} from "@tanstack/react-router";
import {PwaNavControls} from "@/lib/client/components/general/PwaNavControls";
import {MobileNavigation} from "@/lib/client/components/navbar/MobileNavigation";
import {FeatureVoteLink} from "@/lib/client/components/feature-votes/FeatureVoteLink";
import {YearRecapReleaseRibbon} from "@/lib/client/components/year-recap/YearRecapReleaseRibbon";


export const Route = createFileRoute("/_main")({
    component: MainLayout,
});


function MainLayout() {
    return (
        <>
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
