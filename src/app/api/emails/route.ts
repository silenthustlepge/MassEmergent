
// MOCK API for temporary email service
import {NextRequest, NextResponse} from 'next/server';
import {faker} from '@faker-js/faker';

const SUPPORTED_DOMAINS = [
  "qejjyl.com", "zvvzuv.com", "bltiwd.com", "qzueos.com", "vwhins.com",
  "jxpomup.com", "ibolinva.com", "wyoxafp.com", "osxofulk.com", "jkotypc.com",
  "cmhvzylmfc.com", "zudpck.com", "daouse.com", "illubd.com", "mkzaso.com",
  "mrotzis.com", "xkxkud.com", "wnbaldwy.com"
];

// Handles POST /api/emails to generate a new temporary email
export async function POST(req: NextRequest) {
  const domain = SUPPORTED_DOMAINS[Math.floor(Math.random() * SUPPORTED_DOMAINS.length)];
  const name = faker.internet.userName().toLowerCase().replace(/[^a-z0-9]/g, '');
  const email = `${name}@${domain}`;
  
  // In a real API, the token would be used to retrieve messages later.
  // For this app, it's just part of the mock response.
  const token = faker.string.uuid();

  return NextResponse.json({ email, token });
}
