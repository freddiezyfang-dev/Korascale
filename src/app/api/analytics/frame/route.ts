// Empty same-origin document for the consented Google tag. Automatic listeners
// in this document cannot observe interactions in the public site's forms.
export function GET() {
  return new Response('<!doctype html><html lang="en"><title>Analytics</title><body></body></html>', {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
    },
  });
}
