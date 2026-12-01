import type React from "react";


export function DashboardShell({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex flex-col w-full max-w-300 mx-auto mb-30">
            {children}
        </div>
    );
}
