// Cashfree sends people back here with a form post from its own site, which carries no sign-in cookie. A plain redirect
// brings them to the billing page signed in. Nothing in the post is trusted or read.
function back(request) {
  const ref = new URL(request.url).searchParams.get('ref') ?? '';
  return new Response(null, { status: 303, headers: { location: /^tagsub_[0-9a-f]{32}$/.test(ref) ? `/billing?autopay=${ref}` : '/billing' } });
}
export const GET = back;
export const POST = back;
