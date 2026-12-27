import {type ChangeEvent, useState} from "react";
import {useDebounceCallback} from "@/client/hooks/use-debounce";
import {NavigateOptions, useNavigate} from "@tanstack/react-router";


type BaseSearchParams = {
    page?: number;
    search?: string;
}


type UseSearchNavigateOptions<T extends BaseSearchParams> = NavigateOptions & {
    resetFilters?: Partial<T>;
};


export const useSearchNavigate = <T extends BaseSearchParams>(filters: T, { resetFilters, ...options }: UseSearchNavigateOptions<T> = {}) => {
    const navigate = useNavigate();
    const search = filters.search ?? "";
    const [input, setInput] = useState({
        value: search,
        urlSearch: search,
        navigatedSearch: search,
    });

    // Keep newer typed text when our debounced nav arrives, reset for external URL changes
    if (input.urlSearch !== search) {
        setInput({
            urlSearch: search,
            navigatedSearch: search,
            value: search === input.navigatedSearch ? input.value : search,
        });
    }

    const localSearch = input.value;

    const setLocalSearch = (value: string) => {
        setInput(curr => ({ ...curr, value }));
    }

    const updateFilters = (updater: Partial<T>) => {
        if ("search" in updater) {
            const value = updater.search ?? "";
            setInput(curr => ({ ...curr, value, navigatedSearch: value }));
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
        if (localSearch !== input.navigatedSearch && localSearch !== search && localSearch !== "") {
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
