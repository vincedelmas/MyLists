import {useState} from "react";


export const useSyncedDraft = <TDraft>(committedKey: string, createDraft: () => TDraft) => {
    const [state, setState] = useState(() => ({
        draft: createDraft(),
        expectedKey: committedKey,
        lastCommittedKey: committedKey,
    }));

    if (state.lastCommittedKey !== committedKey) {
        if (committedKey === state.expectedKey) {
            setState(curr => ({ ...curr, lastCommittedKey: committedKey }));
        }
        else {
            setState({
                draft: createDraft(),
                expectedKey: committedKey,
                lastCommittedKey: committedKey,
            });
        }
    }

    const setDraft = (updater: TDraft | ((curr: TDraft) => TDraft), nextExpectedKey?: string) => {
        setState(curr => ({
            ...curr,
            draft: typeof updater === "function" ? (updater as (curr: TDraft) => TDraft)(curr.draft) : updater,
            ...(nextExpectedKey !== undefined && { expectedKey: nextExpectedKey }),
        }));
    };

    return {
        setDraft,
        draft: state.draft,
        expectedKey: state.expectedKey,
    };
};
