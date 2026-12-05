const highSeverities = new Set(["high", "critical"]);
const ghsa = /^GHSA-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}$/;
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const present = (value) => typeof value === "string" && value.trim() !== "";
const key = (id, name, severity, version) => JSON.stringify([id, name, severity, version]);

function readExceptionPolicy(data) {
  if (!Array.isArray(data)) {
    throw new Error("Expected an array of exceptions.");
  }

  const entries = new Map();
  for (const [index, entry] of data.entries()) {
    const { advisory, package: name, severity, version: affectedVersion, owner, expires, reason, approval } = entry || {};
    const deadline = typeof expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expires)
      ? Date.parse(expires + "T00:00:00.000Z")
      : NaN;

    if (!present(advisory) || !ghsa.test(advisory) || !present(name) ||
      !highSeverities.has(severity) || !present(affectedVersion) || !version.test(affectedVersion) ||
      !present(owner) || !present(reason) || !present(approval) ||
      !Number.isFinite(deadline) || new Date(deadline).toISOString().slice(0, 10) !== expires) {
      throw new Error(`Invalid audit exception at position ${index + 1}; check the README for required fields.`);
    }

    const id = key(advisory, name, severity, affectedVersion);
    if (entries.has(id)) {
      throw new Error(`Duplicate audit exception at position ${index + 1}.`);
    }
    entries.set(id, { ...entry, deadline });
  }
  return entries;
}

function classifySevereAdvisories(advisories, counts, exceptions, now = Date.now()) {
  const seen = { high: 0, critical: 0 };
  const accepted = [];
  const blocked = [];

  for (const advisory of advisories) {
    const { github_advisory_id: id, module_name: name, severity, findings } = advisory;
    if (!highSeverities.has(severity)) continue;
    seen[severity] += 1;

    const matches = Array.isArray(findings) ? findings.map((finding) =>
      present(finding?.version) ? exceptions.get(key(id, name, severity, finding.version)) : undefined
    ) : [];
    if (!matches.length || matches.some((entry) => !entry || now >= entry.deadline)) {
      blocked.push(advisory);
    } else {
      accepted.push(...new Set(matches));
    }
  }

  // Never infer that a severe finding without matching detail is approved.
  const inconsistent = [...highSeverities].some((severity) => seen[severity] !== counts[severity]);
  return { accepted, blocked, inconsistent };
}

module.exports = { classifySevereAdvisories, readExceptionPolicy };
