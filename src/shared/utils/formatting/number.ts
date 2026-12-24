import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";


type NumericValue = number | null | undefined;

type FormatNumberOptions = Intl.NumberFormatOptions & {
    locale?: string;
    fallback?: string;
    fractionDigits?: number;
};


const numberFormatters = new Map<string, Intl.NumberFormat>();


const getNumberFormatter = (locale: string, options: Intl.NumberFormatOptions) => {
    const cacheKey = `${locale}|${JSON.stringify(options)}`;

    const cached = numberFormatters.get(cacheKey);
    if (cached) return cached;

    const formatter = new Intl.NumberFormat(locale, options);
    numberFormatters.set(cacheKey, formatter);

    return formatter;
};


export const zeroPad = (value: number | string | null | undefined) => {
    const numericValue = Number(value ?? 0);
    return String(Number.isFinite(numericValue) ? Math.trunc(numericValue) : 0).padStart(2, "0");
};


export const formatNumber = (value: NumericValue, opts: FormatNumberOptions = {}) => {
    const { locale = "fr", fractionDigits, fallback = DEFAULT_DASH_FALLBACK, ...formatOptions } = opts;

    if (value === null || value === undefined || !Number.isFinite(value)) {
        return fallback;
    }

    return getNumberFormatter(locale, {
        ...(fractionDigits === undefined ? {} : { maximumFractionDigits: fractionDigits, minimumFractionDigits: fractionDigits }),
        ...formatOptions,
    }).format(value);
};


export const formatCurrency = (value: NumericValue) => {
    if (value === null || value === undefined || !Number.isFinite(value) || value === 0) {
        return `$ ${DEFAULT_DASH_FALLBACK}`;
    }

    return formatNumber(value, {
        locale: "en",
        currency: "USD",
        style: "currency",
        notation: "compact",
        maximumFractionDigits: 1,
    });
};


export const formatPercent = (value: NumericValue, opts: Omit<FormatNumberOptions, "locale" | "fallback"> = {}) => {
    const { fractionDigits = 1, ...formatOptions } = opts;

    const formattedValue = formatNumber(value, { fallback: DEFAULT_DASH_FALLBACK, fractionDigits, locale: "en", ...formatOptions });

    return formattedValue === DEFAULT_DASH_FALLBACK ? DEFAULT_DASH_FALLBACK : `${formattedValue}%`;
};


export const formatHours = (hours: number, options: { onlyHours?: boolean } = {}) => {
    if (!Number.isFinite(hours) || hours < 0) return DEFAULT_DASH_FALLBACK;

    if (options.onlyHours) {
        return `${formatNumber(hours, { locale: "en", maximumFractionDigits: 1 })}h`;
    }

    if (hours < 24) return `${formatNumber(hours, { fractionDigits: 1, locale: "en" })}h`;

    const days = Math.floor(hours / 24);
    const remainingHours = Math.floor(hours % 24);

    if (days < 30) return `${days}d ${remainingHours}h`;
    if (days < 365) return `${Math.floor(days / 30)}m ${days % 30}d`;

    return `${Math.floor(days / 365)}y ${Math.floor((days % 365) / 30)}m`;
};


export const formatContinuousTime = (hours: number) => {
    if (!Number.isFinite(hours) || hours < 0) return DEFAULT_DASH_FALLBACK;

    if (hours >= 365 * 24) {
        const years = hours / (365 * 24);
        const roundedYears = Math.round(years * 10) / 10;
        return `${formatNumber(years, { fractionDigits: 1, locale: "en" })} ${roundedYears === 1 ? "year" : "years"}`;
    }

    if (hours >= 24) {
        const days = hours / 24;
        const roundedDays = Math.round(days * 10) / 10;
        return `${formatNumber(days, { fractionDigits: 1, locale: "en" })} ${roundedDays === 1 ? "day" : "days"}`;
    }

    return formatHours(hours);
};


export const formatMinutes = (minutes: number | string | null | undefined, options: { onlyHours?: boolean; compact?: boolean } = {}) => {
    const totalMinutes = Number(minutes ?? 0);
    if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return DEFAULT_DASH_FALLBACK;

    const hours = Math.floor(totalMinutes / 60);
    const remainingMinutes = Math.floor(totalMinutes % 60);

    if (options.onlyHours) return `${zeroPad(hours)} h`;
    if (options.compact) return hours > 0 ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes}m`;

    return `${zeroPad(hours)} h ${zeroPad(remainingMinutes)}`;
};


export const formatMs = (ms: number) => {
    if (!Number.isFinite(ms) || ms < 0) return DEFAULT_DASH_FALLBACK;
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 60000) return `${formatNumber(ms / 1000, { fractionDigits: 1, locale: "en" })}s`;

    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);

    return `${minutes}m ${seconds}s`;
};


export const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
