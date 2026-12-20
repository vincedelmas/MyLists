import {useAuth} from "@/lib/client/hooks/use-auth";
import {createFileRoute} from "@tanstack/react-router";
import {searchValidator} from "@/lib/schemas/common.schema";
import {DYNAMIC_LIST_PRESETS} from "@/lib/utils/dynamic-lists/presets";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {FilterSelect} from "@/lib/client/components/general/FilterSelect";
import {DynamicListEditor} from "@/lib/client/components/dynamic-lists/DynamicListEditor";
import {DYNAMIC_LIST_PRESET_ICONS} from "@/lib/client/components/dynamic-lists/dynamic-list.config";


export const Route = createFileRoute("/_main/_private/lists/dynamic/create")({
    validateSearch: searchValidator((raw) => {
        const value = typeof raw.preset === "number"
            ? raw.preset
            : typeof raw.preset === "string" && raw.preset.trim() !== ""
                ? Number(raw.preset)
                : Number.NaN;
        return {
            preset: Number.isInteger(value) && value >= 0 && value < DYNAMIC_LIST_PRESETS.length ? value : undefined,
        };
    }),
    component: DynamicListCreatePage,
    head: () => ({ meta: [{ title: "Create a dynamic list - MyLists" }] }),
});


const startingPoints = [
    { value: "blank", label: "Blank list" },
    ...DYNAMIC_LIST_PRESETS.map((spec, index) => {
        const Icon = DYNAMIC_LIST_PRESET_ICONS[spec.title];
        return { value: String(index), label: <><Icon/>{spec.title}</> };
    }),
];


function DynamicListCreatePage() {
    const { currentUser } = useAuth();
    const navigate = Route.useNavigate();
    const { preset } = Route.useSearch();

    const initialSpec: DynamicListSpec = preset === undefined
        ? {
            version: 2,
            filters: {},
            display: "grid",
            mediaTypes: "all",
            title: "My list",
            sort: { field: "addedAt", direction: "desc" },
        }
        : DYNAMIC_LIST_PRESETS[preset];

    return <DynamicListEditor
        key={preset ?? "blank"}
        initialSpec={initialSpec}
        onSaved={listId => void navigate({ to: "/lists/dynamic/$listId", params: { listId } })}
        onCancel={() => void navigate({ to: "/lists/$username", params: { username: currentUser!.name } })}
        startingPoint={(disabled, id) =>
            <FilterSelect
                id={id}
                disabled={disabled}
                options={startingPoints}
                label="List starting point"
                className="w-full sm:w-64"
                value={preset === undefined ? "blank" : String(preset)}
                onChange={value => void navigate({ search: { preset: value === "blank" ? undefined : Number(value) }, replace: true })}
            />
        }
    />;
}
