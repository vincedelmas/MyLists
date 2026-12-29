import React from "react";
import {MoveRight} from "lucide-react";
import {Link} from "@tanstack/react-router";
import {UserUpdateType} from "@/client/rpc/types";
import {zeroPad} from "@/shared/utils/formatting/number";
import {MediaType, UpdateType} from "@/shared/utils/enums";
import {toActivityDisplayValue} from "@/shared/utils/media/activity";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";


interface PayloadProps {
    username?: string | null;
    update: Pick<UserUpdateType, "payload" | "mediaType" | "updateType">;
}


export const Payload = ({ update, username }: PayloadProps) => {
    const { payload, mediaType, updateType } = update;
    if (!payload) return null;

    const oldValue = payload.old_value;
    const newValue = payload.new_value;
    const progressUnit = getMediaDefinition(mediaType).progress.unit;

    let values: [React.ReactNode, React.ReactNode] | null = null;

    switch (updateType) {
        case UpdateType.STATUS:
            values = [oldValue, newValue];
            break;
        case UpdateType.TV:
            values = [`S${zeroPad(oldValue[0])}.E${zeroPad(oldValue[1])}`, `S${zeroPad(newValue[0])}.E${zeroPad(newValue[1])}`];
            break;
        case UpdateType.REDO: {
            const name = mediaType === MediaType.BOOKS ? "Re-read" : "Re-watched";
            const suffix = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME ? "x S." : "x";
            values = [`${name} ${oldValue}${suffix}`, `${newValue}${suffix}`];
            break;
        }
        case UpdateType.PLAYTIME:
            values = [
                `${toActivityDisplayValue(mediaType, oldValue)} ${progressUnit?.short}`,
                `${toActivityDisplayValue(mediaType, newValue)} ${progressUnit?.short}`,
            ];
            break;
        case UpdateType.PAGE:
        case UpdateType.CHAPTER:
            values = [`${progressUnit?.short} ${oldValue}`, `${progressUnit?.short} ${newValue}`];
            break;
    }

    if (!values) return null;

    const [oldVal, newVal] = values;

    return (
        <>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-medium">
                {oldVal &&
                    <>
                        <span className="text-muted-foreground">{oldVal}</span>
                        <MoveRight className="size-4 text-brand"/>
                    </>
                }
                <span className="text-foreground/95">{newVal}</span>
            </div>
            {username &&
                <Link to="/profile/$username" params={{ username }} className="text-xs font-medium text-brand">
                    {username}{"  "}
                </Link>
            }
        </>
    );
};
