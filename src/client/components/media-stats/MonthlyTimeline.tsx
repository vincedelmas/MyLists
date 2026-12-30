import {formatMonthYear} from "@/shared/utils/formatting/date";
import {formatHours, formatNumber} from "@/shared/utils/formatting/number";


interface MonthlyTimelineItem {
    month: string;
    hours: number;
    titleCount: number;
}


interface MonthlyTimelineProps {
    color: string;
    months: MonthlyTimelineItem[];
}


export function MonthlyTimeline({ months, color }: MonthlyTimelineProps) {
    const maximum = Math.max(...months.map((month) => month.hours), 0);

    return (
        <div className="scrollbar-thin flex flex-col overflow-x-auto rounded-xl border px-4 pb-5 pt-7 shadow-xs sm:px-6">
            <div className="flex min-w-150 flex-1 items-stretch gap-2">
                {months.map((month) => {
                    const height = maximum > 0 ? (month.hours / maximum) * 100 : 0;

                    return (
                        <div key={month.month} className="group flex min-w-0 flex-1 flex-col items-center">
                            <div className="relative min-h-44 w-full flex-1 border-b">
                                <div className="absolute inset-0 flex items-end justify-center">
                                    <div
                                        style={{ backgroundColor: color, height: `${Math.max(month.hours > 0 ? 5 : 1, height)}%` }}
                                        className="w-[68%] min-w-3 opacity-80 transition-all duration-300 group-hover:w-[80%] group-hover:opacity-100"
                                    />
                                </div>
                                <div className="pointer-events-none absolute -top-3 left-1/2 z-10 hidden w-36 -translate-x-1/2
                                rounded-md border bg-popover p-2 text-center text-[10px] shadow-xl group-hover:block">
                                    <div className="font-semibold">
                                        {formatMonthYear(month.month, { month: "long" })}
                                    </div>
                                    <div className="mt-1 text-muted-foreground">
                                        {formatHours(month.hours)} · {formatNumber(month.titleCount)} {month.titleCount === 1 ? "title" : "titles"}
                                    </div>
                                </div>
                            </div>
                            <div className="mt-2 shrink-0 text-[10px] font-medium text-muted-foreground">
                                {formatMonthYear(month.month).split(" ")[0]}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
