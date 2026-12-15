export function deleteFromArray<T>(array: T[], idx: number): T[] {
  const arrayCopy = [...array];
  arrayCopy.splice(idx, 1);
  return arrayCopy;
}

export function addToArray<T>(array: T[], idx: number, item: T): T[] {
  const arrayCopy = [...array];
  arrayCopy.splice(idx + 1, 0, item);
  return arrayCopy;
}

export function replaceInArray<T>(array: T[], idx: number, item: T): T[] {
  const arrayCopy = [...array];
  arrayCopy[idx] = item;
  return arrayCopy;
}

export function swapInArray<T>(array: T[], idx1: number, idx2: number): T[] {
  const arrayCopy = [...array];
  arrayCopy[idx1] = array[idx2];
  arrayCopy[idx2] = array[idx1];
  return arrayCopy;
}

export function countInArray<T>(array: T[], predicate: (item: T) => boolean): number {
  return array.reduce((total, current) => (predicate(current) ? total + 1 : total), 0);
}
