// KAGE FLASH — Decoupled Event Bus
// Har module bina ek-dusre ko import kiye events ke zariye baat karta hai.

export class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(event, callback) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(callback);
    return () => this.off(event, callback);
  }

  once(event, callback) {
    const wrapper = (payload, evt) => {
      this.off(event, wrapper);
      callback(payload, evt);
    };
    return this.on(event, wrapper);
  }

  off(event, callback) {
    const list = this.listeners.get(event);
    if (!list) return;
    const idx = list.indexOf(callback);
    if (idx >= 0) list.splice(idx, 1);
  }

  emit(event, payload = null) {
    const list = this.listeners.get(event);
    if (list && list.length > 0) {
      for (const cb of list.slice()) {
        try {
          cb(payload, event);
        } catch (err) {
          console.error(`[EventBus] Error in "${event}" listener:`, err);
        }
      }
    }
    // Wildcard listeners
    const wild = this.listeners.get('*');
    if (wild && wild.length > 0) {
      for (const cb of wild.slice()) {
        try {
          cb(payload, event);
        } catch (err) {
          console.error(`[EventBus] Error in "*" listener:`, err);
        }
      }
    }
  }

  clear(event = null) {
    if (event) this.listeners.delete(event);
    else this.listeners.clear();
  }
}

export const bus = new EventBus();