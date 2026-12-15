import type { Evidence } from "../../../contracts/values.ts";

/** Follow numeric reads, including eligibility exits; unused leaves contribute no provenance. */
export function trackEvidence<T>(value: T, used: Set<Evidence>): T {
  const proxies = new WeakMap<object, object>();
  const wrap = <V>(target: V): V => {
    if (!target || typeof target !== "object" || target instanceof Map || target instanceof Set) return target;
    const cached = proxies.get(target);
    if (cached) return cached as V;
    const proxy = new Proxy(target, {
      get(object, key, receiver) {
        if ((key === "value" || key === "params") && "evidence" in object) used.add(object.evidence as Evidence);
        return wrap(Reflect.get(object, key, receiver));
      },
    });
    proxies.set(target, proxy);
    return proxy;
  };
  return wrap(value);
}

/** A dependent credit inherits only the previous credit lines it actually consumes. */
export function trackCreditMap(
  values: ReadonlyMap<string, number>,
  evidence: ReadonlyMap<string, Evidence>,
  used: Set<Evidence>,
): ReadonlyMap<string, number> {
  return new Proxy(values, {
    get(target, key) {
      if (key === "get")
        return (id: string) => {
          const dependency = evidence.get(id);
          if (dependency) used.add(dependency);
          return target.get(id);
        };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export function combineEvidence(items: readonly Evidence[], assumption?: string): Evidence {
  const estimated = !!assumption || items.some(item => item.estimated);
  return {
    sources: [...new Set(items.flatMap(item => item.sources))],
    vintage: [...new Set(items.map(item => item.vintage))].join("; "),
    basis: estimated ? "derived" : "published",
    estimated,
    ...(estimated
      ? {
          derivation:
            assumption ??
            "Credit uses the cited program and the parameters, prior credits and resolved inputs actually read in this calculation; source data retains their individual derivations.",
        }
      : {}),
  };
}
