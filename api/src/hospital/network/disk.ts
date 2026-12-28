/** The disk of the server room. The database and the logs of all programs share it. Sizes are gigabytes. */
export interface Disk {
  readonly size: number;
  readonly files: ReadonlyMap<string, number>;
  /** Who has written most of a file since it was deleted, if that is known */
  writerOf(file: string): string | undefined;
  free(): number;
  /** Lets a file grow as far as there is room */
  write(file: string, size: number, writer: string): void;
  delete(file: string): void;
}

export function createDisk(size: number, content: Record<string, number>): Disk {
  const files = new Map(Object.entries(content));
  const written = new Map<string, Map<string, number>>();
  const free = () => size - [...files.values()].reduce((sum, used) => sum + used, 0);
  return {
    size,
    files,
    writerOf: (file) => [...(written.get(file) ?? [])].sort(([, one], [, other]) => other - one)[0]?.[0],
    free,
    write(file, more, writer) {
      const size = Math.min(more, free()), by = written.get(file) ?? new Map<string, number>();
      files.set(file, (files.get(file) ?? 0) + size);
      written.set(file, by.set(writer, (by.get(writer) ?? 0) + size));
    },
    delete(file) {
      files.set(file, 0);
      written.delete(file);
    },
  };
}
