
// MOCK API for temporary email service domains
import { NextResponse } from 'next/server';

const TEMP_MAIL_DOMAINS = ['mail-temp.com', 'tempinbox.xyz', 'etempmail.com', 'mail-catch.com', 'temp-mail.live'];

export async function GET() {
  // In a real scenario, this would fetch domains from a live service.
  // For this app, we're returning a static list to simulate that.
  return NextResponse.json(TEMP_MAIL_DOMAINS);
}
