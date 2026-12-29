/**
 * JSON-LD builders shared by Base.astro and the standalone /resume/ page, so
 * every indexable page describes the same WebSite and Person entities.
 */
import { site } from '@/data/site';
import { education } from '@/data/experience';

export const ids = {
  website: `${site.url}/#website`,
  person: `${site.url}/#person`,
  profile: `${site.url}/about/#webpage`,
};

// Profiles only: the Calendly link is a booking page, not a profile of the person.
export const sameAs = Object.entries(site.links)
  .filter(([key, l]) => key !== 'calendly' && l && !l.includes('REPLACE'))
  .map(([, l]) => l);

export function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': ids.website,
    url: `${site.url}/`,
    name: site.name,
    alternateName: ['Work with Nick', 'work-with-nick.com'],
    description: site.tagline,
    inLanguage: 'en-US',
    publisher: { '@id': ids.person },
  };
}

export function personNode() {
  return {
    '@type': 'Person',
    '@id': ids.person,
    name: site.name,
    alternateName: ['Nicholas Soderstrom', 'Nicholas D. Soderstrom', 'Nick S.'],
    givenName: 'Nick',
    familyName: 'Soderstrom',
    jobTitle: site.role,
    description: `${site.name} is a ${site.role.toLowerCase()} based in Chicago, open to full-time and freelance roles. Freelance since 2015, with 300+ contracts for clients including SPARC.science, Symplicity, BARBRI and Rippling. Top Rated Plus on Upwork with 100% Job Success.`,
    url: `${site.url}/`,
    mainEntityOfPage: { '@id': ids.profile },
    email: `mailto:${site.email}`,
    image: `${site.url}${site.photo}`,
    address: { '@type': 'PostalAddress', addressLocality: 'Chicago', addressRegion: 'IL', addressCountry: 'US' },
    alumniOf: education.map((e) => ({ '@type': 'CollegeOrUniversity', name: e.school, url: e.url, sameAs: e.sameAs })),
    sameAs,
    knowsAbout: [
      'Project management',
      'Operations management',
      'Executive support',
      'CRM automation',
      'GoHighLevel',
      'HubSpot',
      'Keap',
      'Zapier',
      'n8n',
      'ClickUp',
      'Asana',
      'Airtable',
      'Zoho One',
      'Microsoft 365',
      'Webinar production',
      'AI-assisted software development',
      'Python',
    ],
  };
}
