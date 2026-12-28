import type {ChangeEvent} from "react";
import {useSyncedDraft} from "@/client/hooks/use-synced-draft";
import {useDebounceCallback} from "@/client/hooks/use-debounce";
import {NavigateOptions, useNavigate} from "@tanstack/react-router";


type BaseSearchParams = {
    page?: number;
    search?: string;
};


type UseSearchNavigateOptions<T extends BaseSearchParams> = NavigateOptions & {
    resetFilters?: Partial<T>;
};


export const useSearchNavigate = <T extends BaseSearchParams>(filters: T, { resetFilters, ...options }: UseSearchNavigateOptions<T> = {}) => {
    const navigate = useNavigate();
    const search = filters.search ?? "";
    const { draft: localSearch, expectedKey, setDraft } = useSyncedDraft(search, () => search);

    const setLocalSearch = (value: string) => {
        setDraft(value);
    };

    const updateFilters = (updater: Partial<T>) => {
        if ("search" in updater) {
            const value = updater.search ?? "";
            setDraft(value, value);
        }

        return navigate({ search: prev => ({ ...prev, ...updater }), replace: true, ...options });
    };

    const handleInputChange = (ev: ChangeEvent<HTMLInputElement>) => {
        const value = ev.target.value;
        setLocalSearch(value);

        if (value === "") {
            void updateFilters({ ...resetFilters, search: undefined, page: 1 } as Partial<T>);
        }
    };

    useDebounceCallback(localSearch, 400, () => {
        if (localSearch !== expectedKey && localSearch !== search && localSearch !== "") {
            void updateFilters({ ...resetFilters, search: localSearch, page: 1 } as Partial<T>);
        }
    });

    return {
        localSearch,
        updateFilters,
        setLocalSearch,
        handleInputChange,
    };
};
