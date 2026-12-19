// Node has no Next request store. Keep the real loaders and record invalidations.
export const unstable_cache = <T>(load: T) => load;
export const invalidated: string[] = [];
export function revalidateTag(tag: string) {
  invalidated.push(tag);
}
