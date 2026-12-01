/**
 * 操作履歴（1つ戻す）の管理。
 * 第1段階では操作前の状態をスナップショットとして保存する。
 */
import { HISTORY_LIMIT } from '../config.js';

export class HistoryManager {
  constructor(limit = HISTORY_LIMIT) {
    this.history = [];
    this.limit = limit;
  }

  push(state) {
    this.history.push(structuredClone(state));
    if (this.history.length > this.limit) {
      this.history.shift();
    }
  }

  undo() {
    return this.history.pop() ?? null;
  }

  clear() {
    this.history = [];
  }

  canUndo() {
    return this.history.length > 0;
  }

  get size() {
    return this.history.length;
  }
}
