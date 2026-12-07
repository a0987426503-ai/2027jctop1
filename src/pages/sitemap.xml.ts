import {
  buildSingleSitemapResponse,
  collectSingleSitemapEntries,
} from '../lib/syndication-xml.ts';

export function GET() {
  return buildSingleSitemapResponse(collectSingleSitemapEntries());
}
