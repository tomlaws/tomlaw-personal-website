// Completion promises snapshot submitted work, without blocking the next frame.
// Keep the queue bounded so GPU saturation cannot build an input-latency backlog.
export function createWebGpuFrameQueue(queue, {capacity = 2, onComplete = () => {}, onError = () => {}, now = () => performance.now()} = {}) {
  let pending = 0, disposed = false;
  return {
    get full() { return disposed || pending >= capacity; },
    get pending() { return pending; },
    submit(frame) {
      if (disposed || pending >= capacity) throw new Error('WebGPU frame queue is full or disposed');
      const done = queue.onSubmittedWorkDone();
      pending++;
      Promise.resolve(done).then(() => {
        pending--;
        if (!disposed) onComplete({...frame, completed:now()});
      }, error => {
        pending--;
        if (!disposed) onError(error);
      }).catch(error => { if (!disposed) onError(error); });
    },
    dispose() { disposed = true; },
  };
}
