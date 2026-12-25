import * as Y from 'yjs';

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface TextPatch {
  index: number;
  deleteCount: number;
  insertText: string;
}

export function computeMinimalTextPatch(prev: string, next: string): TextPatch | null {
  if (prev === next) return null;
  let start = 0;
  const minLen = Math.min(prev.length, next.length);
  while (start < minLen && prev.charCodeAt(start) === next.charCodeAt(start)) {
    start += 1;
  }
  let prevEnd = prev.length;
  let nextEnd = next.length;
  while (prevEnd > start && nextEnd > start && prev.charCodeAt(prevEnd - 1) === next.charCodeAt(nextEnd - 1)) {
    prevEnd -= 1;
    nextEnd -= 1;
  }
  return {
    index: start,
    deleteCount: prevEnd - start,
    insertText: next.slice(start, nextEnd),
  };
}

export class CollabCrdtManager {
  private docs = new Map<string, Y.Doc>();
  private undoManagers = new Map<string, Y.UndoManager>();

  private createUndoManager(doc: Y.Doc): Y.UndoManager {
    return new Y.UndoManager(doc.getText('content'), {
      trackedOrigins: new Set(['local']),
      captureTimeout: 400,
    });
  }

  hydrate(filePath: string, content: string, yjsStateBase64?: string): void {
    const existingUm = this.undoManagers.get(filePath);
    if (existingUm) existingUm.destroy();
    const existing = this.docs.get(filePath);
    if (existing) existing.destroy();
    const doc = new Y.Doc();
    if (yjsStateBase64) {
      try {
        Y.applyUpdate(doc, base64ToUint8(yjsStateBase64), 'remote');
      } catch {
        const yText = doc.getText('content');
        yText.insert(0, content);
      }
    } else {
      doc.getText('content').insert(0, content);
    }
    this.docs.set(filePath, doc);
    this.undoManagers.set(filePath, this.createUndoManager(doc));
  }

  ensureDoc(filePath: string, fallbackContent = ''): Y.Doc {
    let doc = this.docs.get(filePath);
    if (!doc) {
      doc = new Y.Doc();
      if (fallbackContent) doc.getText('content').insert(0, fallbackContent);
      this.docs.set(filePath, doc);
      this.undoManagers.set(filePath, this.createUndoManager(doc));
    }
    return doc;
  }

  applyLocalText(filePath: string, nextContent: string, fallbackContent = ''): string | null {
    const doc = this.ensureDoc(filePath, fallbackContent);
    const yText = doc.getText('content');
    const prev = yText.toString();
    const patch = computeMinimalTextPatch(prev, nextContent);
    if (!patch) return null;

    let delta: Uint8Array | null = null;
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === 'local') {
        delta = delta ? Y.mergeUpdates([delta, update]) : update;
      }
    };
    doc.on('update', onUpdate);
    try {
      doc.transact(() => {
        if (patch.deleteCount > 0) yText.delete(patch.index, patch.deleteCount);
        if (patch.insertText.length > 0) yText.insert(patch.index, patch.insertText);
      }, 'local');
    } finally {
      doc.off('update', onUpdate);
    }
    return delta ? uint8ToBase64(delta) : null;
  }

  applyRemoteUpdate(
    filePath: string,
    updateBase64: string,
    fallbackContent = ''
  ): { content: string; patch: TextPatch | null } | null {
    const doc = this.ensureDoc(filePath, fallbackContent);
    const yText = doc.getText('content');
    const prev = yText.toString();
    try {
      Y.applyUpdate(doc, base64ToUint8(updateBase64), 'remote');
      const next = yText.toString();
      return { content: next, patch: computeMinimalTextPatch(prev, next) };
    } catch {
      return null;
    }
  }

  undo(filePath: string): { content: string; update: string | null } | null {
    const doc = this.docs.get(filePath);
    const um = this.undoManagers.get(filePath);
    if (!doc || !um || !um.canUndo()) return null;
    let delta: Uint8Array | null = null;
    const onUpdate = (update: Uint8Array) => {
      delta = delta ? Y.mergeUpdates([delta, update]) : update;
    };
    doc.on('update', onUpdate);
    try {
      um.undo();
    } finally {
      doc.off('update', onUpdate);
    }
    return {
      content: doc.getText('content').toString(),
      update: delta ? uint8ToBase64(delta) : null,
    };
  }

  redo(filePath: string): { content: string; update: string | null } | null {
    const doc = this.docs.get(filePath);
    const um = this.undoManagers.get(filePath);
    if (!doc || !um || !um.canRedo()) return null;
    let delta: Uint8Array | null = null;
    const onUpdate = (update: Uint8Array) => {
      delta = delta ? Y.mergeUpdates([delta, update]) : update;
    };
    doc.on('update', onUpdate);
    try {
      um.redo();
    } finally {
      doc.off('update', onUpdate);
    }
    return {
      content: doc.getText('content').toString(),
      update: delta ? uint8ToBase64(delta) : null,
    };
  }

  canUndo(filePath: string): boolean {
    return Boolean(this.undoManagers.get(filePath)?.canUndo());
  }

  canRedo(filePath: string): boolean {
    return Boolean(this.undoManagers.get(filePath)?.canRedo());
  }

  resetToText(filePath: string, content: string): void {
    this.hydrate(filePath, content);
  }

  rename(oldPath: string, newPath: string): void {
    const doc = this.docs.get(oldPath);
    const um = this.undoManagers.get(oldPath);
    if (!doc) return;
    this.docs.delete(oldPath);
    this.docs.set(newPath, doc);
    if (um) {
      this.undoManagers.delete(oldPath);
      this.undoManagers.set(newPath, um);
    }
  }

  remove(filePath: string): void {
    const um = this.undoManagers.get(filePath);
    if (um) {
      um.destroy();
      this.undoManagers.delete(filePath);
    }
    const doc = this.docs.get(filePath);
    if (!doc) return;
    doc.destroy();
    this.docs.delete(filePath);
  }

  clear(): void {
    for (const um of this.undoManagers.values()) {
      um.destroy();
    }
    this.undoManagers.clear();
    for (const doc of this.docs.values()) {
      doc.destroy();
    }
    this.docs.clear();
  }
}
