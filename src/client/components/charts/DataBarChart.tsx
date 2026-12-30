import type {ReactNode} from "react";
import {cn} from "@/client/utils/classnames";
import {tooltip} from "@tanstack/charts/tooltip";
import {Chart} from "@tanstack/charts/react/tooltip";
import {scaleBand} from "@tanstack/charts/scales/band";
import {scaleLinear} from "@tanstack/charts/scales/linear";
import {
    barY, type Channel, type ChannelAccessorContext, type ChartAxisPresentationOptions,
    type ChartTheme, defineChart, group, stack, type VisualChannel,
} from "@tanstack/charts";


const singleSeries = "value";


const chartAxisStyle = {
    line: false,
    ticks: { size: 0 },
    tickLabels: { opacity: 1.0, fontSize: 11 },
} satisfies ChartAxisPresentationOptions;


const chartTheme = {
    grid: "var(--primary-foreground)",
    muted: "var(--primary-foreground)",
    foreground: "var(--primary-foreground)",
} satisfies Partial<ChartTheme>;


interface DataBarChartProps<TDatum> {
    height: number;
    barInset?: number;
    ariaLabel: string;
    xTickGap?: number;
    xTickFontSize?: number;
    data: readonly TDatum[];
    y: Channel<TDatum, number>;
    z?: Channel<TDatum, string>;
    seriesOrder?: readonly string[];
    hideZeroTooltipValues?: boolean;
    x: Channel<TDatum, string | number>;
    fill: VisualChannel<TDatum, string>;
    yFormatter?: (value: number) => string;
    mode?: "single" | "grouped" | "stacked";
    xFormatter?: (value: string | number) => string;
    tooltipTotalFormatter?: (value: number) => string;
    tooltipValueFormatter?: (value: number) => string;
    tooltipSeriesIcon?: (series: string) => ReactNode;
    tooltipSeriesFormatter?: (series: string) => string;
    tooltipTitleFormatter?: (value: string | number) => string;
}


