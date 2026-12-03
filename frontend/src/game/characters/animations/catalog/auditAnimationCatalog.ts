import type { AnimationCatalog, AnimationRecord, AuthoredAnimationVariant } from "./animationCatalog";

export type CatalogIssue = { code: string; at: string; message: string };
export type SourceRevision = { commit: string; workingTree: "clean" | "modified" | "unknown" };

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  return value;
}

/** Validate source semantics without creating an actor or compiling UUID tracks. */
export function validateAnimationCatalog(catalog: AnimationCatalog): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const report = (code: string, at: string, message: string) => issues.push({ code, at, message });
  const ids = new Map<string, AnimationRecord>();
  const props = new Set(catalog.knownProps);
  function finiteNumbers(value: unknown, at: string) {
    if (typeof value === "number" && !Number.isFinite(value)) report("non-finite-pose", at, "Pose numbers must be finite.");
    else if (Array.isArray(value)) value.forEach((item, index) => finiteNumbers(item, `${at}[${index}]`));
    else if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) finiteNumbers(item, `${at}.${key}`);
  }
  function validateVariant(entry: AnimationRecord, variant: AuthoredAnimationVariant) {
    const at = `${entry.id}/${variant.context}`;
    const emote = variant.emote;
    if (emote.id !== entry.id || emote.name !== entry.name) report("variant-identity", at, "Authored variant must preserve its catalog ID and name.");
    if (!Number.isFinite(emote.duration) || emote.duration <= 0) report("invalid-duration", at, "Duration must be finite and positive.");
    if (emote.prop && !props.has(emote.prop)) report("unknown-prop", at, `Unknown prop: ${emote.prop}.`);
    if (!emote.keys.length) report("empty-keys", at, "An authored variant needs at least one key.");
    let previous = -Infinity;
    emote.keys.forEach(([time, pose], index) => {
      const keyAt = `${at}/key[${index}]`;
      if (!Number.isFinite(time) || time < 0 || time > 1) report("invalid-key-time", keyAt, "Key time must be finite and normalized to [0, 1].");
      if (time < previous) report("unordered-keys", keyAt, "Authored key times must be nondecreasing.");
      previous = time;
      finiteNumbers(pose, keyAt);
      if (pose.prop && !emote.prop) report("undeclared-prop", keyAt, "A prop pose requires a declared emote prop.");
    });
  }
  for (const entry of catalog.records) {
    if (!entry.id.trim() || !entry.name.trim()) report("empty-identity", entry.id, "ID and name must be nonempty.");
    if (ids.has(entry.id)) report("duplicate-identity", entry.id, "Two catalog records claim the same stable ID.");
    else ids.set(entry.id, entry);
    if (entry.durationSeconds !== null && (!Number.isFinite(entry.durationSeconds) || entry.durationSeconds <= 0)) {
      report("invalid-duration", entry.id, "Known descriptor duration must be finite and positive.");
    }
    if (entry.playback.evaluation !== "contextual" && !entry.authored.length) report("missing-authored-source", entry.id, "This resolver requires authored source data.");
    const variantKeys = new Set<string>();
    const definitionsByContext = new Map<string, string>();
    for (const variant of entry.authored) {
      const variantKey = JSON.stringify([variant.context, variant.sourceGroup]);
      if (variantKeys.has(variantKey)) report("duplicate-variant", `${entry.id}/${variant.context}`, "An ID occurs more than once in the same source context and collection.");
      variantKeys.add(variantKey);
      const definition = JSON.stringify(canonical(variant.emote));
      const previous = definitionsByContext.get(variant.context);
      if (previous !== undefined && previous !== definition) report("conflicting-variant", `${entry.id}/${variant.context}`, "Collections disagree on the definition for this ID and context.");
      definitionsByContext.set(variant.context, definition);
      if (!entry.contexts.includes(variant.context)) report("variant-context", entry.id, "Authored context is missing from its descriptor.");
      validateVariant(entry, variant);
    }
  }
  for (const ref of catalog.references) {
    const target = ids.get(ref.targetId);
    if (!target) report("dangling-reference", ref.owner, `Missing ${ref.relation} target: ${ref.targetId}.`);
    else {
      const expectedKind = ref.relation === "stance-pose" ? "held-pose" : ref.relation === "mirror-template" ? "makeup-motion" : "standing-motion";
      if (target.kind !== expectedKind) report("reference-kind", ref.owner, `${ref.relation} requires a ${expectedKind} target.`);
      if (ref.relation === "mirror-template" && !target.contexts.includes("makeup")) report("reference-context", ref.owner, "A mirror template must reference the unfitted makeup source.");
      if (ref.relation === "pose-sequence-motion") {
        const variants = target.authored.filter(variant => variant.context === "standing-without-bag");
        if (!variants.length) report("sequence-context", ref.owner, "Pose sequence motions require the standing-without-bag source.");
        if (variants.some(variant => variant.emote.prop)) report("sequence-prop", ref.owner, `Pose sequences currently exclude prop motion ${ref.targetId}.`);
      }
    }
    if (ref.relation === "stance-pose" || ref.relation === "mirror-template") {
      const owner = ids.get(ref.owner);
      if (!owner) report("dangling-owner", ref.owner, "The source animation of this relationship is missing.");
      else if (ref.relation === "stance-pose" ? owner.kind !== "standing-motion" : !owner.contexts.includes("side-mirror-fit")) {
        report("reference-owner", ref.owner, "The source animation cannot own this relationship.");
      }
    }
  }
  return issues;
}

