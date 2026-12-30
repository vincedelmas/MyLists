import type {ComponentType} from "react";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";


export interface ProviderSearchFilterProps {
    filters: AdvancedSearchFilters;
    onChange: (filters: AdvancedSearchFilters) => void;
}


export interface AdvancedSearchFilterDefinition {
    FilterPanel: ComponentType<ProviderSearchFilterProps>;
    AppliedFilters: ComponentType<ProviderSearchFilterProps>;
    createFilters: (applied?: AdvancedSearchFilters) => AdvancedSearchFilters;
}
