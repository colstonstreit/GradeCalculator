export default function createDeepCopy<T>(obj: T): T {
  if (obj === null) return null as T;
  if (typeof obj !== "object") return obj;
  if (Array.isArray(obj)) {
    const newObj: unknown[] = [];
    for (const entry of obj) {
      newObj.push(createDeepCopy(entry));
    }
    return newObj as T;
  } else {
    const newObj = { ...obj } as Record<string, unknown>;
    for (const field in obj) {
      if (typeof obj[field] === "object") {
        if (obj[field] === null) continue;
        else newObj[field] = createDeepCopy(obj[field]);
      }
    }
    return newObj as T;
  }
}
