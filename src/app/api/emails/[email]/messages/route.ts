// MOCK API for temporary email service
import {NextRequest, NextResponse} from 'next/server';
import {SUPABASE_URL} from '@/lib/constants';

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
  
  // The worker has already triggered the signup, so Supabase has generated a token.
  // We can't get the *exact* token here easily without a real email inbox.
  // The key insight is that Supabase's default email verification flow can be
  // completed by simply signing in the user after they have signed up.
  // This mock API is now simplified, as the updated worker logic handles verification
  // by signing in directly.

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

  return NextResponse.json([{body: mockEmailBody}]);
}
