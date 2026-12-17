import { workspacePathSchema } from '@sonht113/core';
export { isSafeSourceContent as safePersistence } from '@sonht113/core';
export function safeRelativeFile(file: string): boolean {
  return (
    workspacePathSchema.safeParse(file).success &&
    !file.includes('\\') &&
    !file
      .split('/')
      .some((part) =>
        /^(?:\.env(?:\..*)?|\.git|\.ssh|\.aws|node_modules|\.npmrc|\.netrc)$/i.test(part),
      ) &&
    !/\.(?:pem|key|p12|pfx)$/i.test(file)
  );
}
