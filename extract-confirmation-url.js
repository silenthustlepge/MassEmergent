import fetch from 'node-fetch';

/**
 * Extracts the first confirmation URL from the HTML body of an email.
 * @param {string} html - The HTML string of the email body.
 * @returns {string|null} - The extracted confirmation URL or null if not found.
 */
function extractConfirmationUrl(html) {
  const match = html.match(/<a\s+href=["']([^"']+)["'][^>]*>(.*?)<\/a>/i);
  if (match && match[1]) {
    return match[1];
  }
  return null;
}

async function testExtractConfirmationUrl(email) {
  console.log('Fetching messages for:', email);
  const res = await fetch(`http://localhost:9002/api/emails/${email}/messages`);
  const messages = await res.json();
  if (!messages.length || !messages[0].body) {
    console.error('No message body found');
    return;
  }
  const htmlBody = messages[0].body;
  console.log('Email HTML body:\n', htmlBody);
  const confirmationUrl = extractConfirmationUrl(htmlBody);
  if (confirmationUrl) {
    console.log('Extracted confirmation URL:', confirmationUrl);
  } else {
    console.error('No confirmation URL found in email body.');
  }
}

// Replace with a valid temp mail address for your test
const testEmail = 'vhk9ivxs15@illubd.com';

testExtractConfirmationUrl(testEmail);
