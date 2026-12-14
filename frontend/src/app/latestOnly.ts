/** Numbers requests so only the newest may answer: an older reply arriving late is dropped. */
export function latestOnly() {
  let latest = 0;
  return {
    next: () => {
      latest += 1;
      const mine = latest;
      return { current: () => mine === latest };
    },
    reset: () => {
      latest += 1;
    },
  };
}
