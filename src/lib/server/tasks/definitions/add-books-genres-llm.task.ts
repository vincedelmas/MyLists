import {z} from "zod";
import dedent from "dedent";
import {serverEnv} from "@/env/server";
import {MediaType} from "@/lib/utils/enums";
import {getContainer} from "@/lib/server/core/container";
import {defineTask} from "@/lib/server/tasks/define-task";
import {booksDefinition} from "@/lib/media-definitions/books/books.definition";


const llmBookGenresResponseSchema = z.array(z.object({
    bookApiId: z.string(),
    genres: z.array(z.string()),
}));


export const addGenresToBooksUsingLlmTask = defineTask({
    name: "add-books-genres-llm" as const,
    visibility: "admin",
    description: "Use LLM to assign genres to books without genres",
    inputSchema: z.object({
        batchSize: z.coerce.number().min(1).max(10).default(10).optional().describe("Number of books per batch"),
        batchLimit: z.coerce.number().min(1).max(50).default(10).optional().describe("Maximum number of batches to process"),
    }),
    handler: async (ctx, input) => {
        if (!serverEnv.LLM_API_KEY) {
            ctx.metric("llm.skipped", 1);
            ctx.warn("Skipping book genre enrichment because the LLM integration is not configured.");
            return;
        }

        const container = await getContainer();
        const llmClient = container.apiClients.llmClient;
        const booksService = container.registries.mediaService.get(MediaType.BOOKS);

        ctx.metric("llm.model", serverEnv.LLM_MODEL_ID);
        ctx.metric("llm.endpoint", serverEnv.LLM_BASE_URL);

        const booksGenres: readonly string[] = booksDefinition.genres;
        const batchedBooks = await booksService.batchBooksWithoutGenres(input.batchSize ?? 10);
        const processingBatches = batchedBooks.slice(0, input.batchLimit ?? 10);

        ctx.metric("batches.total", batchedBooks.length);
        ctx.metric("batches.toProcess", processingBatches.length);

        const mainPrompt = dedent`
            You are given a list of books. Your task is to assign up to ${booksDefinition.maxGenres} relevant genres to each book from the
            provided genre list. Genres to choose from:
            ${booksGenres.join(", ")}
            
            Instructions:
            1. Choose a MAXIMUM of ${booksDefinition.maxGenres} genres per book.
            2. ONLY choose genres from the above list.
            3. Copy each bookApiId exactly as provided.
            4. Output your answer as a JSON array following this schema:
               [
                 {
                   "bookApiId": string,
                   "genres": string[]
                 }
               ]
            
            Make sure your response is **valid JSON** and strictly follows the schema.
        `;

        let batchIndex = 0;
        for (const booksBatch of processingBatches) {
            batchIndex += 1;

            await ctx.step(`batch-${batchIndex}`, async () => {
                const batchApiIds = new Set(booksBatch.map((book) => book.apiId));
                const bookPrompts = booksBatch.map((book) => dedent`
                    bookApiId: ${book.apiId}
                    title: ${book.title}
                    authors: ${book.authors}
                    description: ${book.synopsis}
                    ----------
                `);
                const promptToSend = `${mainPrompt}\n${bookPrompts.join("\n")}`;

                const data = await llmClient.llmBookGenresCall(promptToSend, llmBookGenresResponseSchema);
                const content = data.choices[0].message.content ?? "";

                let result;
                try {
                    result = llmBookGenresResponseSchema.parse(JSON.parse(content));
                }
                catch (parseErr) {
                    ctx.error("Failed to parse LLM JSON response", { content });
                    throw parseErr;
                }

                for (const item of result) {
                    const valid = item.genres.filter((g) => booksGenres.includes(g)).slice(0, booksDefinition.maxGenres);

                    if (!batchApiIds.has(item.bookApiId) || valid.length === 0) {
                        ctx.warn("Skipping invalid LLM entry", { item });
                        ctx.increment("books.skipped");
                        continue;
                    }

                    const updated = await booksService.addGenresToBook(item.bookApiId, valid);
                    if (!updated) {
                        ctx.warn("Skipping book that no longer exists", { bookApiId: item.bookApiId });
                        ctx.increment("books.skipped");
                        continue;
                    }

                    ctx.increment("books.tagged");
                }
            });
        }
    },
});
