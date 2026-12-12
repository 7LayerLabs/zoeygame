// The standalone file embeds these assets. The hosted game loads them on demand.
export function mediaURL(path) {
  return globalThis.ZOEY_MEDIA?.[path.split("?")[0]] ?? path;
}