export function DataBarChart<TDatum>(props: DataBarChartProps<TDatum>) {
    const {
        x, y, z, fill,
        mode = "single",
        tooltipSeriesIcon,
        xFormatter = String,
        yFormatter = String,
        tooltipTotalFormatter,
        hideZeroTooltipValues = false,
        tooltipSeriesFormatter = String,
        tooltipValueFormatter = yFormatter,
        tooltipTitleFormatter = xFormatter,
        data, height, ariaLabel, seriesOrder,
        barInset = 1, xTickGap = 16, xTickFontSize = chartAxisStyle.tickLabels.fontSize,
    } = props;

    const resolvedSeriesOrder = seriesOrder ?? Array.from(new Set(data.map((datum, index) => {
        return z ? resolveChannel(z, datum, { data, index }) : singleSeries;
    })));

    let maximum = Math.max(0, ...data.map((datum, index) => {
        return resolveChannel(y, datum, { data, index });
    }));

    if (mode === "stacked") {
        const totals = new Map<string | number, number>();

        data.forEach((datum, index) => {
            const context = { data, index };
            const value = resolveChannel(y, datum, context);
            const category = resolveChannel(x, datum, context);
            totals.set(category, (totals.get(category) ?? 0) + value);
        });

        maximum = Math.max(0, ...totals.values());
    }

    let yTickValues: number[];
    if (maximum === 0) {
        yTickValues = [0];
    }
    else {
        const roughStep = maximum / 5;
        const magnitude = 10 ** Math.floor(Math.log10(roughStep));

        const residual = roughStep / magnitude;
        const step = Math.max(1, (residual >= 5 ? 5 : residual >= 2 ? 2 : 1) * magnitude);
        const upperBound = Math.ceil(maximum / step) * step;

        yTickValues = Array.from(
            { length: Math.floor(upperBound / step) + 1 },
            (_value, index) => index * step,
        );
    }

    const getVisiblePoints = <TPoint extends { yValue: number }>(points: readonly TPoint[]) => {
        return points
            .filter(({ yValue }) => !hideZeroTooltipValues || yValue > 0)
            .sort((left, right) => (hideZeroTooltipValues ? right.yValue - left.yValue : 0));
    };

    const definition = defineChart({
        focus: "group-x",
        theme: chartTheme,
        maxFocusDistance: Number.POSITIVE_INFINITY,
        marks: [
            barY(data, {
                inset: barInset,
                radius: mode === "stacked" ? 0 : 4,
                y: (datum, context) => resolveChannel(y, datum, context),
                fill: (datum, context) => resolveFill(fill, datum, context),
                x: (datum, context) => resolveChannel(x, datum, context),
                z: (datum, context) => z ? resolveChannel(z, datum, context) : singleSeries,
                key: (datum, context) => `${resolveChannel(x, datum, context)}:${z ? resolveChannel(z, datum, context) : singleSeries}`,
                layout: mode === "grouped"
                    ? group({ padding: 0.08 }) : mode === "stacked"
                        ? stack({ order: resolvedSeriesOrder }) : undefined,
            }),
        ],
        scales: {
            x: {
                grid: false,
                scale: () => scaleBand<string | number>().padding(0.12),
                axis: {
                    ...chartAxisStyle,
                    ticks: {
                        ...chartAxisStyle.ticks,
                        format: xFormatter,
                    },
                    tickLabels: {
                        ...chartAxisStyle.tickLabels,
                        fontSize: xTickFontSize,
                        thin: {
                            minGap: xTickGap,
                            priority: "ends",
                        },
                    },
                },
            },
            y: {
                nice: true,
                grid: false,
                scale: scaleLinear,
                axis: {
                    ...chartAxisStyle,
                    ticks: {
                        ...chartAxisStyle.ticks,
                        format: yFormatter,
                        values: yTickValues,
                    },
                },
            },
        },
        tooltip: {
            use: tooltip,
            sticky: false,
            anchor: "group-center",
            className: "mylists-chart-tooltip",
            placement: ["top", "right", "left", "bottom"],
            content: (points) => ({
                title: points[0] ? tooltipTitleFormatter(points[0].xValue) : undefined,
                rows: getVisiblePoints(points).map(({ datum, datumIndex, groupLabel, yValue }) => ({
                    value: tooltipValueFormatter(yValue),
                    color: resolveFill(fill, datum, { data, index: datumIndex }),
                    label: resolvedSeriesOrder.length > 1 ? tooltipSeriesFormatter(groupLabel) : "",
                })),
            }),
        },
    });

    return (
        <Chart
            height={height}
            ariaLabel={ariaLabel}
            definition={definition}
            className="mylists-chart"
            renderTooltipBody={({ points }) => {
                const visiblePoints = getVisiblePoints(points);

                const title = points[0] ? tooltipTitleFormatter(points[0].xValue) : "";

                return (
                    <div className="min-w-24 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
                        <p className={cn("font-medium", visiblePoints.length > 1 && "mb-2")}>
                            {title}
                        </p>
                        {visiblePoints.length === 0 ?
                            <p className="text-muted-foreground">
                                No activity.
                            </p>
                            :
                            visiblePoints.map(({ datum, datumIndex, groupLabel, key, yValue }) =>
                                resolvedSeriesOrder.length > 1 ?
                                    <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-6 py-0.5">
                                        <span className="flex items-center gap-1.5 capitalize">
                                            {tooltipSeriesIcon?.(groupLabel) ??
                                                <span
                                                    className="size-2 rounded-sm"
                                                    style={{ backgroundColor: resolveFill(fill, datum, { data, index: datumIndex }) }}
                                                />
                                            }
                                            {tooltipSeriesFormatter(groupLabel)}
                                        </span>
                                        <span className="text-right text-muted-foreground">
                                            {tooltipValueFormatter(yValue)}
                                        </span>
                                    </div>
                                    :
                                    <p key={key} className="mt-0.5 text-muted-foreground">
                                        {tooltipValueFormatter(yValue)}
                                    </p>
                            )
                        }
                        {tooltipTotalFormatter && resolvedSeriesOrder.length > 1 && visiblePoints.length > 0 &&
                            <p className="mt-1 border-t pt-1">
                                Total: {tooltipTotalFormatter(visiblePoints.reduce((sum, { yValue }) => sum + yValue, 0))}
                            </p>
                        }
                    </div>
                );
            }}
        />
    );
}


function resolveChannel<TDatum, TValue>(
    channel: Channel<TDatum, TValue>,
    datum: TDatum,
    context: ChannelAccessorContext<TDatum>,
) {
    return typeof channel === "function"
        ? channel(datum, context)
        : datum[channel as keyof TDatum] as TValue;
}


function resolveFill<TDatum>(
    fill: VisualChannel<TDatum, string>,
    datum: TDatum,
    context: ChannelAccessorContext<TDatum>,
) {
    return typeof fill === "function" ? fill(datum, context) : fill;
}
