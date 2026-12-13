// Turns a normalised claim (see background.js) into the data each popup screen needs.
// Where a claim carries `override` content (the sample claim), that is used verbatim.
import { VERDICTS, fmtDate, yearOf, hostOf, truncate } from './verdicts.js';
import { reliabilityFor } from './sources.js';

const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
export const levelOf = v => (v >= 0.65 ? 'High' : v >= 0.3 ? 'Medium' : 'Low');

export function headline(claim) {
  return truncate(claim.text || claim.pageText, 130);
}

export function explanation(claim) {
  if (claim.override?.explanation) return claim.override.explanation;
  const r = claim.reviews[0];
  if (!r) return '';
  return truncate(r.title || `Rated “${r.rating}” by ${r.publisher}.`, 140);
}

export function sourceLine(claim) {
  const r = claim.reviews[0];
  if (!r) return '';
  return [r.publisher, fmtDate(r.reviewDate)].filter(Boolean).join(' · ');
}

export function correction(claim) {
  const r = claim.reviews[0] || {};
  const o = claim.override?.correction;
  if (o) return { title: o.title, date: fmtDate(o.date), context: o.context, publisher: 'Fact Check' };
  return {
    title: truncate(r.title || `Rated “${r.rating}”`, 110),
    date: fmtDate(r.reviewDate),
    publisher: 'Fact Check',
    context: truncate(
      `Fact-checkers at ${r.publisher || 'an independent outlet'} rated this claim “${r.rating || VERDICTS[claim.verdict].label}”. ` +
      (r.title ? r.title.replace(/[.!?]*$/, '.') : ''), 240),
  };
}

export function compare(claim) {
  if (claim.override?.compare) return claim.override.compare;
  const sources = claim.reviews.slice(0, 2).map((r, i) => ({
    label: i === 0 ? 'Source A' : 'Source B',
    name: r.publisher || hostOf(r.url),
    domain: r.site || hostOf(r.url),
    date: r.reviewDate,
    reliability: reliabilityFor(r.site || r.url),
    headline: truncate(r.title || `Rated “${r.rating}”`, 90),
  }));
  let checks;
  if (sources.length < 2) {
    checks = [
      { label: 'Matches headline', state: 'na' },
      { label: 'Same image', state: 'na' },
      { label: 'Same date', state: 'na' },
    ];
  } else {
    const [a, b] = claim.reviews;
    const same = a.verdict === b.verdict;
    const dd = Math.abs(new Date(a.reviewDate) - new Date(b.reviewDate)) / 864e5;
    checks = [
      { label: 'Matches headline', state: same ? 'yes' : 'no' },   // do the two ratings agree?
      { label: 'Same image', state: 'na' },                          // the API has no image data
      { label: 'Same date', state: isNaN(dd) ? 'na' : dd <= 3 ? 'yes' : 'no' },
    ];
  }
  return { sources, checks };
}

export function sourceReview(claim) {
  const v = claim.verdict;
  const by = claim.claimant ? ` attributed to ${truncate(claim.claimant, 60)}` : '';
  if (v === 'false' || v === 'misleading') {
    return {
      title: 'Disputed source',
      lines: ['Publication details unclear', 'Independent confirmation needed'],
      about: claim.claimant
        ? `This claim${by}. Its ownership, editorial process and author information are not clearly verifiable.`
        : 'This source’s ownership, editorial process and author information are not clearly verifiable.',
    };
  }
  if (v === 'unverified') {
    return {
      title: 'Unconfirmed source',
      lines: ['Origin of the claim not confirmed', 'Independent confirmation needed'],
      about: `Fact-checkers could not confirm where this claim${by || ''} came from or whether it holds up.`,
    };
  }
  return {
    title: 'Source holds up',
    lines: ['Claim matches published reporting', 'Independent confirmation found'],
    about: `Fact-checkers found this claim${by} to be largely accurate.`,
  };
}

export function evidence(claim) {
  if (claim.override?.evidence) return claim.override.evidence;
  const cards = claim.reviews.slice(0, 6).map(r => {
    const t = `${r.title || ''}`;
    const icon = /\b(photo|image|picture|video|footage|screenshot|meme)\b/i.test(t) ? 'image'
      : /\b(date|dated|old|older|years? ago|\d{4})\b/i.test(t) ? 'calendar' : 'doc';
    return {
      icon,
      title: `Rated ${VERDICTS[r.verdict].label}`,
      text: truncate(r.title || `Rated “${r.rating}” by ${r.publisher}.`, 120),
      tag: [r.publisher, yearOf(r.reviewDate)].filter(Boolean).join(' · '),
      url: r.url,
      verdict: r.verdict,
    };
  });
  return { disputed: claim.reviews.filter(r => r.verdict === 'false' || r.verdict === 'misleading').length, cards };
}

// "Complexity" = how much sourcing and context it takes to check a claim. It is NOT a truth score.
export function complexity(claim) {
  if (claim.override?.complexity) {
    const c = claim.override.complexity;
    return { ...c, factors: c.factors.map(f => ({ ...f, level: levelOf(f.value) })), level: scoreLevel(c.score) };
  }
  const rs = claim.reviews;
  const n = new Set(rs.map(r => r.publisher || r.site)).size || 1;
  const known = rs.filter(r => reliabilityFor(r.site || r.url) === 'High').length;
  const kinds = new Set(rs.map(r => r.verdict));
  const sources = clamp(n / 4);
  const context = clamp(0.3 + (kinds.has('misleading') ? 0.4 : 0) + (kinds.size > 1 ? 0.2 : 0) + ((claim.text || '').length > 120 ? 0.1 : 0));
  const expert = clamp(0.2 + 0.5 * (known / (rs.length || 1)) + (n >= 3 ? 0.2 : 0));
  const score = Math.round(100 * (0.4 * sources + 0.35 * context + 0.25 * expert));
  const lvl = scoreLevel(score);
  return {
    score,
    level: lvl,
    factors: [
      { label: 'Multiple sources', value: sources, level: levelOf(sources) },
      { label: 'Context needed', value: context, level: levelOf(context) },
      { label: 'Expert input', value: expert, level: levelOf(expert) },
    ],
    note: lvl === 'High' ? 'Multiple sources and context required.'
      : lvl === 'Medium' ? 'A few sources help confirm this claim.'
      : 'A straightforward claim with few moving parts.',
  };
}

export const scoreLevel = s => (s >= 66 ? 'High' : s >= 33 ? 'Medium' : 'Low');
