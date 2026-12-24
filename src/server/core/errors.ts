import type {MediaType} from "@/shared/utils/enums";


type FormattedErrorArgs = {
    statusCode: number;
    code?: "authentication_required";
};


export class NotFoundError extends Error {
    constructor(message = "Resource not found") {
        super(message);
        this.name = "NotFoundError";

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, NotFoundError);
        }
    }
}


export class FormattedError extends Error {
    public args?: FormattedErrorArgs;

    constructor(message: string, args?: FormattedErrorArgs) {
        super(message);

        this.args = args;
        this.name = "FormattedError";

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, FormattedError);
        }
    }
}


export class InactiveMediaTypeError extends Error {
    constructor(public readonly mediaType: MediaType) {
        super(`The ${mediaType} list is not activated`);

        this.name = "InactiveMediaTypeError";

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, InactiveMediaTypeError);
        }
    }
}


export class UnauthorizedError extends Error {
    public type: "restricted" | "private";

    constructor(type: "restricted" | "private") {
        super(type);

        this.type = type;
        this.name = "UnauthorizedError";

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, UnauthorizedError);
        }
    }
}


export class ValidationError<T extends object> extends Error {
    public readonly field: Extract<keyof T, string>;

    constructor(field: Extract<keyof T, string>, message: string) {
        super(message);

        this.field = field;
        this.name = "ValidationError";

        Object.setPrototypeOf(this, new.target.prototype);
    }
}
