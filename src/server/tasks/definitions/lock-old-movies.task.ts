import {MediaType} from "@/shared/utils/enums";
import {defineTask} from "@/server/tasks/define-task";
import {getMediaModule} from "@/server/domain/media/media.registries";


export const lockOldMoviesTask = defineTask({
    name: "lock-old-movies" as const,
    description: "Lock movies older than 6 months to prevent edits",
    handler: async (ctx) => {
        const totalMoviesLocked = await getMediaModule(MediaType.MOVIES).service.lockOldMovies();

        ctx.metric("movies.locked", totalMoviesLocked);

        if (totalMoviesLocked > 0) ctx.info(`Successfully locked ${totalMoviesLocked} movies.`);
        else ctx.info("No movies found requiring lock.");
    },
});
