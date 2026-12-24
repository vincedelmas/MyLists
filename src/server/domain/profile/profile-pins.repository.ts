import {and, eq, isNotNull} from "drizzle-orm";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {collections, dynamicLists} from "@/server/database/schema";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {MAX_PROFILE_PINS, type ProfilePinItem} from "@/shared/schemas/media-lists.schema";


const pinSources = {
    dynamic: {
        table: dynamicLists,
        ownerId: dynamicLists.userId,
    },
    collection: {
        table: collections,
        ownerId: collections.ownerId,
    },
};


export const profilePinsRepository = {
    getOwn(userId: number) {
        return Object.entries(pinSources)
            .flatMap(([kind, { table, ownerId }]) => getDbClient()
                .select({ id: table.id, position: table.profilePosition })
                .from(table)
                .where(and(eq(ownerId, userId), isNotNull(table.profilePosition))).all()
                .map(item => ({ ...item, kind: kind as ProfilePinItem["kind"], position: item.position! })))
            .sort((a, b) => a.position - b.position);
    },

    set(userId: number, item: ProfilePinItem, pinned: boolean) {
        return withTransaction(tx => {
            const { table, ownerId } = pinSources[item.kind];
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

            const pins = profilePinsRepository.getOwn(userId);
            if (pinned && pins.length >= MAX_PROFILE_PINS) {
                throw rpcErrors.BAD_REQUEST({ message: `You can pin up to ${MAX_PROFILE_PINS} lists & collections to your profile.` });
            }

            const next = pinned
                ? [...pins, item]
                : pins.filter(pin => pin.kind !== item.kind || pin.id !== item.id);

            for (const source of Object.values(pinSources)) {
                tx
                    .update(source.table)
                    .set({ profilePosition: null })
                    .where(eq(source.ownerId, userId))
                    .run();
            }

            next.forEach((pin, index) => {
                const source = pinSources[pin.kind];
                tx
                    .update(source.table).set({ profilePosition: index + 1 })
                    .where(and(eq(source.ownerId, userId), eq(source.table.id, pin.id)))
                    .run();
            });
        });
    },
};
