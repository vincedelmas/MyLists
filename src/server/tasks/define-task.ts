import * as z from "zod";
import type {TaskContext} from "@/server/tasks/task-context";


const emptyTaskInputSchema = z.object({});


type TaskDefinition<TName extends string, TInputSchema extends z.ZodObject> = {
    name: TName;
    description: string;
    inputSchema: TInputSchema;
    handler: (ctx: TaskContext, input: z.input<TInputSchema>) => Promise<void>;
};

type TaskDefinitionConfig<TName extends string, TInputSchema extends z.ZodObject> = {
    name: TName;
    description: string;
    inputSchema?: TInputSchema;
    handler: (ctx: TaskContext, input: z.output<TInputSchema>) => Promise<void>;
};


export const defineTask = <
    TName extends string,
    TInputSchema extends z.ZodObject = typeof emptyTaskInputSchema,
>(def: TaskDefinitionConfig<TName, TInputSchema>): TaskDefinition<TName, TInputSchema> => {
    const inputSchema = (def.inputSchema ?? emptyTaskInputSchema) as TInputSchema;

    return {
        ...def,
        inputSchema,
        handler: (ctx, input) => def.handler(ctx, inputSchema.parse(input)),
    };
};
