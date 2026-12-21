import {Footer} from "@/lib/client/components/general/Footer";
import {NavLoader} from "@/lib/client/components/general/NavLoader";


export function AppShellSkeleton() {
    return (
        <>
            <nav aria-hidden="true" className="sticky top-0 z-50 w-full bg-background border-b">
                <div className="max-w-7xl mx-auto px-4 md:px-8">
                    <div className="flex items-center justify-between h-16 gap-4">
                        <div className="flex shrink-0 items-center gap-2">
                            <img alt="" className="size-5" src="/logo192.png"/>
                            <span className="text-xl font-bold text-foreground block tracking-tight max-sm:hidden">
                                MyLists
                            </span>
                        </div>

                        <div className="flex-1 max-w-md max-lg:hidden">
                            <div className="h-9 w-full rounded-md bg-muted/50 animate-pulse"/>
                        </div>

                        <div className="flex items-center gap-4 max-lg:hidden">
                            <div className="h-4 w-20 rounded bg-muted/50 animate-pulse"/>
                            <div className="h-4 w-11 rounded bg-muted/50 animate-pulse"/>
                            <div className="h-4 w-12 rounded bg-muted/50 animate-pulse"/>
                        </div>

                        <div className="flex items-center gap-2">
                            <div className="h-8 w-20 rounded-md bg-muted/50 animate-pulse max-sm:hidden"/>
                            <div className="size-9 rounded-full bg-muted/50 animate-pulse"/>
                        </div>
                    </div>
                </div>
            </nav>

            <main className="w-full max-w-7xl mx-auto px-8 max-sm:px-2">
                <NavLoader/>
            </main>

            <Footer/>

            <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden"/>
            <div
                aria-hidden="true"
                className="fixed inset-x-0 bottom-0 z-50 flex h-16 items-center justify-around border-t bg-background px-2
                pb-[env(safe-area-inset-bottom)] lg:hidden"
            >
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
            </div>
        </>
    );
}
