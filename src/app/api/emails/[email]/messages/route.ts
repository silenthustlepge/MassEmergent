// MOCK API for temporary email service
import {NextRequest, NextResponse} from 'next/server';
import {faker} from '@faker-js/faker';

// In a real scenario, this would interact with a proper temp mail service.
// For this app, we're mocking the interaction. Supabase signup sends
// a verification link which we can construct.

function generateMockVerificationToken() {
  return faker.string.uuid();
}

export async function GET(
  req: NextRequest,
  {params}: {params: {email: string}}
) {
  const email = params.email;
  const token = generateMockVerificationToken();
  const confirmationUrl = `https://app.emergent.sh/activate?token=${token}&type=email`;

  if (!email) {
    return NextResponse.json({error: 'Email is required'}, {status: 400});
  }

  // Since we're in a test environment and can't actually receive emails,
  // we'll construct a plausible-looking verification link that Supabase *would* send.
  // The worker will then "read" this email. Since the worker can't visit a URL,
  // it will proceed to the next step (direct login) which confirms verification has worked.
  const mockEmailBody = `
    <html>
      <body>
        <p>To verify your email address, click the link below:</p>
        <a href="${confirmationUrl}">Verify your email</a>
        <p>If you did not request this, you can safely ignore this email.</p>
      </body>
    </html>
  `;

  return NextResponse.json([{body: mockEmailBody}]);
}
