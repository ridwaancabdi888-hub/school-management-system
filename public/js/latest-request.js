(function exposeLatestRequest(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LatestRequest = api;
}(typeof globalThis !== 'undefined' ? globalThis : window, function createApi() {
  function createRunner() {
    let latestId = 0;

    async function run(task) {
      const requestId = ++latestId;
      try {
        const value = await task();
        return requestId === latestId
          ? { accepted: true, value }
          : { accepted: false };
      } catch (error) {
        if (requestId !== latestId) return { accepted: false };
        throw error;
      }
    }

    function invalidate() {
      latestId += 1;
    }

    return { run, invalidate };
  }

  return { createRunner };
}));
