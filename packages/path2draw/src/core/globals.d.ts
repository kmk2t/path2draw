// The lib is ES2023 only (no DOM or Node types). Declare only what the runtimes (browsers, Node, Workers, Deno) actually provide.
declare function structuredClone<T>(value: T): T;
