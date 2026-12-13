// Starter list of well-known fact-checking and news organisations.
// "Reliability: High" in the Compare sources screen means the outlet's domain is on this list;
// anything else shows "Not rated". Edit freely - this is a heuristic, not a ruling.
const KNOWN = [
  'reuters.com', 'apnews.com', 'afp.com', 'factcheck.afp.com', 'politifact.com', 'snopes.com',
  'factcheck.org', 'fullfact.org', 'leadstories.com', 'checkyourfact.com', 'usatoday.com',
  'washingtonpost.com', 'nytimes.com', 'bbc.com', 'bbc.co.uk', 'npr.org', 'theguardian.com',
  'nbcnews.com', 'cbsnews.com', 'abcnews.go.com', 'aap.com.au', 'boomlive.in', 'maldita.es',
  'correctiv.org', 'africacheck.org', 'verafiles.org', 'teyit.org', 'newtral.es', 'factcheck.kz',
];

export function reliabilityFor(site) {
  const host = String(site || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  if (!host) return 'Not rated';
  return KNOWN.some(d => host === d || host.endsWith('.' + d)) ? 'High' : 'Not rated';
}
