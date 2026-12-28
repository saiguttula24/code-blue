import { BufferAttribute, IntType } from 'three';

type Values = Float32Array | Uint32Array | Uint8Array | Int8Array;

/** A long list of numbers for the graphics card. It grows by itself, and it is much faster than a normal array. */
export class Numbers<T extends Values> {
  length = 0;

  constructor(private values: T) {}

  add(a: number, b: number, c?: number, d?: number): void {
    if (this.length + 4 > this.values.length) this.grow();
    const { values } = this;
    values[this.length++] = a;
    values[this.length++] = b;
    if (c !== undefined) values[this.length++] = c;
    if (d !== undefined) values[this.length++] = d;
  }

  get list(): T {
    return this.values.slice(0, this.length) as T;
  }

  /** isShare: whole numbers stand for 0 to 1. isWhole: the shader reads whole numbers. */
  attribute(size: number, { isShare = false, isWhole = false } = {}): BufferAttribute {
    const attribute = new BufferAttribute(this.list, size, isShare);
    if (isWhole) attribute.gpuType = IntType;
    return attribute;
  }

  private grow(): void {
    const larger = new (this.values.constructor as new (length: number) => T)(
      this.values.length * 2,
    );
    larger.set(this.values);
    this.values = larger;
  }
}
