export function lazy<T>(factory: () => T): () => T {
    let instance: T | undefined;
    return () => instance ??= factory();
}
