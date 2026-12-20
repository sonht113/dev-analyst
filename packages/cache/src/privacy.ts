import {
  DevAnalystError,
  REDACTED_SOURCE,
  isSafeSourceContent,
  workspacePathSchema,
  type Evidence,
} from '@devanalyst/core';
import type { z } from 'zod';
import type { staticResultSchema } from './payload.js';
export { isSafeSourceContent as safePersistence } from '@devanalyst/core';

/** The marker can be stored, but must never be presented as source evidence. */
export function isSafeCacheContent(value: string): boolean {
  return !value.includes(REDACTED_SOURCE) && isSafeSourceContent(value);
}

/** Only modify the worker's validated write copy. Leave other privacy failures for rejection. */
export function redactStaticEvidence(
  result: z.output<typeof staticResultSchema>,
): ReadonlySet<string> {
  // A demo password can also occur in a JSX hint, the state expression and graph edges.
  const literals = new Set<string>();
  for (const { detail } of result.findings) {
    if (detail.kind !== 'state' || !detail.names.some((name) => /password|passwd/i.test(name)))
      continue;
    const match = /\(\s*(['"`])([^'"`\\\r\n]+)\1\s*\)$/.exec(detail.expression);
    if (match?.[2]) literals.add(match[2]);
    if (literals.size > 16)
      throw new DevAnalystError('INVALID_MESSAGE', 'Too many sensitive literals to cache safely.');
  }
  function mask(evidence: Evidence, hideContext = false): void {
    const { code } = evidence;
    const withoutType = code.replace(/\btype\s*=\s*(?:\{\s*)?['"]password['"]/gi, '');
    if (!hideContext && withoutType === code && !containsLiteral(code, literals)) return;
    // Other privacy failures must still reject the record. Literal control values
    // may appear separately in prop expressions without any password context.
    if (
      !isSafeSourceContent(withoutType) ||
      /\b(?:defaultValue|value)\s*=(?!\s*\{\s*[\w$.]+\s*\})/i.test(code)
    )
      throw new DevAnalystError('INVALID_MESSAGE', 'Unsafe source context cannot be redacted.');
    evidence.code = REDACTED_SOURCE;
  }
  for (const finding of result.findings) {
    // A provider verifies the whole finding, including its conditions and declarations.
    const related = finding.conditions.map((condition) => condition.evidence);
    if ('declarations' in finding.detail) related.push(...(finding.detail.declarations ?? []));
    for (const evidence of related) mask(evidence);
    if (finding.evidence)
      mask(
        finding.evidence,
        related.some((evidence) => evidence.code === REDACTED_SOURCE),
      );
    if (finding.evidence?.code === REDACTED_SOURCE) finding.confidence = 'UNKNOWN';
    if (finding.detail.kind === 'state' && containsLiteral(finding.detail.expression, literals))
      finding.detail.expression = REDACTED_SOURCE;
  }
  for (const edge of result.graph.edges) {
    mask(edge.evidence);
    if (edge.evidence.code === REDACTED_SOURCE) edge.confidence = 'UNKNOWN';
  }
  return literals;
}

export function containsLiteral(text: string, literals: ReadonlySet<string>): boolean {
  for (const literal of literals) if (text.includes(literal)) return true;
  return false;
}

export function safeRelativeFile(file: string): boolean {
  return (
    workspacePathSchema.safeParse(file).success &&
    !file.includes('\\') &&
    !file
      .split('/')
      .some((part) =>
        /^(?:\.env(?:\..*)?|\.git|\.ssh|\.aws|node_modules|\.npmrc|\.netrc)$/i.test(part),
      ) &&
    !/\.(?:pem|key|p12|pfx)$/i.test(file)
  );
}
