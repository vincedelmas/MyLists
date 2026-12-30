import {and, eq} from "drizzle-orm";
import * as profilePinReads from "@/server/domain/profile/profile-pins.reads";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {withTransaction} from "@/server/database/async-storage";
import {MAX_PROFILE_PINS, type ProfilePinItem} from "@/shared/schemas/media-lists.schema";


export const set = (userId: number, item: ProfilePinItem, pinned: boolean) => {
    return withTransaction(tx => {
        const { table, ownerId } = profilePinReads.pinSources[item.kind];
        const selection = and(eq(ownerId, userId), eq(table.id, item.id));

        const owned = tx
            .select({ position: table.profilePosition })
            .from(table)
            .where(selection)
            .get();

        if (!owned) {
            throw rpcErrors.BAD_REQUEST({ message: "No no, you don't own that ;)." });
        }

        if ((owned.position !== null) === pinned) {
            return;
        }

        const pins = profilePinReads.getOwn(userId);
        if (pinned && pins.length >= MAX_PROFILE_PINS) {
            throw rpcErrors.BAD_REQUEST({ message: `You can pin up to ${MAX_PROFILE_PINS} lists & collections to your profile.` });
        }

        const next = pinned
            ? [...pins, item]
            : pins.filter(pin => pin.kind !== item.kind || pin.id !== item.id);

        for (const source of Object.values(profilePinReads.pinSources)) {
            tx
                .update(source.table)
                .set({ profilePosition: null })
                .where(eq(source.ownerId, userId))
                .run();
        }

        next.forEach((pin, index) => {
            const source = profilePinReads.pinSources[pin.kind];
            tx
                .update(source.table).set({ profilePosition: index + 1 })
                .where(and(eq(source.ownerId, userId), eq(source.table.id, pin.id)))
                .run();
        });
    });
};
