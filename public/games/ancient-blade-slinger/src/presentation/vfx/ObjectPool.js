/**
 * Fixed-capacity object pool eliminating per-throw GC allocations (`Presentation`).
 */
export class ObjectPool {
  constructor(factoryFn, initialCount = 8, resetFn = null) {
    this.factoryFn = factoryFn;
    this.resetFn = resetFn;
    this.free = [];
    this.active = new Set();

    for (let i = 0; i < initialCount; i++) {
      const item = this.factoryFn(i);
      if (this.resetFn) this.resetFn(item);
      this.free.push(item);
    }
  }

  acquire() {
    const item = this.free.length > 0 ? this.free.pop() : this.factoryFn(this.active.size);
    this.active.add(item);
    return item;
  }

  release(item) {
    if (!this.active.has(item)) return;
    this.active.delete(item);
    if (this.resetFn) this.resetFn(item);
    this.free.push(item);
  }

  releaseAll() {
    for (const item of Array.from(this.active)) {
      this.release(item);
    }
  }
}
