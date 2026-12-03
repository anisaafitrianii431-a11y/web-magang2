export function splitAssessmentQuestion(value) {
  const raw = String(value || '').trim();
  const [aspect, ...descriptionParts] = raw.split(/\s+\u2014\s+/);

  return descriptionParts.length > 0
    ? { aspect, description: descriptionParts.join(' — ') }
    : { aspect: raw, description: '' };
}