const tally = (values: readonly string[]) => Object.fromEntries([...new Set(values)].sort().map(value => [value, values.filter(item => item === value).length]));

export function auditAnimationCatalog(catalog: AnimationCatalog, revision: SourceRevision) {
  const issues = validateAnimationCatalog(catalog);
  const standing = catalog.records.filter(entry => entry.kind === "standing-motion");
  const variants = catalog.records.flatMap(entry => entry.authored);
  return {
    schemaVersion: 1, revision, evidence: "Source inventory and semantic validation; no rendered or device measurements.",
    validation: { passed: issues.length === 0, issues },
    counts: {
      records: catalog.records.length,
      uniqueIds: new Set(catalog.records.map(entry => entry.id)).size,
      byKind: tally(catalog.records.map(entry => entry.kind)),
      byResolver: tally(catalog.records.map(entry => entry.resolver)),
      standingViews: {
        withoutBag: standing.filter(entry => entry.contexts.includes("standing-without-bag")).length,
        withBag: standing.filter(entry => entry.contexts.includes("standing-with-bag")).length,
        union: standing.length,
      },
      authoredVariants: variants.length,
      authoredKeys: variants.reduce((sum, variant) => sum + variant.emote.keys.length, 0),
      contextOnlyRecords: catalog.records.filter(entry => !entry.authored.length).length,
      knownProps: catalog.knownProps.length,
      standingPropMotions: standing.filter(entry => entry.authored.some(variant => variant.emote.prop)).length,
      poseSequenceEligibleMotions: new Set(catalog.references.filter(ref => ref.relation === "pose-sequence-motion").map(ref => ref.targetId)).size,
      personalities: new Set(catalog.references.filter(ref => ref.relation === "personality").map(ref => ref.owner)).size,
      references: catalog.references.length,
    },
    collections: [...new Set(standing.flatMap(entry => entry.collections))].map(collection => ({
      collection,
      withoutBag: standing.filter(entry => entry.authored.some(variant => variant.sourceGroup === collection && variant.context === "standing-without-bag")).length,
      withBag: standing.filter(entry => entry.authored.some(variant => variant.sourceGroup === collection && variant.context === "standing-with-bag")).length,
    })),
    heldPoseCollections: tally(catalog.records.filter(entry => entry.kind === "held-pose").flatMap(entry => entry.collections)),
    coverage: catalog.coverage,
  };
}

export function formatAnimationCatalogMarkdown(report: ReturnType<typeof auditAnimationCatalog>) {
  const lines = ["# Player animation source inventory", "", `Revision: ${report.revision.commit} (${report.revision.workingTree}).`, "",
    report.evidence, "", `Validation: ${report.validation.passed ? "passed" : "failed"}; ${report.validation.issues.length} issues.`, "",
    "| Kind | Records |", "| --- | ---: |", ...Object.entries(report.counts.byKind).map(([kind, count]) => `| ${kind} | ${count} |`), "",
    `Unique IDs: ${report.counts.uniqueIds}. Authored variants: ${report.counts.authoredVariants}. Context-only records: ${report.counts.contextOnlyRecords}.`, "",
    `Standing views: ${report.counts.standingViews.withoutBag} without bag; ${report.counts.standingViews.withBag} with bag; ${report.counts.standingViews.union} in the union.`, "",
    "| Standing collection | Without bag | With bag |", "| --- | ---: | ---: |",
    ...report.collections.map(row => `| ${row.collection} | ${row.withoutBag} | ${row.withBag} |`), "",
    "## Coverage limits", "", ...report.coverage.limits.map(limit => `- ${limit}`), "",
    "## Excluded", "", ...report.coverage.excluded.map(item => `- ${item}`), ""];
  if (report.validation.issues.length) lines.push("## Validation issues", "", ...report.validation.issues.map(issue => `- ${issue.code}: ${issue.at} — ${issue.message}`), "");
  return lines.join("\n");
}
