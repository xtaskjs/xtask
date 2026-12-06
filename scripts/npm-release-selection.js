const registry = "https://registry.npmjs.org/";
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

async function readPublishedVersions(name, request = fetch) {
  const response = await request(registry + encodeURIComponent(name), {
    headers: { accept: "application/vnd.npm.install-v1+json" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) {
    throw new Error(name + " is not registered on npm; configure its initial package separately before using Trusted Publishing.");
  }
  if (!response.ok) throw new Error("Cannot check " + name + " on npm (HTTP " + response.status + ").");
  const data = await response.json();
  if (data?.name !== name || !data.versions || typeof data.versions !== "object"
      || Array.isArray(data.versions) || !Object.keys(data.versions).length) {
    throw new Error("Invalid npm version metadata for " + name + ".");
  }
  return new Set(Object.keys(data.versions));
}

function stableParts(version) {
  const match = stableVersion.exec(version);
  return match && match.slice(1).map(BigInt);
}

function isNewer(left, right) {
  const index = left.findIndex((part, i) => part !== right[i]);
  return index !== -1 && left[index] > right[index];
}

async function selectUnpublished(packages, getVersions = readPublishedVersions) {
  if (!packages.length) throw new Error("No public workspace packages found.");
  // Resolve the complete plan before packing. Promise.all preserves dependency order.
  const entries = await Promise.all(packages.map(async (pkg) => {
    const { version } = pkg.manifest;
    const versions = await getVersions(pkg.name);
    if (versions.has(version)) return { pkg, publish: false };
    const pending = stableParts(version);
    if (!pending) throw new Error(pkg.name + "@" + version + ": this workflow only publishes stable versions.");
    for (const published of versions) {
      const current = stableParts(published);
      if (current && isNewer(current, pending)) {
        throw new Error(pkg.name + "@" + version + " is older than published " + published + ".");
      }
    }
    return { pkg, publish: true };
  }));
  return {
    pending: entries.filter(({ publish }) => publish).map(({ pkg }) => pkg),
    published: entries.filter(({ publish }) => !publish).map(({ pkg }) => pkg),
  };
}

module.exports = { readPublishedVersions, selectUnpublished };
