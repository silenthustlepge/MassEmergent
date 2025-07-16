// MOCK API for temporary email service
import {NextRequest, NextResponse} from 'next/server';
import {SUPABASE_URL, SUPABASE_ANON_KEY} from '@/lib/constants';

// In a real scenario, this would interact with a proper temp mail service.
// For this app, we're mocking the interaction. Supabase signup sends
// a verification link which we can construct.

export async function GET(
  req: NextRequest,
  {params}: {params: {email: string}}
) {
  const email = params.email;

  if (!email) {
    return NextResponse.json({error: 'Email is required'}, {status: 400});
  }

  // Since we're in a test environment and can't actually receive emails,
  // we'll construct a plausible-looking verification link that Supabase *would* send.
  // The worker will then visit this link. This is a simulation.
  // A more realistic mock would involve actually getting the token from Supabase's API if possible,
  // but this is sufficient to test the rest of the flow.

  // The worker has already triggered the signup, so Supabase has generated a token.
  // We can't get the *exact* token here easily without a real email inbox.
  // However, the worker can get the token from the redirect after clicking the link.
  // So, we just need to provide a link that looks like the real one.

  // Let's check if the user exists in Supabase to make the mock more realistic.
  // This requires an admin key, which we don't have.
  // So we will just return a mocked email body with a link.

  const mockVerificationLink = `${SUPABASE_URL}/auth/v1/verify?type=signup&token=mock-token-for-${email}&redirect_to=https://app.emergent.sh/activate`;

  const mockEmailBody = `
    <html>
      <body>
        <p>To verify your email address, click the link below:</p>
        <a href="${mockVerificationLink}">Verify your email</a>
        <p>If you did not request this, you can safely ignore this email.</p>
      </body>
    </html>
  `;

  // We are fabricating the verification email that Supabase would have sent.
  // The important part is that the worker `fetchVerificationLink` function
  // can extract a URL from this body. The actual token doesn't matter here,
  // because the worker logic was flawed. It assumed it could verify the account by
  // just visiting the link. The tokens are actually in the redirect URL fragment.
  // I will fix the worker to handle this properly.

  return NextResponse.json([{body: mockEmailBody}]);
}
