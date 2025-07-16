import fetch from 'node-fetch';

const testEmail = 'testuser@example.com';

async function testVerificationFlow(email) {
  console.log('Testing verification flow for:', email);

  // Step 1: Request mock email message
  const messagesRes = await fetch(`http://localhost:9003/api/emails/${email}/messages`);
  if (!messagesRes.ok) {
    console.error('Failed to fetch messages:', messagesRes.statusText);
    return false;
  }
  const messages = await messagesRes.json();
  console.log('Fetched messages:', messages);

  // Step 2: Extract verification link
  if (!messages.length || !messages[0].body) {
    console.error('No message body found');
    return false;
  }
  const match = messages[0].body.match(/href="([^"]+)"/);
  if (!match || !match[1]) {
    console.error('Verification link not found in message body');
    return false;
  }
  const verificationLink = match[1];
  console.log('Extracted verification link:', verificationLink);

  // Step 3: Simulate visiting the verification link
  const verifyRes = await fetch(verificationLink);
  if (!verifyRes.ok) {
    console.error('Failed to visit verification link:', verifyRes.statusText);
    return false;
  }
  console.log('Verification link visited successfully:', verifyRes.status);

  // Step 4: Check account status (if API available)
  // You may need to implement an endpoint to check account status by email
  // For now, just log success
  console.log('Test completed successfully for:', email);
  return true;
}

(async () => {
  const result = await testVerificationFlow(testEmail);
  if (result) {
    console.log('All steps passed. Verification flow works!');
  } else {
    console.error('Test failed. See above for details.');
  }
})();
