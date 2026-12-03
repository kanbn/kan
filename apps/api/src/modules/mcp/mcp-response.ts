import type { ZodType } from "zod";

export const MCP_RESPONSE_SCHEMA = Symbol("mcpResponseSchema");

// Parses a tool's result with the endpoint's response schema, which strips
// undeclared fields the way the REST serializer does, so tools never return
// internal IDs.
export function McpResponse(dto: ZodType | { schema: ZodType }) {
  const schema = "schema" in dto ? dto.schema : dto;
  return <T extends (...args: never[]) => unknown>(
    _target: object,
    _key: string | symbol,
    descriptor: TypedPropertyDescriptor<T>,
  ) => {
    const handler = descriptor.value;
    if (!handler) return;
    const wrapped = async function (this: unknown, ...args: Parameters<T>) {
      return schema.parse(await handler.apply(this, args));
    } as unknown as T;
    for (const key of Reflect.getMetadataKeys(handler) as unknown[])
      Reflect.defineMetadata(key, Reflect.getMetadata(key, handler), wrapped);
    Reflect.defineMetadata(MCP_RESPONSE_SCHEMA, schema, wrapped);
    descriptor.value = wrapped;
  };
}
