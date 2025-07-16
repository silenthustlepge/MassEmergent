// MOCK API for temporary email service
import {NextRequest, NextResponse} from 'next/server';

export async function GET(
  req: NextRequest,
  context: { params: { email: string } }
) {
  const { email } = await Promise.resolve(context.params);
  if (!email) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }
  const apiBase = process.env.NEXT_PUBLIC_TEMP_MAIL_API_BASE_URL || 'http://localhost:9002';
  const res = await fetch(`${apiBase}/api/emails/${email}/messages`);
  const data = await res.json();
  return NextResponse.json(data);
}
