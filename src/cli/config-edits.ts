// Changes to the keelson file that add, remove and update make
// (docs/spec/lockfile-and-updates.md#the-keelson-file): packs added
// directly, pins, bundle subscriptions and their declined packs. A field
// or list that becomes empty is left out, as the keelson file writes none.

import type { KeelsonConfig } from "../formats/config.ts";

type Bundles = NonNullable<KeelsonConfig["bundles"]>;

/** `config` with `bundles` set, or without the field when it is empty. */
function withBundles(config: KeelsonConfig, bundles: Bundles): KeelsonConfig {
  const { schema, agents, sources, packs, pinned } = config;
  return {
    schema,
    agents,
    sources,
    ...(Object.keys(bundles).length === 0 ? {} : { bundles }),
    ...(packs === undefined ? {} : { packs }),
    ...(pinned === undefined ? {} : { pinned }),
  };
}

/** The keelson file with each of `names` appended to `packs` when it is not there. */
export function withPacks(
  config: KeelsonConfig,
  names: readonly string[],
): KeelsonConfig {
  const packs = [...(config.packs ?? [])];
  for (const name of names) if (!packs.includes(name)) packs.push(name);
  return packs.length === 0 ? config : { ...config, packs };
}

/** The keelson file without each of `names` in `packs` and `pinned`. */
export function withoutPacks(
  config: KeelsonConfig,
  names: readonly string[],
): KeelsonConfig {
  const { packs, pinned, ...rest } = config;
  const keptPacks = (packs ?? []).filter((pack) => !names.includes(pack));
  const keptPinned = Object.entries(pinned ?? {}).filter(
    ([pack]) => !names.includes(pack),
  );
  return {
    ...rest,
    ...(keptPacks.length === 0 ? {} : { packs: keptPacks }),
    ...(keptPinned.length === 0
      ? {}
      : { pinned: Object.fromEntries(keptPinned) }),
  };
}

/** The keelson file without a pin of `name`. */
export function withoutPin(config: KeelsonConfig, name: string): KeelsonConfig {
  const { pinned, ...rest } = config;
  const kept = Object.entries(pinned ?? {}).filter(([pack]) => pack !== name);
  return {
    ...rest,
    ...(kept.length === 0 ? {} : { pinned: Object.fromEntries(kept) }),
  };
}

/** The keelson file subscribed to the bundle `name`, keeping a declined list it has. */
export function withBundle(config: KeelsonConfig, name: string): KeelsonConfig {
  return withBundles(config, {
    ...config.bundles,
    [name]: config.bundles?.[name] ?? {},
  });
}

/** The keelson file without the bundle `name` and its declined list. */
export function withoutBundle(
  config: KeelsonConfig,
  name: string,
): KeelsonConfig {
  return withBundles(
    config,
    Object.fromEntries(
      Object.entries(config.bundles ?? {}).filter(
        ([bundle]) => bundle !== name,
      ),
    ),
  );
}

/**
 * The keelson file with each of `packs` recorded under `declined` for the
 * bundle `name`, when the keelson file subscribes to it
 * (docs/spec/lockfile-and-updates.md#bundles-as-subscriptions).
 */
export function withDeclined(
  config: KeelsonConfig,
  name: string,
  packs: readonly string[],
): KeelsonConfig {
  const bundle = config.bundles?.[name];
  if (bundle === undefined || packs.length === 0) return config;
  const declined = [...(bundle.declined ?? [])];
  for (const pack of packs) if (!declined.includes(pack)) declined.push(pack);
  return withBundles(config, {
    ...config.bundles,
    [name]: { ...bundle, declined },
  });
}
