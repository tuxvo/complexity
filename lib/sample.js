// The sample claim from the design prototype. It is what the popup shows when the current page
// has no flagged claims (or no API access is set up yet), so every screen can still be explored.
// NOTE: the outlet names and headlines below are placeholders from the prototype.
// Replace them with your own before publishing publicly.
export const SAMPLE = {
  id: 'sample',
  demo: true,
  pageText: 'This image shows today’s city skyline',
  text: 'This image shows today’s city skyline',
  claimant: '',
  verdict: 'false',
  image: 'assets/skyline.jpg',
  reviews: [
    {
      publisher: 'Reuters', site: 'reuters.com',
      url: 'https://toolbox.google.com/factcheck/explorer',
      title: 'This photo is from 2016, not today’s skyline',
      rating: 'False', verdict: 'false', reviewDate: '2016-05-12',
    },
  ],
  // Hand-written content for the sample so each screen matches the design exactly.
  override: {
    explanation: 'The image is from an older event.',
    correction: {
      title: 'This photo is from 2016, not today’s skyline',
      date: '2016-05-13',
      context: 'The image shows the city’s skyline from a 2016 event, not today. There is no evidence that it was taken recently.',
    },
    compare: {
      sources: [
        { label: 'Source A', name: 'The New York Times', domain: 'nytimes.com', date: '2016-05-12', reliability: 'High',
          headline: 'Old photo resurfaces as ‘today’s skyline’ — fact check shows it’s from 2016.' },
        { label: 'Source B', name: 'BBC News', domain: 'bbc.com', date: '2016-05-13', reliability: 'High',
          headline: 'City skyline image is from 2016, not today, say experts.' },
      ],
      checks: [
        { label: 'Matches headline', state: 'yes' },
        { label: 'Same image', state: 'yes' },
        { label: 'Same date', state: 'yes' },
      ],
    },
    evidence: {
      disputed: 3,
      cards: [
        { icon: 'calendar', title: 'Date mismatch', text: 'Image date (2016) doesn’t match claim (today).', tag: 'Reuters · 2016' },
        { icon: 'image', title: 'Image reused', text: 'Same image found in older articles and archives.', tag: 'BBC · 2016' },
        { icon: 'doc', title: 'Claim unsupported', text: 'No credible sources confirm today’s event.', tag: 'Multiple sources' },
      ],
    },
    complexity: {
      score: 72,
      factors: [
        { label: 'Multiple sources', value: 0.72 },
        { label: 'Context needed', value: 0.52 },
        { label: 'Expert input', value: 0.35 },
      ],
      note: 'Multiple sources and context required.',
    },
  },
};
