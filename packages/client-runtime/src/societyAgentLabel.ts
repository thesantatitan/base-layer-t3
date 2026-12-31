export function societyAgentLabel(address: string, projectSlug?: string | null): string {
  if (!projectSlug) return address;

  const prefix = `${projectSlug}/`;
  return address.startsWith(prefix) ? address.slice(prefix.length) || address : address;
}
